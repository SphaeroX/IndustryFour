import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createClaudeConnector } from '../../../apps/server/src/models/connectors/claude.ts';
import type { ConnectorCall } from '../../../apps/server/src/models/connector.ts';
import { startFakeServer, type FakeServer } from '../../support/fake-http.ts';

// Task_09: the Claude connector is built against the documentation of the
// Messages API (raw HTTP, API version 2026-10-21) and tested against a fake
// server. It has never talked to the real provider in an automatic test.
const KEY = 'sk-test-claude-0000';

let fake: FakeServer;
beforeEach(async () => {
  fake = await startFakeServer();
});
afterEach(async () => {
  await fake.close();
});

function call(overrides: Partial<ConnectorCall> = {}): ConnectorCall {
  return {
    model: 'claude-model-from-settings',
    system: 'You help.',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }],
    tools: [],
    maxOutputTokens: 1000,
    signal: new AbortController().signal,
    ...overrides,
  };
}

const okMessage = (content: unknown[], stopReason = 'end_turn') => ({
  status: 200,
  body: {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-model-from-settings',
    content,
    stop_reason: stopReason,
    usage: { input_tokens: 21, output_tokens: 7 },
  },
});

describe('Claude connector (Messages API over HTTP)', () => {
  it('reports itself unavailable without key or address', () => {
    expect(createClaudeConnector({ apiKey: '', baseUrl: fake.url }).status()).toEqual({
      available: false,
      reason: 'missing_key',
    });
    expect(createClaudeConnector({ apiKey: KEY, baseUrl: '' }).status()).toEqual({
      available: false,
      reason: 'missing_url',
    });
    expect(createClaudeConnector({ apiKey: KEY, baseUrl: fake.url }).status()).toEqual({
      available: true,
    });
  });

  it('sends the documented request: endpoint, headers, model, system, messages, tools', async () => {
    fake.replies.push(okMessage([{ type: 'text', text: 'Hi' }]));
    const connector = createClaudeConnector({ apiKey: KEY, baseUrl: fake.url });
    await connector.complete(
      call({
        messages: [
          { role: 'user', content: [{ type: 'text', text: 'Accept the task' }] },
          {
            role: 'assistant',
            content: [
              { type: 'provider', connector: 'claude', block: { type: 'thinking', thinking: '' } },
              { type: 'provider', connector: 'local', block: { reasoning: 'dropped' } },
              { type: 'text', text: 'I will.' },
              { type: 'tool_call', id: 'toolu_1', name: 'task.accept', input: { taskId: 'a' } },
            ],
          },
          {
            role: 'user',
            content: [
              { type: 'tool_result', toolCallId: 'toolu_1', content: 'not allowed', isError: true },
              { type: 'text', text: 'Go on' },
            ],
          },
        ],
        tools: [
          {
            name: 'task.accept',
            description: 'Accepts a task.',
            inputSchema: { type: 'object', properties: { taskId: { type: 'string' } } },
          },
        ],
      }),
    );

    const [request] = fake.requests;
    expect(request!.method).toBe('POST');
    expect(request!.path).toBe('/v1/messages');
    expect(request!.headers['x-api-key']).toBe(KEY);
    expect(request!.headers['anthropic-version']).toBe('2026-10-21');
    expect(request!.headers['content-type']).toContain('application/json');
    expect(request!.body).toEqual({
      model: 'claude-model-from-settings',
      max_tokens: 1000,
      system: 'You help.',
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'Accept the task' }] },
        {
          role: 'assistant',
          content: [
            { type: 'thinking', thinking: '' },
            { type: 'text', text: 'I will.' },
            { type: 'tool_use', id: 'toolu_1', name: 'task-accept', input: { taskId: 'a' } },
          ],
        },
        {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'toolu_1', content: 'not allowed', is_error: true },
            { type: 'text', text: 'Go on' },
          ],
        },
      ],
      tools: [
        {
          name: 'task-accept',
          description: 'Accepts a task.',
          input_schema: { type: 'object', properties: { taskId: { type: 'string' } } },
        },
      ],
    });
  });

  it('leaves out tools when there are none and never sends sampling parameters', async () => {
    fake.replies.push(okMessage([{ type: 'text', text: 'Hi' }]));
    await createClaudeConnector({ apiKey: KEY, baseUrl: fake.url }).complete(call());
    const body = fake.requests[0]!.body as Record<string, unknown>;
    expect(body).not.toHaveProperty('tools');
    expect(body).not.toHaveProperty('temperature');
  });

  it('translates text, tool calls and thinking blocks of the answer into the common shape', async () => {
    fake.replies.push(
      okMessage(
        [
          { type: 'thinking', thinking: '', signature: 'sig' },
          { type: 'text', text: 'Accepting.' },
          { type: 'tool_use', id: 'toolu_9', name: 'task-accept', input: { taskId: 'x' } },
        ],
        'tool_use',
      ),
    );
    const outcome = await createClaudeConnector({ apiKey: KEY, baseUrl: fake.url }).complete(
      call({
        tools: [{ name: 'task.accept', description: 'd', inputSchema: { type: 'object' } }],
      }),
    );
    expect(outcome).toEqual({
      ok: true,
      content: [
        {
          type: 'provider',
          connector: 'claude',
          block: { type: 'thinking', thinking: '', signature: 'sig' },
        },
        { type: 'text', text: 'Accepting.' },
        { type: 'tool_call', id: 'toolu_9', name: 'task.accept', input: { taskId: 'x' } },
      ],
      stopReason: 'tool_use',
      usage: { inputTokens: 21, outputTokens: 7 },
    });
  });

  it.each([
    ['end_turn', 'end'],
    ['max_tokens', 'max_tokens'],
    ['refusal', 'refusal'],
    ['stop_sequence', 'end'],
    ['pause_turn', 'other'],
  ])('maps stop reason %s to %s', async (provider, common) => {
    fake.replies.push(okMessage([{ type: 'text', text: '' }], provider));
    const outcome = await createClaudeConnector({ apiKey: KEY, baseUrl: fake.url }).complete(
      call(),
    );
    expect(outcome.ok && outcome.stopReason).toBe(common);
  });

  it.each([
    [429, 'rate_limited'],
    [529, 'overloaded'],
    [500, 'server_error'],
    [504, 'timeout'],
    [401, 'auth_failed'],
    [403, 'auth_failed'],
    [400, 'bad_request'],
    [404, 'not_found'],
    [413, 'too_large'],
  ])('turns HTTP %i into the error %s', async (status, error) => {
    fake.replies.push({
      status,
      body: { type: 'error', error: { type: 'some_error', message: `echo ${KEY}` } },
    });
    const outcome = await createClaudeConnector({ apiKey: KEY, baseUrl: fake.url }).complete(
      call(),
    );
    expect(outcome).toMatchObject({ ok: false, error });
    // The text of the provider is never passed on (it might repeat the key).
    expect(JSON.stringify(outcome)).not.toContain(KEY);
  });

  it('reads retry-after in seconds', async () => {
    fake.replies.push({ status: 429, headers: { 'retry-after': '3' }, body: {} });
    const outcome = await createClaudeConnector({ apiKey: KEY, baseUrl: fake.url }).complete(
      call(),
    );
    expect(outcome).toEqual({ ok: false, error: 'rate_limited', retryAfterMs: 3000 });
  });

  it('reports an answer it cannot read as bad_response', async () => {
    fake.replies.push({ status: 200, body: 'not json' });
    const outcome = await createClaudeConnector({ apiKey: KEY, baseUrl: fake.url }).complete(
      call(),
    );
    expect(outcome).toEqual({ ok: false, error: 'bad_response' });
  });

  it('reports a server that is not there as unavailable', async () => {
    const url = fake.url;
    await fake.close();
    const outcome = await createClaudeConnector({ apiKey: KEY, baseUrl: url }).complete(call());
    expect(outcome).toEqual({ ok: false, error: 'unavailable' });
    fake = await startFakeServer();
  });

  it('stops when the caller aborts', async () => {
    fake.replies.push({ ...okMessage([{ type: 'text', text: 'late' }]), delayMs: 2000 });
    const controller = new AbortController();
    const pending = createClaudeConnector({ apiKey: KEY, baseUrl: fake.url }).complete(
      call({ signal: controller.signal }),
    );
    setTimeout(() => controller.abort(), 50);
    expect(await pending).toEqual({ ok: false, error: 'cancelled' });
  });
});
