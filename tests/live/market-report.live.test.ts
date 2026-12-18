import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SessionView, VentureDetailView } from '@industryfour/core';
import type { App } from '../../apps/server/src/app.ts';
import { createClaudeConnector } from '../../apps/server/src/models/connectors/claude.ts';
import { createTestModel } from '../../apps/server/src/models/test-model.ts';
import { createTestApp, sessionCookieOf, tenantInput } from '../support/app.ts';
import { withOwnerConnection } from '../support/events.ts';

// Task_22: what one market report costs with a REAL Claude model (acceptance
// criterion "gemessene Kosten eines Marktberichts"). It costs money and is
// skipped unless switched on; it runs only together with the user. The cap is
// the operating budget of the market research agent: 1 USD (budgetMinor 100);
// every other agent has none, so nothing else can spend. It needs the test
// database industryfour_test with all migrations (`npm run test:integration` once):
//   LIVE_MODEL_TESTS=1 ANTHROPIC_API_KEY=… CLAUDE_API_URL=… CLAUDE_LIVE_TEST_MODEL=… \
//   CLAUDE_LIVE_TEST_PRICE_INPUT=… CLAUDE_LIVE_TEST_PRICE_OUTPUT=… \
//   npx vitest run --project live tests/live/market-report.live.test.ts
const live = process.env.LIVE_MODEL_TESTS === '1';
const model = process.env.CLAUDE_LIVE_TEST_MODEL ?? '';
const apiKey = process.env.ANTHROPIC_API_KEY ?? '';
const baseUrl = process.env.CLAUDE_API_URL ?? '';
const priceInput = process.env.CLAUDE_LIVE_TEST_PRICE_INPUT ?? '';
const priceOutput = process.env.CLAUDE_LIVE_TEST_PRICE_OUTPUT ?? '';
/** The cap: the budget of the market research agent, in cents (1 USD). */
const CAP_MINOR = 100;
const MAX_STEPS = 12;

type Entry = Record<string, unknown>;

describe.runIf(live && apiKey && baseUrl && model && priceInput && priceOutput)(
  'LIVE: a market report on Claude (costs money, capped at 1 USD)',
  () => {
    let app: App;
    let scenariosDir: string;
    beforeAll(async () => {
      scenariosDir = mkdtempSync(join(tmpdir(), 'live-scenarios-'));
      const screws = JSON.parse(
        readFileSync(
          new URL('../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
          'utf8',
        ),
      ) as Entry;
      delete screws.$schema;
      screws.code = 'vorhaben-live';
      (screws.market as Entry).maxMessagesPerDay = 0;
      screws.supplierEvents = [];
      for (const machine of screws.machines as Entry[]) machine.mtbfHours = 1_000_000;
      for (const position of screws.staff as Entry[]) {
        if (position.kind === 'agent') {
          position.budgetMinor = position.key === 'marktforschung-agent' ? CAP_MINOR : 0;
        }
      }
      writeFileSync(join(scenariosDir, 'vorhaben-live.json'), JSON.stringify(screws));
      app = await createTestApp({
        scenariosDir,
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
      rmSync(scenariosDir, { recursive: true, force: true });
    });

    it('writes and submits a report; its cost is measured', { timeout: 900_000 }, async () => {
      const signup = await app.inject({
        method: 'POST',
        url: '/api/tenants',
        payload: tenantInput({ scenario: 'vorhaben-live' }),
      });
      expect(signup.statusCode, signup.body).toBe(201);
      const session = signup.json<SessionView>();
      const tenantId = session.tenant.id;
      const cookie = sessionCookieOf(signup.headers['set-cookie']);
      const post = (url: string, payload: object) =>
        app.inject({ method: 'POST', url, headers: { cookie }, payload });
      expect(
        (
          await post('/api/model-settings', {
            claudeCeiling: 'internal',
            localCeiling: 'none',
            testCeiling: 'none',
            claudeDecisionModel: model,
            claudeWorkModel: model,
            localDecisionModel: 'local-small',
            localWorkModel: 'local-strong',
          })
        ).statusCode,
      ).toBe(200);
      const price = await post('/api/model-prices', {
        connector: 'claude',
        model,
        input: priceInput,
        output: priceOutput,
        checkedOn: new Date().toISOString().slice(0, 10),
      });
      expect(price.statusCode, price.body).toBeLessThan(300);
      // The first step opens the market with its product kinds.
      expect((await app.simulation.step(tenantId)).status).toBe('stepped');
      const created = await post('/api/ventures', {
        title: 'Edelstahlschrauben für Außenanlagen',
        description: 'Rostfreie Schrauben für Zäune, Terrassen und Fassaden im Außenbereich.',
        productKind: 'normschrauben',
      });
      expect(created.statusCode, created.body).toBe(201);
      const { ventureId } = created.json<{ venture: { ventureId: string } }>().venture;

      let view: VentureDetailView | null = null;
      for (let step = 0; step < MAX_STEPS; step++) {
        expect((await app.simulation.step(tenantId)).status).toBe('stepped');
        view = (
          await app.inject({
            method: 'GET',
            url: `/api/ventures/${ventureId}`,
            headers: { cookie },
          })
        ).json<VentureDetailView>();
        if (view.status === 'awaiting_decision') break;
      }

      const costs = await withOwnerConnection(
        async (client) =>
          (
            await client.query<{
              calls: string;
              micros: string | null;
              input: string | null;
              output: string | null;
            }>(
              `select count(*)::text as calls, sum(c.amount_micros)::text as micros,
                      sum(c.input_tokens)::text as input, sum(c.output_tokens)::text as output
               from model_costs c join actors a on a.tenant_id = c.tenant_id and a.id = c.actor_id
               where c.tenant_id = $1 and a.display_name = 'Marktforschungs-Agent'`,
              [tenantId],
            )
          ).rows[0]!,
      );
      const runs = await withOwnerConnection(
        async (client) =>
          (
            await client.query<{ end_reason: string | null; steps_used: number }>(
              `select r.end_reason, r.steps_used from agent_runs r
               join actors a on a.tenant_id = r.tenant_id and a.id = r.agent_id
               where r.tenant_id = $1 and a.display_name = 'Marktforschungs-Agent'
               order by r.created_seq`,
              [tenantId],
            )
          ).rows,
      );
      const usd = Number(costs.micros ?? 0) / 1_000_000;
      // The measurement for "Erkenntnisse" in Roadmap/Archiv/Task_22.md.
      console.log(
        JSON.stringify(
          {
            model,
            status: view?.status,
            reportVersion: view?.report?.version ?? null,
            deviations: view?.report?.deviations ?? [],
            modelCalls: Number(costs.calls),
            inputTokens: Number(costs.input ?? 0),
            outputTokens: Number(costs.output ?? 0),
            costUsd: usd,
            runs,
          },
          null,
          2,
        ),
      );
      expect(usd).toBeLessThanOrEqual(CAP_MINOR / 100);
      expect(view?.status).toBe('awaiting_decision');
      expect(view?.report?.fields.figures).toBeDefined();
    });
  },
);
