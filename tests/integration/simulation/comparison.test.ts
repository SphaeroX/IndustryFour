import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { manualClock, type SessionView, type SimulationView } from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, sessionCookieOf, tenantInput } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { withOwnerConnection } from '../../support/events.ts';
import { expectBooksBalanced } from '../../support/ledger.ts';
import { expectStockConsistent } from '../../support/purchasing.ts';
import { expectOrdersConsistent } from '../../support/sales.ts';

// Task_28: two comparison firms run with the company of the agents: one where
// fixed rules decide (offer price from cost times factor, reorder at minimum,
// answer every feasible request, repair at once) and one where nobody acts.
// Same scenario, same seed, separate worlds, stepped in lockstep with the
// company of the agents; the rules use the same actions, permissions and
// approvals, with standing approvals of the managing director instead of a
// human. Neither calls a model.

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const clock = manualClock('2026-12-18T08:00:00.000Z');
/** Day 1 of the company starts after 16 steps (start 08:00). */
const FIRST_STEP_OF_DAY_1 = 16;
const DAYS = 3;

let app: App;
let database: DatabaseHandle;
let scenariosDir: string;
const model = createTestModel();

type Entry = Record<string, unknown>;

interface Firm {
  cookie: string;
  tenantId: string;
}
let firm: Firm;
let rules: string;
let idle: string;
let steps = 0;

beforeAll(async () => {
  scenariosDir = mkdtempSync(join(tmpdir(), 'comparison-scenarios-'));
  const copy = JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ) as Entry;
  delete copy.$schema;
  copy.code = 'vergleich';
  copy.supplierEvents = [];
  copy.marketEvents = [];
  for (const supplier of copy.suppliers as Entry[]) {
    supplier.reliabilityPermille = 1000;
    supplier.leadTimeDays = 1;
  }
  // One press breaks soon, the others never: the rule repairs at once.
  for (const machine of copy.machines as Entry[]) {
    machine.mtbfHours = machine.key === 'presse-1' ? 6 : 1_000_000;
  }
  // Gloves fall below their minimum on the first day: the rule reorders.
  for (const item of copy.stock as Entry[]) if (item.key === 'handschuhe') item.quantity = 41;
  writeFileSync(join(scenariosDir, 'vergleich.json'), JSON.stringify(copy));

  app = await createTestApp({
    clock,
    scenariosDir,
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
    payload: tenantInput({ scenario: 'vergleich', comparison: true }),
  });
  expect(response.statusCode, response.body).toBe(201);
  const session = response.json<SessionView>();
  firm = { cookie: sessionCookieOf(response.headers['set-cookie']), tenantId: session.tenant.id };
  // The company of the agents may use the test model (it answers a fixed text).
  const settings = await app.inject({
    method: 'POST',
    url: '/api/model-settings',
    headers: { cookie: firm.cookie },
    payload: {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'strictly_confidential',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    },
  });
  expect(settings.statusCode, settings.body).toBe(200);
  const siblings = await withOwnerConnection(
    async (client) =>
      (
        await client.query<{ tenant_id: string; firm_kind: string }>(
          `select tenant_id, firm_kind from simulation_runs where comparison_of = $1
           order by firm_kind`,
          [firm.tenantId],
        )
      ).rows,
  );
  expect(siblings.map((row) => row.firm_kind)).toEqual(['idle', 'rules']);
  idle = siblings[0]!.tenant_id;
  rules = siblings[1]!.tenant_id;

  for (let i = 0; i < FIRST_STEP_OF_DAY_1 + DAYS * 24; i++) {
    const result = await app.simulation.step(firm.tenantId);
    expect(result.status).toBe('stepped');
    steps += 1;
  }
});

afterAll(async () => {
  for (const tenantId of [firm.tenantId, rules, idle]) {
    // Task_18/28: real model costs are booked one to one (1 USD = 1 EUR) on 6400.
    await expectBooksBalanced(database.db, tenantId, { usdRatePpm: 1_000_000 });
    await expectStockConsistent(database.db, tenantId);
    await expectOrdersConsistent(database.db, tenantId);
  }
  await app.close();
  await database.close();
  rmSync(scenariosDir, { recursive: true, force: true });
});

async function one<T extends Record<string, unknown>>(query: string, params: unknown[]) {
  return withOwnerConnection(async (client) => (await client.query<T>(query, params)).rows);
}
const count = async (query: string, tenantId: string) =>
  Number((await one<{ n: string }>(query, [tenantId]))[0]!.n);

describe('the comparison firms', () => {
  it('start with the company: same scenario and seed, own worlds, stepped in lockstep', async () => {
    const runs = await one<{
      tenant_id: string;
      scenario_code: string;
      seed: string;
      tick: number;
      state: string;
    }>(
      `select tenant_id, scenario_code, seed, tick, state from simulation_runs
       where tenant_id = any($1)`,
      [[firm.tenantId, rules, idle]],
    );
    expect(new Set(runs.map((run) => run.tenant_id)).size).toBe(3);
    for (const run of runs) {
      expect({ ...run, tick: Number(run.tick) }).toMatchObject({
        scenario_code: 'vergleich',
        seed: '4711',
        tick: steps,
      });
    }
    // Only the company of the agents is driven by the clock; the others follow it.
    expect(runs.find((run) => run.tenant_id !== firm.tenantId && run.state === 'running')).toBe(
      undefined,
    );
  });

  it('call no model; the company of the agents does', async () => {
    const calls = (tenantId: string) =>
      count('select count(*) as n from model_costs where tenant_id = $1', tenantId);
    expect(await calls(firm.tenantId)).toBeGreaterThan(0);
    expect(await calls(rules)).toBe(0);
    expect(await calls(idle)).toBe(0);
    // The costs of the agents are in the books of their firm only (cost type 6400).
    const agentCosts = (tenantId: string) =>
      count(
        `select coalesce(sum(debit_minor) - sum(credit_minor), 0) as n from journal_lines
         where tenant_id = $1 and account = '6400'`,
        tenantId,
      );
    expect(await agentCosts(rules)).toBe(0);
    expect(await agentCosts(idle)).toBe(0);
  });

  it('get the same requests of the customers on the first day', async () => {
    const day0 = (tenantId: string) =>
      one<{ customer: string; product_kind: string; request_type: string; quantity: number }>(
        `select c.key as customer, r.product_kind, r.request_type, r.quantity
         from customer_requests r join customers c on c.tenant_id = r.tenant_id and c.id = r.customer_id
         where r.tenant_id = $1 and r.day = 0
         order by c.key, r.product_kind, r.request_type, r.quantity`,
        [tenantId],
      );
    const agents = await day0(firm.tenantId);
    expect(agents.length).toBeGreaterThan(0);
    expect(await day0(rules)).toEqual(agents);
    expect(await day0(idle)).toEqual(agents);
  });

  it('rules: offer price from cost times 1.25 for every product on the market', async () => {
    const prices = await one<{ product_kind: string; price_minor: string }>(
      'select product_kind, price_minor from market_offers where tenant_id = $1 order by product_kind',
      [rules],
    );
    // Unit costs of the scenario: screws 36.00 €, drawing parts 140.00 € per 1,000.
    expect(prices.map((row) => [row.product_kind, Number(row.price_minor)])).toEqual([
      ['normschrauben', 4500],
      ['zeichnungsteile', 17_500],
    ]);
  });

  it('rules: every request of a customer is answered with an offer at that price', async () => {
    const open = await one<{ id: string }>(
      `select r.id from customer_requests r
       where r.tenant_id = $1 and r.request_type in ('inquiry', 'order') and r.day < $2
         and not exists (select 1 from offers o where o.tenant_id = r.tenant_id
                         and o.request_id = r.id and o.status <> 'draft')`,
      [rules, DAYS],
    );
    expect(open).toEqual([]);
    expect(
      await count(
        `select count(*) as n from offers where tenant_id = $1 and status <> 'draft'`,
        rules,
      ),
    ).toBeGreaterThan(0);
    // Below the offer price only with a human: the rule never discounts.
    expect(
      await count(
        `select count(*) as n from offers where tenant_id = $1 and price_minor < list_price_minor`,
        rules,
      ),
    ).toBe(0);
  });

  it('rules: offers are numbered in the order of the requests, so a seed gives one year', async () => {
    // The market decides offers in the order of their numbers, one draw each:
    // an order by random ids would give the same seed a different year.
    const rows = await one<{ request: number; offer: number }>(
      `select r.number as request, o.number as offer from offers o
       join customer_requests r on r.tenant_id = o.tenant_id and r.id = o.request_id
       where o.tenant_id = $1 and o.status <> 'draft'
       order by o.number`,
      [rules],
    );
    expect(rows.length).toBeGreaterThan(1);
    const requests = rows.map((row) => row.request);
    expect(requests).toEqual([...requests].sort((a, b) => a - b));
  });

  it('rules: the task of an answered request is closed; none is passed on to a human', async () => {
    const open = await one<{ id: string; state: string }>(
      `select distinct t.id, t.state from tasks t
       join messages m on m.tenant_id = t.tenant_id and m.task_id = t.id
       join customer_requests r on r.tenant_id = m.tenant_id and r.message_id = m.id
       join offers o on o.tenant_id = r.tenant_id and o.request_id = r.id and o.status <> 'draft'
       where t.tenant_id = $1 and t.state <> 'completed'`,
      [rules],
    );
    expect(open).toEqual([]);
  });

  it('rules: reorder at the minimum and pay the booked invoices of the suppliers', async () => {
    const orders = await one<{ key: string; quantity: number }>(
      `select i.key, o.quantity from purchase_orders o
       join stock_items i on i.tenant_id = o.tenant_id and i.id = o.item_id
       where o.tenant_id = $1`,
      [rules],
    );
    expect(orders.map((row) => row.key)).toContain('handschuhe');
    const unpaid = await one<{ reference: string }>(
      `select o.reference from open_items o
       left join journal_lines l on l.tenant_id = o.tenant_id and l.open_item_id = o.id
       where o.tenant_id = $1 and o.account = '3000'
         and o.counterparty in (select name from suppliers where tenant_id = o.tenant_id)
       group by o.id
       having o.amount_minor - coalesce(sum(l.debit_minor), 0) > 0
          and max(o.created_at) < (select sim_time from simulation_runs where tenant_id = o.tenant_id)`,
      [rules],
    );
    expect(unpaid).toEqual([]);
    expect(
      await count(
        `select count(*) as n from journal_entries where tenant_id = $1 and kind = 'payment_out'`,
        rules,
      ),
    ).toBeGreaterThan(0);
  });

  it('rules: standing approvals of the managing director cover every decision; none waits', async () => {
    // Whatever was decided, a human decided it; nothing decides in a human's place.
    for (const tenantId of [firm.tenantId, rules, idle]) {
      expect(
        await count(
          `select count(*) as n from approvals where tenant_id = $1
           and decided_by is not null and decided_by_kind <> 'human'`,
          tenantId,
        ),
      ).toBe(0);
    }
    expect(
      await count(
        `select count(*) as n from approvals where tenant_id = $1
         and state in ('pending', 'revision_requested')`,
        rules,
      ),
    ).toBe(0);
    expect(
      await count('select count(*) as n from standing_approval_uses where tenant_id = $1', rules),
    ).toBeGreaterThan(0);
  });

  it('rules: a fault is repaired at once; where nobody acts, no task is ever worked', async () => {
    const faultTasks = (tenantId: string) =>
      one<{ state: string }>(
        `select state from tasks where tenant_id = $1 and type_code = 'stoermeldung'`,
        [tenantId],
      );
    const ruleFaults = await faultTasks(rules);
    expect(ruleFaults.length).toBeGreaterThan(0);
    // At most the fault of the last step is still on its way.
    expect(
      ruleFaults.filter((task) => !['documented', 'completed'].includes(task.state)).length,
    ).toBeLessThanOrEqual(1);
    // Without orders the machines of that firm stand still and do not break.
    expect(
      await count(
        `select count(*) as n from tasks where tenant_id = $1 and state in ('documented', 'completed')`,
        idle,
      ),
    ).toBe(0);
  });

  it('nobody acts: no price, no offer, no order, no payment', async () => {
    expect(await count('select count(*) as n from market_offers where tenant_id = $1', idle)).toBe(
      0,
    );
    expect(await count('select count(*) as n from offers where tenant_id = $1', idle)).toBe(0);
    expect(
      await count('select count(*) as n from purchase_orders where tenant_id = $1', idle),
    ).toBe(0);
    expect(
      await count(
        `select count(*) as n from journal_entries where tenant_id = $1 and kind = 'payment_out'`,
        idle,
      ),
    ).toBe(0);
  });

  it('the control room sets the three firms side by side', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/simulation',
      headers: { cookie: firm.cookie },
    });
    expect(response.statusCode).toBe(200);
    const view = response.json<SimulationView>();
    if (!view.simulated) throw new Error('not simulated');
    const comparison = view.comparison!;
    // After the last step the company stands at the start of the next day.
    expect(comparison.day).toBe(DAYS + 1);
    expect(comparison.firms.map((row) => row.kind)).toEqual(['agents', 'rules', 'idle']);
    for (const row of comparison.firms) {
      const tenantId = row.kind === 'agents' ? firm.tenantId : row.kind === 'rules' ? rules : idle;
      const [bank] = await one<{ balance_after: string }>(
        `select balance_after from sim_bank_transactions where tenant_id = $1
         order by seq desc limit 1`,
        [tenantId],
      );
      const [revenue] = await one<{ n: string }>(
        `select coalesce(sum(o.amount_minor), 0) as n from deliveries d
         join open_items o on o.tenant_id = d.tenant_id and o.id = d.open_item_id
         where d.tenant_id = $1`,
        [tenantId],
      );
      const [delivered] = await one<{ all: string; on_time: string }>(
        `select count(*) as all, count(*) filter (where late_days = 0) as on_time
         from deliveries where tenant_id = $1`,
        [tenantId],
      );
      expect(row.bankMinor).toBe(Number(bank!.balance_after));
      expect(row.revenueMinor).toBe(Number(revenue!.n));
      expect(row.onTimePermille).toBe(
        Number(delivered!.all) === 0
          ? null
          : Math.round((Number(delivered!.on_time) * 1000) / Number(delivered!.all)),
      );
    }
    const idleRow = comparison.firms.find((row) => row.kind === 'idle')!;
    expect(idleRow).toMatchObject({ revenueMinor: 0, onTimePermille: null });
  });

  // Last: it stops the company for good.
  it('halt with the company when its upper limit of costs is used up, and say why', async () => {
    const post = (url: string, payload: object) =>
      app.inject({ method: 'POST', url, headers: { cookie: firm.cookie }, payload });
    expect(
      (
        await post('/api/model-prices', {
          connector: 'test',
          model: 'test',
          input: '1',
          output: '1',
          checkedOn: '2026-12-18',
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (await post('/api/operating-budgets', { amountMinor: 1, currency: 'USD' })).statusCode,
    ).toBe(200);
    model.script({ text: 'teuer', usage: [10_000, 0] });
    const spent = await app.models.call(firm.tenantId, {
      purpose: 'work',
      caller: { kind: 'system' },
      reason: { code: 'test.call' },
      instructions: { type: 'text', text: 'Answer briefly.', dataClass: 'internal' },
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'Hallo', dataClass: 'internal' }] },
      ],
      maxOutputTokens: 100,
    });
    expect(spent.status).toBe('completed');
    expect(await app.simulation.step(firm.tenantId)).toEqual({
      status: 'halted',
      reason: 'budget_exhausted',
    });
    const ticks = await one<{ tenant_id: string; tick: string }>(
      'select tenant_id, tick from simulation_runs where tenant_id = any($1)',
      [[rules, idle]],
    );
    expect(ticks.map((row) => Number(row.tick))).toEqual([steps, steps]);
    const response = await app.inject({
      method: 'GET',
      url: '/api/simulation',
      headers: { cookie: firm.cookie },
    });
    expect(response.json<SimulationView>()).toMatchObject({
      state: 'halted',
      haltReason: 'budget_exhausted',
      tick: steps,
    });
  });
});
