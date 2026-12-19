import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { manualClock, parseScenario, type SessionView } from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, tenantInput } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { withOwnerConnection } from '../../support/events.ts';
import { expectBooksBalanced } from '../../support/ledger.ts';
import { expectStockConsistent } from '../../support/purchasing.ts';
import { expectOrdersConsistent } from '../../support/sales.ts';

// Task_28: the rule firm of the screw maker runs one simulated year on the
// real scenario without a single model call. Its contribution margin against
// the fixed costs (R) is measured honestly. The check values of Task_20 (0.95
// to 1.45) do not apply: that benchmark had no machine capacity. Until 19.12.2026
// the rule firm reordered too late and stood without wire some 40 % of the year
// (R = 0.46, bounds 0.25 to 0.5). Reordering on the stock position with the lead
// time covered, the factory makes about 14.8 million good pieces a year and R is
// 0.796 (bounds 0.7 to 0.9, approved by the user on 19.12.2026; the scenario is
// still to be retuned). The books, the bank and the stock stay right all year, and
// material never runs out for good.

// About 125 ms a step: the year takes some 20 minutes. Run it alone (see docs/testing.md).
vi.setConfig({ testTimeout: 600_000, hookTimeout: 3_600_000 });

const clock = manualClock('2026-12-18T08:00:00.000Z');
const STEPS_PER_YEAR = 365 * 24;
/** Bounds of R from the capacity of the factory (see above). */
const CAPACITY_BOUND = { min: 0.7, max: 0.9 };

const parsed = parseScenario(
  JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ),
  'schraubenhersteller.json',
);
if (!parsed.ok) throw new Error(parsed.message);
const scenario = parsed.scenario;
const fixedCostsPerYearMinor =
  12 *
  (scenario.ceo.salaryMinor +
    scenario.staff.reduce(
      (sum, position) => sum + (position.kind === 'human' ? position.salaryMinor : 0),
      0,
    ) +
    scenario.bank.accountFeeMinor);

let app: App;
let database: DatabaseHandle;
let rules: string;
const model = createTestModel();

beforeAll(async () => {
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
      test: model,
    },
  });
  database = connectDatabase(testAppUrl());
  const response = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: tenantInput({ scenario: 'schraubenhersteller', comparison: true }),
  });
  expect(response.statusCode, response.body).toBe(201);
  const session = response.json<SessionView>();
  rules = await withOwnerConnection(
    async (client) =>
      (
        await client.query<{ tenant_id: string }>(
          `select tenant_id from simulation_runs where comparison_of = $1 and firm_kind = 'rules'`,
          [session.tenant.id],
        )
      ).rows[0]!.tenant_id,
  );
  // Only the rule firm steps: it is a company of its own.
  for (let i = 0; i < STEPS_PER_YEAR; i++) {
    const result = await app.simulation.step(rules);
    expect(result.status).toBe('stepped');
  }
});

afterAll(async () => {
  await expectBooksBalanced(database.db, rules);
  await expectStockConsistent(database.db, rules);
  await expectOrdersConsistent(database.db, rules);
  await app.close();
  await database.close();
});

async function rows<T extends Record<string, unknown>>(query: string): Promise<T[]> {
  return withOwnerConnection(async (client) => (await client.query<T>(query, [rules])).rows);
}

describe('the rule firm over a year', () => {
  it('calls no model', async () => {
    const [calls] = await rows<{ n: string }>(
      'select count(*) as n from model_costs where tenant_id = $1',
    );
    expect(Number(calls!.n)).toBe(0);
    expect(model.calls.length).toBe(0);
  });

  it('waits for no human: every decision fits a standing approval', async () => {
    const [waiting] = await rows<{ n: string }>(
      `select count(*) as n from approvals where tenant_id = $1
       and state in ('pending', 'revision_requested')`,
    );
    expect(Number(waiting!.n)).toBe(0);
  });

  it('runs out of no material for good: every stock item ends above zero', async () => {
    const empty = await rows<{ key: string }>(
      'select key from stock_items where tenant_id = $1 and quantity <= 0 order by key',
    );
    expect(empty).toEqual([]);
  });

  it('earns a margin inside the bounds the capacity allows', async () => {
    const sold = await rows<{ product_kind: string; revenue: string; quantity: string }>(`
      select o.product_kind, sum(o.total_minor) as revenue, sum(o.quantity) as quantity
      from deliveries d
      join sales_orders so on so.tenant_id = d.tenant_id and so.id = d.sales_order_id
      join offers o on o.tenant_id = so.tenant_id and o.id = so.offer_id
      where d.tenant_id = $1
      group by o.product_kind`);
    // Costs per piece from the scenario, as in the benchmark of Task_20.
    let margin = 0;
    for (const row of sold) {
      const kind = scenario.productKinds.find((item) => item.key === row.product_kind)!;
      margin += Number(row.revenue) - (Number(row.quantity) * kind.unitCostMinor) / kind.pricePer;
    }
    const ratio = margin / fixedCostsPerYearMinor;
    console.log(`Task_28 rule firm, one year: R = ${ratio.toFixed(3)}`);
    expect(ratio, `R = ${ratio.toFixed(3)}`).toBeGreaterThanOrEqual(CAPACITY_BOUND.min);
    expect(ratio, `R = ${ratio.toFixed(3)}`).toBeLessThanOrEqual(CAPACITY_BOUND.max);
  });
});
