import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AgentDetailView } from '@industryfour/core';
import type { App } from '../../apps/server/src/app.ts';
import { createClaudeConnector } from '../../apps/server/src/models/connectors/claude.ts';
import { createTestModel } from '../../apps/server/src/models/test-model.ts';
import { createAgent, http, taskFor } from '../support/agents.ts';
import { createTestApp, signUp } from '../support/app.ts';
import { withOwnerConnection } from '../support/events.ts';

// Task_12: one agent run against the REAL Claude model (acceptance criterion
// "an agent completes a simple task with a real model"). It costs money and is
// skipped unless switched on; it runs only together with the user. It needs
// the test database industryfour_test with all migrations (run
// `npm run test:integration` once before):
//   LIVE_MODEL_TESTS=1 ANTHROPIC_API_KEY=… CLAUDE_API_URL=… CLAUDE_LIVE_TEST_MODEL=… \
//   CLAUDE_LIVE_TEST_PRICE_INPUT=… CLAUDE_LIVE_TEST_PRICE_OUTPUT=… npm run test:live
// Up to the end of Task_12 it has never run.
const live = process.env.LIVE_MODEL_TESTS === '1';
const model = process.env.CLAUDE_LIVE_TEST_MODEL ?? '';
const apiKey = process.env.ANTHROPIC_API_KEY ?? '';
const baseUrl = process.env.CLAUDE_API_URL ?? '';
const priceInput = process.env.CLAUDE_LIVE_TEST_PRICE_INPUT ?? '';
const priceOutput = process.env.CLAUDE_LIVE_TEST_PRICE_OUTPUT ?? '';

describe.runIf(live && apiKey && baseUrl && model && priceInput && priceOutput)(
  'LIVE: an agent on Claude (costs money)',
  () => {
    let app: App;
    const api = http(() => app);
    beforeAll(async () => {
      app = await createTestApp({
        modelConnectors: {
          claude: createClaudeConnector({ apiKey, baseUrl }),
          local: createTestModel({
            kind: 'local',
            status: { available: false, reason: 'missing_url' },
          }),
          test: createTestModel(),
        },
      });
    });
    afterAll(async () => {
      await app.close();
    });

    it('accepts, documents and completes a simple task', { timeout: 300_000 }, async () => {
      const firm = await signUp(app);
      const settings = await api.post(firm.cookie, '/api/model-settings', {
        claudeCeiling: 'internal',
        localCeiling: 'none',
        testCeiling: 'none',
        claudeDecisionModel: model,
        claudeWorkModel: model,
        localDecisionModel: 'local-small',
        localWorkModel: 'local-strong',
      });
      expect(settings.status).toBe(200);
      const price = await api.post(firm.cookie, '/api/model-prices', {
        connector: 'claude',
        model,
        input: priceInput,
        output: priceOutput,
        checkedOn: new Date().toISOString().slice(0, 10),
      });
      expect(price.status, JSON.stringify(price.body)).toBeLessThan(300);
      const agent = await createAgent(api, firm, { budget: 100 });
      const taskId = await taskFor(
        api,
        firm,
        agent.id,
        'Schreibe in die Dokumentation den Satz: Der Lagerbestand ist geprüft.',
      );
      await app.agents.tick(firm.session.tenant.id);
      const detail = await api.get<AgentDetailView>(firm.cookie, `/api/agents/${agent.id}`);
      expect(detail.body.runs[0]?.endReason).toBe('completed');
      const state = await withOwnerConnection(
        async (client) =>
          (
            await client.query('select state from tasks where tenant_id = $1 and id = $2', [
              firm.session.tenant.id,
              taskId,
            ])
          ).rows[0].state,
      );
      expect(state).toBe('completed');
    });
  },
);
