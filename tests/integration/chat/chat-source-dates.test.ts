import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock, type KnowledgeConversationView } from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, signUp } from '../../support/app.ts';
import { http } from '../../support/agents.ts';

// Nacharbeiten zum Agentenkern (B5): the sources under an answer carried their
// date as a UTC day ("2026-12-09"); an event at 00:50 in Berlin showed as the
// day before. Sources now carry the instant; the page formats it in the
// language of the user and the time zone of the company. The model reads the
// day of the company too.

// 23:50 UTC on 9 December is 00:50 on 10 December in Europe/Berlin.
const clock = manualClock('2026-12-09T23:50:00.000Z');
let app: App;
let test: TestModel;
const api = http(() => app);

beforeAll(async () => {
  test = createTestModel();
  app = await createTestApp({
    clock,
    modelConnectors: {
      claude: createTestModel({
        kind: 'claude',
        status: { available: false, reason: 'missing_key' },
      }),
      local: createTestModel({
        kind: 'local',
        status: { available: false, reason: 'missing_url' },
      }),
      test,
    },
  });
});
afterAll(async () => {
  await app.close();
});

describe('dates of chat sources', () => {
  it('carry the instant, not a UTC day, and the model reads the day of the company', async () => {
    const firm = await signUp(app);
    const settings = await api.post(firm.cookie, '/api/model-settings', {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'strictly_confidential',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    });
    expect(settings.status).toBe(200);
    const from = test.calls.length;
    test.script({ text: 'Die Firma wurde angelegt [S1].' });
    const reply = await api.post<KnowledgeConversationView>(firm.cookie, '/api/chat/knowledge', {
      question: 'tenant created',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    const answer = reply.body.entries.at(-1)!;
    const events = answer.sources.filter((source) => source.kind === 'event');
    expect(events.length).toBeGreaterThan(0);
    for (const source of events) {
      expect(source.at).toBe('2026-12-09T23:50:00.000Z');
      expect(source.meta).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
    const received = test.calls
      .slice(from)
      .map((call) => JSON.stringify(call.messages))
      .join('\n');
    expect(received).toContain('2026-12-10');
    expect(received).not.toContain('2026-12-09');
  });
});
