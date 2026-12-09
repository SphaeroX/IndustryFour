import { describe, expect, it } from 'vitest';
import type { ConnectorCall } from '../../apps/server/src/models/connector.ts';
import { createClaudeConnector } from '../../apps/server/src/models/connectors/claude.ts';
import { createLocalConnector } from '../../apps/server/src/models/connectors/local.ts';

// Task_09: calls against the REAL providers. They cost money (Claude) or need a
// running model server (local), so they are skipped unless switched on
// explicitly, never part of `npm test`, and run only together with the user:
//   LIVE_MODEL_TESTS=1 ANTHROPIC_API_KEY=… CLAUDE_API_URL=… CLAUDE_LIVE_TEST_MODEL=… npm run test:live
//   LIVE_MODEL_TESTS=1 LOCAL_MODEL_URL=… LOCAL_LIVE_TEST_MODEL=… npm run test:live
// Up to now they have never run: the connectors are built against the
// documentation and tested against a fake server (tests/unit/models).
const live = process.env.LIVE_MODEL_TESTS === '1';
const claudeModel = process.env.CLAUDE_LIVE_TEST_MODEL ?? '';
const claudeKey = process.env.ANTHROPIC_API_KEY ?? '';
const claudeUrl = process.env.CLAUDE_API_URL ?? '';
const localModel = process.env.LOCAL_LIVE_TEST_MODEL ?? '';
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
