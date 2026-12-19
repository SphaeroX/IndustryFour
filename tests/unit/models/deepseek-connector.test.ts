import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDeepSeekConnector } from '../../../apps/server/src/models/connectors/deepseek.ts';
import type { ConnectorCall } from '../../../apps/server/src/models/connector.ts';
import { startFakeServer, type FakeServer } from '../../support/fake-http.ts';

// Task_31: DeepSeek as a second cloud provider over its OpenAI-compatible
// chat completions (`POST https://api.deepseek.com/chat/completions`, bearer
// key). Thinking is on by default; its `reasoning_content` must go back with the
// assistant message in the next turn when tools are used. Tested against a fake
// server only.
let fake: FakeServer;
beforeEach(async () => {
  fake = await startFakeServer();
});
afterEach(async () => {
  await fake.close();
});

const KEY = 'sk-deepseek-test-key';

function call(overrides: Partial<ConnectorCall> = {}): ConnectorCall {
  return {
    model: 'deepseek-flash',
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
    id: 'cmpl-1',
    object: 'chat.completion',
    choices: [{ index: 0, message, finish_reason: finishReason }],
    usage: usage ?? {
      prompt_tokens: 100,
      prompt_cache_hit_tokens: 60,
      prompt_cache_miss_tokens: 40,
      completion_tokens: 12,
      total_tokens: 112,
    },
  },
});

const connector = () => createDeepSeekConnector({ apiKey: KEY, baseUrl: fake.url });

describe('DeepSeek connector', () => {
  it('needs a key and an address', () => {
    expect(createDeepSeekConnector({ apiKey: '', baseUrl: fake.url }).status()).toEqual({
      available: false,
      reason: 'missing_key',
    });
    expect(createDeepSeekConnector({ apiKey: KEY, baseUrl: '' }).status()).toEqual({
      available: false,
      reason: 'missing_url',
    });
    expect(connector().status()).toEqual({ available: true });
    expect(connector().kind).toBe('deepseek');
  });

  it('sends the bearer key, the model, system, tools and earlier reasoning', async () => {
    fake.replies.push(completion({ role: 'assistant', content: 'ok' }));
    await connector().complete(
      call({
        messages: [
          { role: 'user', content: [{ type: 'text', text: 'Accept it' }] },
          {
            role: 'assistant',
            content: [
              { type: 'provider', connector: 'claude', block: { type: 'thinking' } },
              {
                type: 'provider',
                connector: 'deepseek',
                block: { reasoning_content: 'The task fits.' },
              },
              { type: 'tool_call', id: 'call_1', name: 'task.accept', input: { taskId: 'a' } },
            ],
          },
          {
            role: 'user',
            content: [{ type: 'tool_result', toolCallId: 'call_1', content: 'done' }],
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
    expect(request!.path).toBe('/chat/completions');
    expect(request!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(request!.body).toMatchObject({
      model: 'deepseek-flash',
      max_tokens: 500,
      stream: false,
      messages: [
        { role: 'system', content: 'You help.' },
        { role: 'user', content: 'Accept it' },
        {
          role: 'assistant',
          content: null,
          reasoning_content: 'The task fits.',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'task-accept', arguments: '{"taskId":"a"}' },
            },
          ],
        },
        { role: 'tool', tool_call_id: 'call_1', content: 'done' },
      ],
      tools: [{ type: 'function', function: { name: 'task-accept' } }],
    });
  });

  // Cache hits are counted as full input (the cautious price; the token count
  // of the model layer has no cache field).
  it('returns text, tool calls and the reasoning to send back, all prompt tokens as input', async () => {
    fake.replies.push(
      completion(
        {
          role: 'assistant',
          content: 'I accept.',
          reasoning_content: 'It is assigned to me.',
          tool_calls: [
            {
              id: 'call_9',
              type: 'function',
              function: { name: 'task-accept', arguments: '{"taskId":"b"}' },
            },
          ],
        },
        'tool_calls',
      ),
    );
    const outcome = await connector().complete(call());
    expect(outcome).toEqual({
      ok: true,
      stopReason: 'tool_use',
      content: [
        {
          type: 'provider',
          connector: 'deepseek',
          block: { reasoning_content: 'It is assigned to me.' },
        },
        { type: 'text', text: 'I accept.' },
        { type: 'tool_call', id: 'call_9', name: 'task.accept', input: { taskId: 'b' } },
      ],
      usage: { inputTokens: 100, outputTokens: 12 },
    });
  });

  it('maps the finish reasons of DeepSeek', async () => {
    for (const [reason, expected] of [
      ['stop', 'end'],
      ['length', 'max_tokens'],
      ['content_filter', 'refusal'],
      ['insufficient_system_resource', 'other'],
    ] as const) {
      fake.replies.push(completion({ role: 'assistant', content: 'x' }, reason));
      const outcome = await connector().complete(call());
      expect(outcome.ok && outcome.stopReason).toBe(expected);
    }
  });

  it('reports a used-up balance and overload as distinct errors, never the key', async () => {
    fake.replies.push({ status: 402, body: { error: { message: `Insufficient Balance ${KEY}` } } });
    const broke = await connector().complete(call());
    expect(broke).toEqual({ ok: false, error: 'quota_exceeded' });
    fake.replies.push({ status: 503, body: {} });
    expect(await connector().complete(call())).toEqual({ ok: false, error: 'overloaded' });
    expect(JSON.stringify(broke)).not.toContain(KEY);
  });

  it('refuses tool arguments that are no JSON object', async () => {
    fake.replies.push(
      completion(
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            { id: 'c', type: 'function', function: { name: 'task-accept', arguments: '{oops' } },
          ],
        },
        'tool_calls',
      ),
    );
    expect(await connector().complete(call())).toEqual({ ok: false, error: 'bad_response' });
  });
});
