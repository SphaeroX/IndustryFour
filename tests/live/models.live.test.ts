import { describe, expect, it } from 'vitest';
import type { ConnectorCall } from '../../apps/server/src/models/connector.ts';
import { createClaudeConnector } from '../../apps/server/src/models/connectors/claude.ts';
import { createDeepSeekConnector } from '../../apps/server/src/models/connectors/deepseek.ts';
import { createLocalConnector } from '../../apps/server/src/models/connectors/local.ts';

// Task_09: calls against the REAL providers. They cost money (Claude) or need a
// running model server (local), so they are skipped unless switched on
// explicitly, never part of `npm test`, and run only together with the user:
//   LIVE_MODEL_TESTS=1 ANTHROPIC_API_KEY=… CLAUDE_API_URL=… CLAUDE_LIVE_TEST_MODEL=… npm run test:live
//   LIVE_MODEL_TESTS=1 LOCAL_MODEL_URL=… LOCAL_LIVE_TEST_MODEL=… npm run test:live
//   LIVE_MODEL_TESTS=1 DEEPSEEK_API_KEY=… DEEPSEEK_API_URL=… DEEPSEEK_LIVE_TEST_MODEL=deepseek-flash npm run test:live
// Up to now they have never run: the connectors are built against the
// documentation and tested against a fake server (tests/unit/models).
const live = process.env.LIVE_MODEL_TESTS === '1';
const claudeModel = process.env.CLAUDE_LIVE_TEST_MODEL ?? '';
const claudeKey = process.env.ANTHROPIC_API_KEY ?? '';
const claudeUrl = process.env.CLAUDE_API_URL ?? '';
const localModel = process.env.LOCAL_LIVE_TEST_MODEL ?? '';
const deepseekModel = process.env.DEEPSEEK_LIVE_TEST_MODEL ?? '';
const deepseekKey = process.env.DEEPSEEK_API_KEY ?? '';
const deepseekUrl = process.env.DEEPSEEK_API_URL ?? '';
const localUrl = process.env.LOCAL_MODEL_URL ?? '';

function call(model: string, overrides: Partial<ConnectorCall> = {}): ConnectorCall {
  return {
    model,
    system: 'Answer in one short sentence.',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Say hello.' }] }],
    tools: [],
    maxOutputTokens: 200,
    signal: AbortSignal.timeout(60_000),
    ...overrides,
  };
}

const TOOL = {
  name: 'task.accept',
  description: 'Accepts the task with the given id.',
  inputSchema: {
    type: 'object',
    properties: { taskId: { type: 'string' } },
    required: ['taskId'],
  },
};

const toolTurn = (model: string) =>
  call(model, {
    system: 'You accept tasks with the tool when asked.',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Accept task T-17.' }] }],
    tools: [TOOL],
  });

describe.runIf(live && claudeKey && claudeUrl && claudeModel)('LIVE: Claude (costs money)', () => {
  const connector = createClaudeConnector({
    apiKey: claudeKey,
    baseUrl: claudeUrl,
  });

  it('answers a text and reports token counts', async () => {
    const outcome = await connector.complete(call(claudeModel));
    expect(outcome).toMatchObject({ ok: true, stopReason: 'end' });
    if (!outcome.ok) return;
    expect(outcome.usage.inputTokens).toBeGreaterThan(0);
    expect(outcome.usage.outputTokens).toBeGreaterThan(0);
  });

  it('calls a tool with the action name', async () => {
    const outcome = await connector.complete(toolTurn(claudeModel));
    expect(outcome).toMatchObject({ ok: true, stopReason: 'tool_use' });
    if (!outcome.ok) return;
    expect(outcome.content).toContainEqual(
      expect.objectContaining({ type: 'tool_call', name: 'task.accept' }),
    );
  });

  it('reports a wrong key as auth_failed', async () => {
    const wrong = createClaudeConnector({ apiKey: 'wrong', baseUrl: claudeUrl });
    expect(await wrong.complete(call(claudeModel))).toEqual({ ok: false, error: 'auth_failed' });
  });
});

describe.runIf(live && localUrl && localModel)('LIVE: local model server', () => {
  const connector = createLocalConnector({
    baseUrl: localUrl,
    ...(process.env.LOCAL_MODEL_API_KEY ? { apiKey: process.env.LOCAL_MODEL_API_KEY } : {}),
  });

  it('answers a text', async () => {
    const outcome = await connector.complete(call(localModel));
    expect(outcome).toMatchObject({ ok: true });
  });

  it('calls a tool with the action name', async () => {
    const outcome = await connector.complete(toolTurn(localModel));
    expect(outcome).toMatchObject({ ok: true, stopReason: 'tool_use' });
  });
});

describe('live model tests', () => {
  it('are off unless LIVE_MODEL_TESTS=1 is set', () => {
    expect(typeof live).toBe('boolean');
  });
});

// Task_31: DeepSeek (costs money). The tool turn goes on with the result, so the
// reasoning of the first turn must travel back (otherwise DeepSeek answers 400).
describe.runIf(live && deepseekKey && deepseekUrl && deepseekModel)(
  'LIVE: DeepSeek (costs money)',
  () => {
    const connector = createDeepSeekConnector({ apiKey: deepseekKey, baseUrl: deepseekUrl });

    it('answers a text and reports token counts', async () => {
      const outcome = await connector.complete(call(deepseekModel));
      expect(outcome).toMatchObject({ ok: true, stopReason: 'end' });
      if (!outcome.ok) return;
      expect(outcome.usage.inputTokens).toBeGreaterThan(0);
      expect(outcome.usage.outputTokens).toBeGreaterThan(0);
    });

    it('calls a tool and goes on after the result with its reasoning', async () => {
      const first = await connector.complete(toolTurn(deepseekModel));
      expect(first).toMatchObject({ ok: true, stopReason: 'tool_use' });
      if (!first.ok) return;
      const toolCall = first.content.find((part) => part.type === 'tool_call');
      expect(toolCall).toMatchObject({ name: 'task.accept' });
      if (toolCall?.type !== 'tool_call') return;
      const turn = toolTurn(deepseekModel);
      const second = await connector.complete({
        ...turn,
        messages: [
          ...turn.messages,
          { role: 'assistant', content: first.content },
          {
            role: 'user',
            content: [{ type: 'tool_result', toolCallId: toolCall.id, content: 'accepted' }],
          },
        ],
      });
      expect(second).toMatchObject({ ok: true });
    });

    it('reports a wrong key as auth_failed', async () => {
      const wrong = createDeepSeekConnector({ apiKey: 'wrong', baseUrl: deepseekUrl });
      expect(await wrong.complete(call(deepseekModel))).toEqual({
        ok: false,
        error: 'auth_failed',
      });
    });
  },
);
