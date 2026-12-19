import { describe, expect, it } from 'vitest';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import type { ConnectorCall } from '../../../apps/server/src/models/connector.ts';

function call(signal = new AbortController().signal): ConnectorCall {
  return {
    model: 'test',
    system: 'Be brief.',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }],
    tools: [],
    maxOutputTokens: 100,
    signal,
  };
}

describe('test model', () => {
  it('answers with a fixed text and fixed token counts when nothing is scripted', async () => {
    const model = createTestModel();
    const outcome = await model.complete(call());
    expect(outcome).toMatchObject({
      ok: true,
      stopReason: 'end',
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    expect(outcome.ok && outcome.content[0]).toMatchObject({ type: 'text' });
  });

  it('plays scripted answers in order, with tool calls and token counts', async () => {
    const model = createTestModel();
    model.script(
      { toolCalls: [{ name: 'task.accept', input: { taskId: 't1' } }], usage: [40, 8] },
      { text: 'Done.' },
    );
    expect(await model.complete(call())).toEqual({
      ok: true,
      content: [
        { type: 'tool_call', id: 'test-call-1', name: 'task.accept', input: { taskId: 't1' } },
      ],
      stopReason: 'tool_use',
      usage: { inputTokens: 40, outputTokens: 8 },
    });
    expect(await model.complete(call())).toMatchObject({
      ok: true,
      content: [{ type: 'text', text: 'Done.' }],
      stopReason: 'end',
    });
  });

  it('plays chosen errors and refusals', async () => {
    const model = createTestModel();
    model.script({ error: 'overloaded', retryAfterMs: 5 }, { text: '', stopReason: 'refusal' });
    expect(await model.complete(call())).toEqual({
      ok: false,
      error: 'overloaded',
      retryAfterMs: 5,
    });
    expect(await model.complete(call())).toMatchObject({ ok: true, stopReason: 'refusal' });
  });

  it('hangs until aborted (for timeouts)', async () => {
    const model = createTestModel();
    model.script({ hang: true });
    const controller = new AbortController();
    const pending = model.complete(call(controller.signal));
    controller.abort();
    expect(await pending).toEqual({ ok: false, error: 'cancelled' });
  });

  it('keeps a log of every input it received', async () => {
    const model = createTestModel();
    await model.complete(call());
    expect(model.calls).toHaveLength(1);
    expect(model.calls[0]!.messages[0]!.content[0]).toEqual({ type: 'text', text: 'Hello' });
    expect(model.receivedText()).toContain('Hello');
    expect(model.receivedText()).toContain('Be brief.');
  });

  it('can stand in for a connector that is not set up', () => {
    expect(
      createTestModel({
        kind: 'claude',
        status: { available: false, reason: 'missing_key' },
      }).status(),
    ).toEqual({ available: false, reason: 'missing_key' });
  });

  // Task_29: five seeds need answers bound to the situation, not to the
  // number of the step. A responder sees the call and answers, or leaves it
  // to the script and the fixed text.
  it('answers by the situation when a responder is set; the script still comes first', async () => {
    const model = createTestModel();
    const seen: string[] = [];
    model.respond(async (input) => {
      seen.push(input.system);
      const text = JSON.stringify(input.messages);
      if (text.includes('Anfrage')) return { toolCalls: [{ name: 'offer.draft', input: {} }] };
      return undefined;
    });
    model.script({ text: 'Erst das Drehbuch.' });
    const first = await model.complete(call());
    expect(first.ok && first.content).toEqual([{ type: 'text', text: 'Erst das Drehbuch.' }]);
    const asked = await model.complete({
      ...call(),
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Neue Anfrage' }] }],
    });
    expect(asked).toMatchObject({
      ok: true,
      stopReason: 'tool_use',
      content: [{ type: 'tool_call', name: 'offer.draft' }],
    });
    const other = await model.complete(call());
    expect(other.ok && other.content[0]).toMatchObject({ type: 'text' });
    expect(seen).toEqual(['Be brief.', 'Be brief.']);
    expect(model.calls).toHaveLength(3);
    model.reset();
    const after = await model.complete({
      ...call(),
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Neue Anfrage' }] }],
    });
    expect(after.ok && after.content[0]).toMatchObject({ type: 'text' });
  });

  // The e2e server shares one test model among all companies: a script written
  // for one company must not be taken by the model call of another (the
  // customer mails of a simulated company took the steps of another test).
  it('keeps a script for one company apart from the calls of other companies', async () => {
    const model = createTestModel();
    model.scriptFor('firm-a', { text: 'Für A.' }, { text: 'Noch für A.' });
    model.script({ text: 'Für alle.' });

    const other = await model.complete({ ...call(), tenantId: 'firm-b' });
    expect(other.ok && other.content[0]).toEqual({ type: 'text', text: 'Für alle.' });
    expect(model.remaining('firm-a')).toBe(2);

    const own = await model.complete({ ...call(), tenantId: 'firm-a' });
    expect(own.ok && own.content[0]).toEqual({ type: 'text', text: 'Für A.' });
    expect(model.remaining('firm-a')).toBe(1);
    expect(model.remaining()).toBe(0);

    // Without a company the call takes the shared script only.
    model.script({ text: 'Ohne Firma.' });
    const anonymous = await model.complete(call());
    expect(anonymous.ok && anonymous.content[0]).toEqual({ type: 'text', text: 'Ohne Firma.' });
    expect(model.remaining('firm-a')).toBe(1);

    model.reset();
    expect(model.remaining('firm-a')).toBe(0);
  });
});
