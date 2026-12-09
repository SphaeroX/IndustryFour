import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLocalConnector } from '../../../apps/server/src/models/connectors/local.ts';
import type { ConnectorCall } from '../../../apps/server/src/models/connector.ts';
import { startFakeServer, type FakeServer } from '../../support/fake-http.ts';

// Task_09: the self-hosted model is reached over the OpenAI-compatible chat
// completions interface that Ollama, llama.cpp, vLLM and LM Studio all offer
// (`POST {base}/chat/completions`). Tested against a fake server only.
let fake: FakeServer;
beforeEach(async () => {
  fake = await startFakeServer();
});
afterEach(async () => {
  await fake.close();
});

function call(overrides: Partial<ConnectorCall> = {}): ConnectorCall {
  return {
    model: 'local-model-from-settings',
    system: 'You help.',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }],
    tools: [],
    maxOutputTokens: 500,
    signal: new AbortController().signal,
    ...overrides,
  };
}

const completion = (message: unknown, finishReason = 'stop', usage: unknown = undefined) => ({
  status: 200,
  body: {
    id: 'chatcmpl-1',
    object: 'chat.completion',
    choices: [{ index: 0, message, finish_reason: finishReason }],
    usage: usage ?? { prompt_tokens: 30, completion_tokens: 4, total_tokens: 34 },
  },
});

describe('local model connector (OpenAI-compatible chat completions)', () => {
  it('needs an address; a key is optional', () => {
    expect(createLocalConnector({ baseUrl: '' }).status()).toEqual({
      available: false,
      reason: 'missing_url',
    });
    expect(createLocalConnector({ baseUrl: fake.url }).status()).toEqual({ available: true });
  });

  it('sends system, messages, tool calls and tool results in the documented form', async () => {
    fake.replies.push(completion({ role: 'assistant', content: 'ok' }));
    await createLocalConnector({ baseUrl: `${fake.url}/v1` }).complete(
      call({
        messages: [
          { role: 'user', content: [{ type: 'text', text: 'Accept it' }] },
          {
            role: 'assistant',
            content: [
              { type: 'provider', connector: 'claude', block: { type: 'thinking' } },
              { type: 'text', text: 'Sure.' },
              { type: 'tool_call', id: 'call_1', name: 'task.accept', input: { taskId: 'a' } },
            ],
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Result follows' },
              { type: 'tool_result', toolCallId: 'call_1', content: 'done' },
            ],
          },
        ],
        tools: [
          {
            name: 'task.accept',
            description: 'Accepts a task.',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      }),
    );
    const [request] = fake.requests;
    expect(request!.path).toBe('/v1/chat/completions');
    expect(request!.headers.authorization).toBeUndefined();
    expect(request!.body).toEqual({
      model: 'local-model-from-settings',
      max_tokens: 500,
      stream: false,
      messages: [
        { role: 'system', content: 'You help.' },
        { role: 'user', content: 'Accept it' },
        {
          role: 'assistant',
          content: 'Sure.',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'task-accept', arguments: '{"taskId":"a"}' },
            },
          ],
        },
        // Tool answers follow the assistant turn directly, text after them.
        { role: 'tool', tool_call_id: 'call_1', content: 'done' },
        { role: 'user', content: 'Result follows' },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'task-accept',
            description: 'Accepts a task.',
            parameters: { type: 'object', properties: {} },
          },
        },
      ],
    });
  });

  it('sends a bearer key when the environment gives one', async () => {
    fake.replies.push(completion({ role: 'assistant', content: 'ok' }));
    await createLocalConnector({ baseUrl: fake.url, apiKey: 'local-secret' }).complete(call());
    expect(fake.requests[0]!.headers.authorization).toBe('Bearer local-secret');
  });

  it('translates tool calls of the answer back to action names', async () => {
    fake.replies.push(
      completion(
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'call_7',
              type: 'function',
              function: { name: 'task-accept', arguments: '{"taskId":"x"}' },
            },
          ],
        },
        'tool_calls',
      ),
    );
    const outcome = await createLocalConnector({ baseUrl: fake.url }).complete(call());
    expect(outcome).toEqual({
      ok: true,
      content: [{ type: 'tool_call', id: 'call_7', name: 'task.accept', input: { taskId: 'x' } }],
      stopReason: 'tool_use',
      usage: { inputTokens: 30, outputTokens: 4 },
    });
  });

  it('reports unknown token counts as null, not as zero', async () => {
    fake.replies.push({
      status: 200,
      body: { choices: [{ message: { role: 'assistant', content: 'hi' }, finish_reason: 'stop' }] },
    });
    const outcome = await createLocalConnector({ baseUrl: fake.url }).complete(call());
    expect(outcome).toMatchObject({ ok: true, usage: { inputTokens: null, outputTokens: null } });
  });

  it.each([
    ['stop', 'end'],
    ['length', 'max_tokens'],
    ['tool_calls', 'tool_use'],
    ['content_filter', 'refusal'],
  ])('maps finish reason %s to %s', async (provider, common) => {
    fake.replies.push(completion({ role: 'assistant', content: 'x' }, provider));
    const outcome = await createLocalConnector({ baseUrl: fake.url }).complete(call());
    expect(outcome.ok && outcome.stopReason).toBe(common);
  });

  it('reports tool arguments that are no JSON object as bad_response', async () => {
    fake.replies.push(
      completion(
        {
          role: 'assistant',
          tool_calls: [{ id: 'c', type: 'function', function: { name: 'x', arguments: '{oops' } }],
        },
        'tool_calls',
      ),
    );
    expect(await createLocalConnector({ baseUrl: fake.url }).complete(call())).toEqual({
      ok: false,
      error: 'bad_response',
    });
  });

  it.each([
    [429, 'rate_limited'],
    [503, 'overloaded'],
    [500, 'server_error'],
    [404, 'not_found'],
    [400, 'bad_request'],
    [401, 'auth_failed'],
  ])('turns HTTP %i into the error %s', async (status, error) => {
    fake.replies.push({ status, body: { error: { message: 'model "x" not found' } } });
    expect(await createLocalConnector({ baseUrl: fake.url }).complete(call())).toEqual({
      ok: false,
      error,
    });
  });

  it('reports a model server that is not running as unavailable', async () => {
    const url = fake.url;
    await fake.close();
    expect(await createLocalConnector({ baseUrl: url }).complete(call())).toEqual({
      ok: false,
      error: 'unavailable',
    });
    fake = await startFakeServer();
  });
});
