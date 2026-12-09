import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorView,
  type ApprovalDetailView,
  type CostOverviewView,
  type ModelPricesView,
  type ModelRequest,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import { settleOrphanedReservations } from '../../../apps/server/src/costs/budget-guard.ts';
import { createBudgetGuard } from '../../../apps/server/src/costs/budget-guard.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import type { ModelConnector } from '../../../apps/server/src/models/connector.ts';
import { createModelLayer } from '../../../apps/server/src/models/model-layer.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import {
  createTestApp,
  sessionCookieOf,
  signUp,
  TEST_PASSWORD,
  type SignedUp,
} from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Task_11: costs per call and monthly operating budgets, through the real
// model layer, the action catalog and the test database. Only test models
// answer; none of them reaches a provider.

const clock = manualClock('2026-12-09T08:00:00.000Z');
let app: App;
let database: DatabaseHandle;
let testModel: TestModel;
let claude: TestModel;
let local: TestModel;
beforeAll(async () => {
  testModel = createTestModel();
  claude = createTestModel({ kind: 'claude' });
  local = createTestModel({ kind: 'local' });
  app = await createTestApp({ clock, modelConnectors: { claude, local, test: testModel } });
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });

async function call<T>(
  method: 'GET' | 'POST',
  cookie: string | null,
  url: string,
  payload?: object,
) {
  const response = await app.inject({ method, url, headers: cookie ? { cookie } : {}, payload });
  return { status: response.statusCode, body: response.json<T>() };
}
const get = <T>(cookie: string | null, url: string) => call<T>('GET', cookie, url);
const post = <T>(cookie: string | null, url: string, payload: object = {}) =>
  call<T>('POST', cookie, url, payload);

/** Routes all calls to one connector; the others see nothing. */
async function route(firm: SignedUp, to: 'claude' | 'local' | 'test') {
  const reply = await post(firm.cookie, '/api/model-settings', {
    claudeCeiling: to === 'claude' ? 'strictly_confidential' : 'none',
    localCeiling: to === 'local' ? 'strictly_confidential' : 'none',
    testCeiling: to === 'test' ? 'strictly_confidential' : 'none',
    claudeDecisionModel: 'cloud-small',
    claudeWorkModel: 'cloud-strong',
    localDecisionModel: 'local-small',
    localWorkModel: 'local-strong',
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
}

async function setPrice(
  firm: SignedUp,
  connector: string,
  model: string,
  input: string,
  output: string,
  extra: object = {},
) {
  const reply = await post(firm.cookie, '/api/model-prices', {
    connector,
    model,
    input,
    output,
    checkedOn: '2026-12-09',
    ...extra,
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
}

async function agent(firm: SignedUp, displayName = 'Einkauf-Agent'): Promise<ActorView> {
  const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
    kind: 'agent',
    displayName,
    roleTitle: 'Einkauf',
    supervisorId: firm.session.actor.id,
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return reply.body.actor;
}

async function setBudget(cookie: string, actorId: string | undefined, amountMinor: number) {
  return post<unknown>(cookie, '/api/operating-budgets', {
    ...(actorId ? { actorId } : {}),
    amountMinor,
    currency: 'USD',
  });
}

function ask(caller: ModelRequest['caller'], overrides: Partial<ModelRequest> = {}): ModelRequest {
  return {
    purpose: 'work',
    caller,
    reason: { code: 'test.call' },
    instructions: { type: 'text', text: 'Answer briefly.', dataClass: 'internal' },
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello', dataClass: 'internal' }] }],
    maxOutputTokens: 100,
    ...overrides,
  };
}
const asAgent = (actor: ActorView, overrides: Partial<ModelRequest> = {}) =>
  ask({ kind: 'agent', id: actor.id }, overrides);

async function overview(firm: SignedUp, period?: string) {
  const reply = await get<CostOverviewView>(
    firm.cookie,
    `/api/costs${period ? `?period=${period}` : ''}`,
  );
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body;
}
const budgetOf = async (firm: SignedUp, actor: ActorView, period?: string) =>
  (await overview(firm, period)).actors.find((line) => line.actorId === actor.id)!.budget!;

async function bookings(tenantId: string) {
  return withOwnerConnection(async (client) => {
    const result = await client.query<{
      call_id: string;
      flag: string;
      amount_micros: string | null;
      period: string;
      price_source: string;
      rates: Record<string, number> | null;
      actor_id: string | null;
      task_id: string | null;
    }>('select * from model_costs where tenant_id = $1 order by created_seq', [tenantId]);
    return result.rows;
  });
}
const eventNames = async (tenantId: string) => (await eventsOf(tenantId)).map((e) => e.name);
const count = (names: string[], name: string) => names.filter((n) => n === name).length;

/** A firm that calls the test model at 1 $ per million tokens (1 micro per token). */
async function pricedFirm() {
  clock.set('2026-12-09T08:00:00.000Z');
  const firm = await signUp(app);
  await route(firm, 'test');
  await setPrice(firm, 'test', 'test', '1', '1');
  return firm;
}

describe('booking: cost per call', () => {
  it('books tokens times price with the flag measured and the caller and task', async () => {
    const firm = await pricedFirm();
    testModel.script({ text: 'ok', usage: [12_345, 678] });
    const taskId = '11111111-2222-4333-8444-555555555555';
    const result = await app.models.call(
      firm.session.tenant.id,
      ask({ kind: 'human', id: firm.session.actor.id }, { reason: { code: 'test.call', taskId } }),
    );
    expect(result.status).toBe('completed');
    const [booking] = await bookings(firm.session.tenant.id);
    expect(booking).toMatchObject({
      call_id: result.callId,
      flag: 'measured',
      amount_micros: '13023',
      period: '2026-12',
      price_source: 'company',
      actor_id: firm.session.actor.id,
      task_id: taskId,
    });
    const view = await overview(firm);
    expect(view.totals).toEqual({
      measuredMicros: 13_023,
      estimatedMicros: 0,
      unknownCalls: 0,
      calls: 1,
    });
    expect(view.tasks).toEqual([expect.objectContaining({ taskId, measuredMicros: 13_023 })]);
    const booked = (await eventsOf(firm.session.tenant.id)).find(
      (e) => e.name === 'model_cost.booked',
    )!;
    expect(booked.payload).toMatchObject({
      callId: result.callId,
      flag: 'measured',
      amountMicros: 13_023,
    });
  });

  it('uses the shipped start value when the company has no price of its own', async () => {
    clock.set('2026-12-09T08:00:00.000Z');
    const firm = await signUp(app);
    await route(firm, 'claude');
    // A provider model with a start value (Opus 5.5: 4 $ / 20 $).
    const reply = await post(firm.cookie, '/api/model-settings', {
      claudeCeiling: 'strictly_confidential',
      localCeiling: 'none',
      testCeiling: 'none',
      claudeDecisionModel: 'claude-opus-5-5',
      claudeWorkModel: 'claude-opus-5-5',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    });
    expect(reply.status).toBe(200);
    claude.script({ text: 'ok', usage: [1000, 500] });
    await app.models.call(
      firm.session.tenant.id,
      ask({ kind: 'human', id: firm.session.actor.id }),
    );
    const [booking] = await bookings(firm.session.tenant.id);
    expect(booking).toMatchObject({
      flag: 'measured',
      amount_micros: '14000',
      price_source: 'default',
    });
  });

  it('a call after a price change uses the new price; earlier bookings stay as they were', async () => {
    const firm = await pricedFirm();
    const tenantId = firm.session.tenant.id;
    const caller = { kind: 'human' as const, id: firm.session.actor.id };
    testModel.script({ text: 'one', usage: [1000, 0] });
    await app.models.call(tenantId, ask(caller));
    clock.advance(60 * 60 * 1000);
    await setPrice(firm, 'test', 'test', '3', '1');
    // Even an entry valid from the past does not revalue a booked call.
    await setPrice(firm, 'test', 'test', '5', '5', { validFrom: '2026-12-01T00:00:00Z' });
    testModel.script({ text: 'two', usage: [1000, 0] });
    await app.models.call(tenantId, ask(caller));
    const [first, second] = await bookings(tenantId);
    expect(first).toMatchObject({ amount_micros: '1000' });
    expect(first!.rates).toMatchObject({ inputMicrosPerMTok: 1_000_000 });
    expect(second).toMatchObject({ amount_micros: '3000' });
    const prices = await get<ModelPricesView>(firm.cookie, '/api/model-prices');
    const active = prices.body.prices.filter((p) => p.connector === 'test' && p.active);
    expect(active).toEqual([expect.objectContaining({ inputMicrosPerMTok: 3_000_000 })]);
  });

  it('a local model without a price is booked as unknown, never as a measured zero', async () => {
    clock.set('2026-12-09T08:00:00.000Z');
    const firm = await signUp(app);
    await route(firm, 'local');
    const bot = await agent(firm);
    expect((await setBudget(firm.cookie, bot.id, 1000)).status).toBe(200);
    local.script({ text: 'ok', usage: [100, 50] }, { text: 'ok', usage: [null, null] });
    const caller = { kind: 'human' as const, id: firm.session.actor.id };
    expect((await app.models.call(firm.session.tenant.id, ask(caller))).status).toBe('completed');
    expect((await app.models.call(firm.session.tenant.id, asAgent(bot))).status).toBe('completed');
    const rows = await bookings(firm.session.tenant.id);
    expect(rows.map((row) => [row.flag, row.amount_micros, row.price_source])).toEqual([
      ['unknown', null, 'none'],
      ['unknown', null, 'none'],
    ]);
    // Entered explicitly as free, it is measured.
    await setPrice(firm, 'local', 'local-strong', '0', '0');
    local.script({ text: 'ok', usage: [100, 50] });
    await app.models.call(firm.session.tenant.id, ask(caller));
    expect((await bookings(firm.session.tenant.id)).at(-1)).toMatchObject({
      flag: 'measured',
      amount_micros: '0',
    });
    expect((await overview(firm)).totals.unknownCalls).toBe(2);
  });

  it('a cloud model without a price is refused for an agent, without contact', async () => {
    clock.set('2026-12-09T08:00:00.000Z');
    const firm = await signUp(app);
    await route(firm, 'claude');
    const bot = await agent(firm);
    await setBudget(firm.cookie, bot.id, 1000);
    const before = claude.calls.length;
    const result = await app.models.call(firm.session.tenant.id, asAgent(bot));
    expect(result).toMatchObject({ status: 'refused', reason: 'guard', detail: 'price_missing' });
    expect(claude.calls.length).toBe(before);
  });

  it('a failed call without token counts is booked as estimated', async () => {
    const firm = await pricedFirm();
    const caller = { kind: 'human' as const, id: firm.session.actor.id };
    const layer = layerOf(testModel, { maxAttempts: 1 });
    testModel.script({ error: 'timeout' });
    await layer.call(firm.session.tenant.id, ask(caller));
    testModel.script({ error: 'auth_failed' });
    await layer.call(firm.session.tenant.id, ask(caller));
    testModel.script({ error: 'server_error', usage: [10, 5] });
    await layer.call(firm.session.tenant.id, ask(caller));
    const rows = await bookings(firm.session.tenant.id);
    expect(rows.map((row) => row.flag)).toEqual(['estimated', 'estimated', 'measured']);
    // A timeout may have cost the whole bound; a refused key cost nothing.
    expect(Number(rows[0]!.amount_micros)).toBeGreaterThan(2000);
    expect(rows[1]!.amount_micros).toBe('0');
    expect(rows[2]!.amount_micros).toBe('15');
  });
});

/** Own layer around a connector, with the budget guard of the app. */
function layerOf(model: ModelConnector, retry: { maxAttempts: number } = { maxAttempts: 3 }) {
  return createModelLayer({
    db: database.db,
    catalog,
    connectors: {
      claude: createTestModel({ kind: 'claude' }),
      local: createTestModel({ kind: 'local' }),
      test: model,
    },
    sleep: async () => {},
    retry: { ...retry, baseDelayMs: 0, maxDelayMs: 0 },
    guard: createBudgetGuard({ db: database.db, catalog, clock }),
  });
}

describe('budget: warning at 80 %, stop at 100 %', () => {
  it('warns exactly once and refuses the next call when the budget is used up', async () => {
    const firm = await pricedFirm();
    const tenantId = firm.session.tenant.id;
    const bot = await agent(firm);
    // 10 cent = 100,000 micros; every call costs 10,000.
    expect((await setBudget(firm.cookie, bot.id, 10)).status).toBe(200);
    for (let i = 1; i <= 10; i += 1) {
      testModel.script({ text: `call ${i}`, usage: [10_000, 0] });
      const result = await app.models.call(tenantId, asAgent(bot));
      expect(result.status, `call ${i}`).toBe('completed');
      const names = await eventNames(tenantId);
      expect(count(names, 'operating_budget.warning_reached'), `call ${i}`).toBe(i >= 8 ? 1 : 0);
      expect(count(names, 'operating_budget.exhausted'), `call ${i}`).toBe(i >= 10 ? 1 : 0);
    }
    const before = testModel.calls.length;
    const refused = await app.models.call(tenantId, asAgent(bot));
    expect(refused).toMatchObject({
      status: 'refused',
      reason: 'guard',
      detail: 'budget_exhausted',
    });
    expect(testModel.calls.length).toBe(before);
    expect(count(await eventNames(tenantId), 'operating_budget.exhausted')).toBe(1);
    expect(await budgetOf(firm, bot)).toMatchObject({
      limitMicros: 100_000,
      spentMicros: 100_000,
      reservedMicros: 0,
      percent: 100,
      warning: true,
      exhausted: true,
    });
  });

  it('refuses an agent without a budget, but lets people call', async () => {
    const firm = await pricedFirm();
    const bot = await agent(firm);
    const refused = await app.models.call(firm.session.tenant.id, asAgent(bot));
    expect(refused).toMatchObject({ status: 'refused', detail: 'no_budget' });
    const human = await app.models.call(
      firm.session.tenant.id,
      ask({ kind: 'human', id: firm.session.actor.id }),
    );
    expect(human.status).toBe('completed');
  });

  it('the company cap stops every call of the company', async () => {
    const firm = await pricedFirm();
    expect((await setBudget(firm.cookie, undefined, 1)).status).toBe(200);
    const caller = { kind: 'human' as const, id: firm.session.actor.id };
    testModel.script({ text: 'big', usage: [10_000, 0] });
    expect((await app.models.call(firm.session.tenant.id, ask(caller))).status).toBe('completed');
    const refused = await app.models.call(firm.session.tenant.id, ask(caller));
    expect(refused).toMatchObject({ status: 'refused', detail: 'budget_exhausted' });
    expect((await overview(firm)).company).toMatchObject({ limitMicros: 10_000, exhausted: true });
  });

  it('with an empty budget the agent can still be stopped and its budget changed', async () => {
    const firm = await pricedFirm();
    const bot = await agent(firm);
    await setBudget(firm.cookie, bot.id, 1);
    testModel.script({ text: 'all', usage: [10_000, 0] });
    await app.models.call(firm.session.tenant.id, asAgent(bot));
    expect((await budgetOf(firm, bot)).exhausted).toBe(true);
    expect((await setBudget(firm.cookie, bot.id, 2)).status).toBe(200);
    expect((await budgetOf(firm, bot)).exhausted).toBe(false);
    const stop = await post(firm.cookie, `/api/actors/${bot.id}/deactivate`);
    expect(stop.status, JSON.stringify(stop.body)).toBe(200);
  });
});

describe('budget: parallel calls', () => {
  it('never lets spent plus reserved exceed the budget, and nothing stays reserved', async () => {
    const firm = await pricedFirm();
    const tenantId = firm.session.tenant.id;
    const bot = await agent(firm);
    // 5 cent = 50,000 micros; the bound of one call is about 7,000.
    await setBudget(firm.cookie, bot.id, 5);
    const observed: number[] = [];
    const inner = createTestModel();
    const watching: ModelConnector = {
      kind: 'test',
      status: () => inner.status(),
      async complete(request) {
        const [row] = await withOwnerConnection(
          async (client) =>
            (
              await client.query<{ spent: string; reserved: string }>(
                `select spent_micros as spent, reserved_micros as reserved from budget_periods
               where tenant_id = $1`,
                [tenantId],
              )
            ).rows,
        );
        observed.push(Number(row!.spent) + Number(row!.reserved));
        await new Promise((resolve) => setTimeout(resolve, 5));
        inner.script({ text: 'ok', usage: [3000, 0] });
        return inner.complete(request);
      },
    };
    const layer = layerOf(watching);
    const results = await Promise.all(
      Array.from({ length: 25 }, () => layer.call(tenantId, asAgent(bot))),
    );
    const completed = results.filter((result) => result.status === 'completed').length;
    const refused = results.filter((result) => result.status === 'refused').length;
    expect(completed + refused).toBe(25);
    expect(completed).toBeGreaterThanOrEqual(6);
    expect(refused).toBeGreaterThan(0);
    expect(Math.max(...observed)).toBeLessThanOrEqual(50_000);
    const budget = await budgetOf(firm, bot);
    expect(budget.reservedMicros).toBe(0);
    expect(budget.spentMicros).toBe(3000 * completed);
    expect(budget.spentMicros).toBeLessThanOrEqual(50_000);
    const open = await withOwnerConnection(
      async (client) =>
        (
          await client.query(
            'select id from cost_reservations where tenant_id = $1 and settled_at is null',
            [tenantId],
          )
        ).rows,
    );
    expect(open).toEqual([]);
  });

  it('releases the reservation when the call throws, and settles orphans at start', async () => {
    const firm = await pricedFirm();
    const tenantId = firm.session.tenant.id;
    const bot = await agent(firm);
    await setBudget(firm.cookie, bot.id, 5);
    const broken = createModelLayer({
      db: database.db,
      catalog,
      connectors: {
        claude: createTestModel({ kind: 'claude' }),
        local: createTestModel({ kind: 'local' }),
        test: createTestModel(),
      },
      guard: createBudgetGuard({ db: database.db, catalog, clock }),
      filters: [
        {
          outbound: async (connectorCall) => connectorCall,
          inbound: async () => {
            throw new Error('filter broke');
          },
        },
      ],
    });
    await expect(broken.call(tenantId, asAgent(bot))).rejects.toThrow('filter broke');
    expect((await budgetOf(firm, bot)).reservedMicros).toBe(0);
    expect((await bookings(tenantId)).map((row) => row.flag)).toEqual(['measured']);

    // A reservation left behind by a crash between reserve and settle.
    const guard = createBudgetGuard({ db: database.db, catalog, clock });
    const permit = await guard.before(
      {
        tenantId,
        callId: '99999999-2222-4333-8444-555555555555',
        request: asAgent(bot),
        connector: 'test',
        model: 'test',
        dataClass: 'internal',
      },
      { system: 'x', messages: [], tools: [], maxOutputTokens: 100, maxAttempts: 3 },
    );
    expect(permit).toMatchObject({ ok: true });
    expect((await budgetOf(firm, bot)).reservedMicros).toBeGreaterThan(0);
    // Only this company: the running calls of parallel test files are not orphans.
    expect(await settleOrphanedReservations(database.db, catalog, { tenantId })).toBe(1);
    const budget = await budgetOf(firm, bot);
    expect(budget.reservedMicros).toBe(0);
    expect(budget.spentMicros).toBeGreaterThan(0);
    expect((await bookings(tenantId)).at(-1)).toMatchObject({ flag: 'estimated' });
  });

  it('settles orphans of the given company only, and a late booking of a settled call books nothing twice', async () => {
    const firm = await pricedFirm();
    const other = await pricedFirm();
    const tenantId = firm.session.tenant.id;
    const bot = await agent(firm);
    const otherBot = await agent(other);
    await setBudget(firm.cookie, bot.id, 5);
    await setBudget(other.cookie, otherBot.id, 5);
    const guard = createBudgetGuard({ db: database.db, catalog, clock });
    const size = { system: 'x', messages: [], tools: [], maxOutputTokens: 100, maxAttempts: 3 };
    const info = (tenant: string, callId: string, who: ActorView) => ({
      tenantId: tenant,
      callId,
      request: asAgent(who),
      connector: 'test' as const,
      model: 'test',
      dataClass: 'internal' as const,
    });
    const mine = info(tenantId, '99999999-3333-4333-8444-555555555555', bot);
    const theirs = info(other.session.tenant.id, '99999999-4444-4333-8444-555555555555', otherBot);
    const permit = await guard.before(mine, size);
    expect(permit).toMatchObject({ ok: true });
    expect(await guard.before(theirs, size)).toMatchObject({ ok: true });

    expect(await settleOrphanedReservations(database.db, catalog, { tenantId })).toBe(1);
    expect((await budgetOf(other, otherBot)).reservedMicros).toBeGreaterThan(0);

    // The call was still running (another process): its own booking comes late.
    await guard.after!({
      ...mine,
      reservation: (permit as { reservation: string }).reservation,
      outcome: 'completed',
      usage: { inputTokens: 10, outputTokens: 5 },
      attempts: 1,
    });
    const rows = (await bookings(tenantId)).filter(
      (row) => row.call_id === '99999999-3333-4333-8444-555555555555',
    );
    expect(rows).toHaveLength(1);
    expect((await budgetOf(firm, bot)).reservedMicros).toBe(0);
    await guard.after!({
      ...theirs,
      reservation: await withOwnerConnection(
        async (client) =>
          (
            await client.query<{ id: string }>(
              'select id from cost_reservations where call_id = $1',
              ['99999999-4444-4333-8444-555555555555'],
            )
          ).rows[0]!.id,
      ),
      outcome: 'completed',
      usage: { inputTokens: 10, outputTokens: 5 },
      attempts: 1,
    });
    expect((await budgetOf(other, otherBot)).reservedMicros).toBe(0);
  });
});

describe('budget: periods follow the company clock', () => {
  it('starts a fresh period at midnight of the first day in the company time zone', async () => {
    const firm = await pricedFirm();
    const tenantId = firm.session.tenant.id;
    const bot = await agent(firm);
    await setBudget(firm.cookie, bot.id, 1);
    // 31.12. 23:59:59 in Berlin (CET, UTC+1).
    clock.set('2026-12-31T22:59:59.000Z');
    testModel.script({ text: 'all', usage: [10_000, 0] });
    await app.models.call(tenantId, asAgent(bot));
    expect(await app.models.call(tenantId, asAgent(bot))).toMatchObject({
      status: 'refused',
      detail: 'budget_exhausted',
    });
    clock.set('2026-12-31T23:00:00.000Z');
    await relogin(firm);
    expect((await app.models.call(tenantId, asAgent(bot))).status).toBe('completed');
    const fresh = await budgetOf(firm, bot, '2027-01');
    expect(fresh.spentMicros).toBeLessThan(10_000);
    expect((await budgetOf(firm, bot, '2026-12')).spentMicros).toBe(10_000);
    expect((await overview(firm)).period).toBe('2027-01');
  });

  it('a call that crosses the month boundary counts in the month it started', async () => {
    const firm = await pricedFirm();
    const tenantId = firm.session.tenant.id;
    const bot = await agent(firm);
    await setBudget(firm.cookie, bot.id, 5);
    clock.set('2027-01-31T22:59:59.000Z');
    const inner = createTestModel();
    const slow: ModelConnector = {
      kind: 'test',
      status: () => inner.status(),
      async complete(request) {
        clock.set('2027-01-31T23:00:30.000Z');
        inner.script({ text: 'late', usage: [500, 0] });
        return inner.complete(request);
      },
    };
    expect((await layerOf(slow).call(tenantId, asAgent(bot))).status).toBe('completed');
    expect((await bookings(tenantId)).at(-1)).toMatchObject({ period: '2027-01' });
    await relogin(firm);
    expect((await budgetOf(firm, bot, '2027-01')).spentMicros).toBe(500);
    expect((await budgetOf(firm, bot, '2027-02')).spentMicros).toBe(0);
  });
});

async function relogin(firm: SignedUp) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email: firm.email, password: TEST_PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  firm.cookie = sessionCookieOf(response.headers['set-cookie']);
}

describe('changing a budget is a money decision', () => {
  it('a manager below the top files a request; after the approval the agent calls again', async () => {
    const firm = await pricedFirm();
    const tenantId = firm.session.tenant.id;
    const bot = await agent(firm);
    await setBudget(firm.cookie, bot.id, 1);
    testModel.script({ text: 'all', usage: [10_000, 0] });
    await app.models.call(tenantId, asAgent(bot));
    expect((await app.models.call(tenantId, asAgent(bot))).status).toBe('refused');

    const hans = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Hans Hallenleiter',
      roleTitle: 'Leitung',
      supervisorId: firm.session.actor.id,
      password: TEST_PASSWORD,
    });
    expect(hans.status, JSON.stringify(hans.body)).toBe(201);
    const grant = await post(firm.cookie, `/api/actors/${hans.body.actor.id}/permissions`, {
      permission: 'operating_budget.set',
      scopeType: 'tenant',
    });
    expect(grant.status, JSON.stringify(grant.body)).toBe(201);
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: hans.body.actor.email, password: TEST_PASSWORD },
    });
    const hansCookie = sessionCookieOf(login.headers['set-cookie']);

    const filed = await setBudget(hansCookie, bot.id, 500);
    expect(filed.status, JSON.stringify(filed.body)).toBe(202);
    const { approval } = filed.body as { approval: ApprovalDetailView };
    expect(approval.approvalClass).toBe('money');
    expect((await budgetOf(firm, bot)).limitMicros).toBe(10_000);
    expect((await app.models.call(tenantId, asAgent(bot))).status).toBe('refused');

    const shown = await get<ApprovalDetailView>(firm.cookie, `/api/approvals/${approval.id}`);
    const approved = await post<ApprovalDetailView>(
      firm.cookie,
      `/api/approvals/${approval.id}/approve`,
      { checksum: shown.body.checksum },
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect((await budgetOf(firm, bot)).limitMicros).toBe(5_000_000);
    expect((await app.models.call(tenantId, asAgent(bot))).status).toBe('completed');
    expect(await eventNames(tenantId)).toContain('operating_budget.changed');
  });

  it('an agent never raises its own budget, and needs an approval for others', async () => {
    const firm = await pricedFirm();
    const tenantId = firm.session.tenant.id;
    const bot = await agent(firm);
    const other = await agent(firm, 'Vertrieb-Agent');
    const grant = await post(firm.cookie, `/api/actors/${bot.id}/permissions`, {
      permission: 'operating_budget.set',
      scopeType: 'tenant',
    });
    expect(grant.status, JSON.stringify(grant.body)).toBe(201);
    const actor = { kind: 'agent' as const, id: bot.id };
    const own = await catalog.run(database.db, tenantId, { actor }, 'operating_budget.set', {
      actorId: bot.id,
      amountMinor: 100_000,
      currency: 'USD',
    });
    expect(own).toMatchObject({ status: 'denied', reason: 'own_budget' });
    const forOther = await catalog.run(database.db, tenantId, { actor }, 'operating_budget.set', {
      actorId: other.id,
      amountMinor: 100,
      currency: 'USD',
    });
    expect(forOther.status).toBe('pending_approval');
    expect((await overview(firm)).actors.find((a) => a.actorId === other.id)!.budget).toBeNull();
  });

  it('without the permission the budget cannot be set, and not for people', async () => {
    const firm = await pricedFirm();
    const bot = await agent(firm);
    const outsider = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Olaf Ohne',
      roleTitle: 'Werker',
      supervisorId: firm.session.actor.id,
      password: TEST_PASSWORD,
    });
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: outsider.body.actor.email, password: TEST_PASSWORD },
    });
    const cookie = sessionCookieOf(login.headers['set-cookie']);
    expect((await setBudget(cookie, bot.id, 100)).status).toBe(403);
    expect((await get(cookie, '/api/costs')).status).toBe(403);
    expect((await post(cookie, '/api/model-prices', {})).status).toBe(403);
    const forHuman = await setBudget(firm.cookie, outsider.body.actor.id, 100);
    expect(forHuman.status).toBe(422);
  });
});

describe('costs: tenants and login', () => {
  it('a second company sees nothing of the first and cannot set its budgets', async () => {
    const first = await pricedFirm();
    const bot = await agent(first);
    await setBudget(first.cookie, bot.id, 100);
    testModel.script({ text: 'ok', usage: [100, 0] });
    await app.models.call(first.session.tenant.id, asAgent(bot));
    const second = await pricedFirm();
    const view = await overview(second);
    expect(view.totals.calls).toBe(0);
    expect(view.actors.some((line) => line.actorId === bot.id)).toBe(false);
    const foreign = await setBudget(second.cookie, bot.id, 100_000);
    expect(foreign.status).toBe(422);
    const prices = await get<ModelPricesView>(second.cookie, '/api/model-prices');
    expect(prices.body.prices.filter((p) => p.source === 'company')).toHaveLength(1);
  });

  it('answers 401 without a session', async () => {
    expect((await get(null, '/api/costs')).status).toBe(401);
    expect((await get(null, '/api/model-prices')).status).toBe(401);
    expect((await post(null, '/api/model-prices')).status).toBe(401);
    expect((await post(null, '/api/operating-budgets')).status).toBe(401);
  });
});
