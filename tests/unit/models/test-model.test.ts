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
});
