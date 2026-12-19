import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  manualClock,
  type ActorView,
  type CostOverviewView,
  type GoalView,
  type SessionView,
  type SimulationView,
  type TaskDetailView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import { simulationRuns } from '../../../apps/server/src/db/schema.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import type { SimulationModule } from '../../../apps/server/src/simulation/simulation-service.ts';
import { sweepTaskDeadlines } from '../../../apps/server/src/tasks/deadline-sweep.ts';
import {
  createTestApp,
  sessionCookieOf,
  signUp,
  tenantInput,
  TEST_PASSWORD,
} from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf } from '../../support/events.ts';
import { expectBooksBalanced } from '../../support/ledger.ts';

// Unter der Last der Gesamt-Suite brauchen diese Abläufe länger als die üblichen 5 Sekunden.
vi.setConfig({ testTimeout: 30_000 });

// Task_17: companies from a scenario, the simulation clock and its step in a
// fixed order, emergency stop and upper limit of costs, the reset into a new
// run. Real time comes from a manual clock; only the test model answers.

const clock = manualClock('2026-12-16T08:00:00.000Z');
const START = '2027-01-04T07:00:00.000Z';

/** Probe of the outside world: draws from its stream and remembers them per company. */
const draws = new Map<string, number[]>();
const probe: SimulationModule = {
  subsystem: 'market',
  phase: 'market',
  async run(ctx) {
    const value = ctx.random.int(1, 1_000_000);
    draws.set(ctx.tenantId, [...(draws.get(ctx.tenantId) ?? []), value]);
    return { draw: value };
  },
};

/** Companies whose bank module draws many more numbers than usual (stream independence). */
const greedy = new Set<string>();
const bank: SimulationModule = {
  subsystem: 'bank',
  phase: 'bank',
  async run(ctx) {
    const extra = greedy.has(ctx.tenantId) ? 1_000 : 1;
    let sum = 0;
    for (let i = 0; i < extra; i++) sum += ctx.random.int(0, 9);
    return { draws: extra, sum };
  },
};

let app: App;
let database: DatabaseHandle;
let testModel: TestModel;
beforeAll(async () => {
  testModel = createTestModel();
  app = await createTestApp({
    clock,
    simulationModules: [bank, probe],
    modelConnectors: {
      claude: createTestModel({
        kind: 'claude',
        status: { available: false, reason: 'missing_key' },
      }),
      local: createTestModel({
        kind: 'local',
        status: { available: false, reason: 'missing_url' },
      }),
      test: testModel,
    },
  });
  database = connectDatabase(testAppUrl());
});
/** Every company of this file; its books are checked at the end (Task_18). */
const companies = new Set<string>();
afterAll(async () => {
  for (const tenantId of companies) await expectBooksBalanced(database.db, tenantId);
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
  return {
    status: response.statusCode,
    body: response.json<T>(),
    setCookie: response.headers['set-cookie'],
  };
}
const get = <T>(cookie: string | null, url: string) => call<T>('GET', cookie, url);
const post = <T>(cookie: string | null, url: string, payload: object = {}) =>
  call<T>('POST', cookie, url, payload);

interface Firm {
  cookie: string;
  session: SessionView;
  label: string;
}

async function fromScenario(extra: Record<string, unknown> = {}): Promise<Firm> {
  const input = tenantInput({ scenario: 'schraubenhersteller', ...extra });
  const reply = await post<SessionView>(null, '/api/tenants', input);
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  companies.add(reply.body.tenant.id);
  return {
    cookie: sessionCookieOf(reply.setCookie),
    session: reply.body,
    label: input.mailDomainLabel as string,
  };
}

async function clockOf(firm: Firm) {
  const reply = await get<SimulationView>(firm.cookie, '/api/simulation');
  expect(reply.status).toBe(200);
  if (!reply.body.simulated) throw new Error('not simulated');
  return reply.body;
}

const tenantOf = (firm: Firm) => firm.session.tenant.id;
const names = async (firm: Firm) => (await eventsOf(tenantOf(firm))).map((event) => event.name);

describe('a company from a scenario', () => {
  it('is built with units, agents and the upper limit, on the simulation clock', async () => {
    const firm = await fromScenario();
    const view = await clockOf(firm);
    expect(view).toMatchObject({
      state: 'paused',
      haltReason: null,
      tick: 0,
      simTime: START,
      day: 0,
      tempo: 'normal',
      seed: '4711',
      runNumber: 1,
      scenario: { code: 'schraubenhersteller' },
      emergencyStop: null,
    });
    expect(view.cap).toEqual({ limitMicros: 20_000_000, spentMicros: 0 });
    const list = (await get<ActorView[]>(firm.cookie, '/api/actors')).body;
    // Task_19 adds the purchasing agent of the scenario (Task_19, assumption: the
    // scenario decides who watches the stock): four agents became five. Task_22
    // adds the market research agent (approved by the user, 17.12.2026): six.
    // Task_23 adds the design agent, Task_24 the marketing agent (both approved
    // by the user, 18.12.2026): eight.
    expect(list.filter((actor) => actor.kind === 'agent')).toHaveLength(8);
    // Human positions stay vacant: only the founder is a person.
    expect(list.filter((actor) => actor.kind === 'human')).toHaveLength(1);
    // An agent whose supervisor position is vacant reports to the top.
    const ceoId = firm.session.actor.id;
    expect(
      list.filter((actor) => actor.kind === 'agent').every((a) => a.supervisorId === ceoId),
    ).toBe(true);
    // Everything after the run is created happens at the start time of the scenario.
    const events = await eventsOf(tenantOf(firm));
    const created = events.findIndex((event) => event.name === 'simulation_run.created');
    expect(created).toBeGreaterThan(0);
    expect(events[0]!.simulated_at).toBeNull();
    for (const event of events.slice(created + 1)) {
      expect(event.simulated_at?.toISOString(), event.name).toBe(START);
    }
  });

  it('refuses an unknown scenario with the field named', async () => {
    const reply = await post<{ fields: Record<string, string> }>(
      null,
      '/api/tenants',
      tenantInput({ scenario: 'gibt-es-nicht' }),
    );
    expect(reply.status).toBe(422);
    expect(reply.body.fields).toEqual({ scenario: 'not_found' });
  });

  it('lists the scenarios to a logged-in person', async () => {
    const firm = await fromScenario();
    expect((await get(null, '/api/scenarios')).status).toBe(401);
    const reply = await get<{ code: string; seed: string }[]>(firm.cookie, '/api/scenarios');
    expect(reply.status).toBe(200);
    expect(reply.body).toContainEqual(
      expect.objectContaining({ code: 'schraubenhersteller', seed: '4711' }),
    );
  });

  it('a company from the plain signup has no simulation clock', async () => {
    const firm = await signUp(app);
    const view = await get<SimulationView>(firm.cookie, '/api/simulation');
    expect(view.body).toEqual({ simulated: false });
    const start = await post<{ reason: string }>(firm.cookie, '/api/simulation/start');
    expect(start.status).toBe(403);
    expect(start.body.reason).toBe('no_simulation_run');
  });

  it('answers 401 without a session', async () => {
    expect((await get(null, '/api/simulation')).status).toBe(401);
    for (const path of ['start', 'pause', 'tempo', 'step', 'reset']) {
      expect((await post(null, `/api/simulation/${path}`)).status, path).toBe(401);
    }
  });
});

describe('the simulation clock', () => {
  it('starts, changes its tempo and pauses', async () => {
    const firm = await fromScenario();
    expect((await post<SimulationView>(firm.cookie, '/api/simulation/start')).body).toMatchObject({
      state: 'running',
      tempo: 'normal',
    });
    const again = await post<{ reason: string }>(firm.cookie, '/api/simulation/start');
    expect(again.status).toBe(403);
    expect(again.body.reason).toBe('already_running');
    const fast = await post<SimulationView>(firm.cookie, '/api/simulation/start', {
      tempo: 'fast',
    });
    expect(fast.body).toMatchObject({ state: 'running', tempo: 'fast' });
    expect((await post<SimulationView>(firm.cookie, '/api/simulation/pause')).body).toMatchObject({
      state: 'paused',
    });
    const paused = await post<{ reason: string }>(firm.cookie, '/api/simulation/pause');
    expect(paused.body.reason).toBe('not_running');
    const slow = await post<SimulationView>(firm.cookie, '/api/simulation/tempo', {
      tempo: 'slow',
    });
    expect(slow.body).toMatchObject({ state: 'paused', tempo: 'slow' });
    const wrong = await post<{ fields: object }>(firm.cookie, '/api/simulation/tempo', {
      tempo: 'warp',
    });
    expect(wrong.status).toBe(422);
  });

  it('a step by hand moves the clock one hour in the fixed order', async () => {
    const firm = await fromScenario();
    const reply = await post<SimulationView>(firm.cookie, '/api/simulation/step');
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    expect(reply.body).toMatchObject({
      tick: 1,
      simTime: '2027-01-04T08:00:00.000Z',
      state: 'paused',
    });
    const events = await eventsOf(tenantOf(firm));
    const requested = events.find((event) => event.name === 'simulation_clock.step_requested')!;
    expect(requested.actor_kind).toBe('human');
    const order = events
      .map((event) => event.name)
      .filter(
        (name) =>
          name.startsWith('simulation_clock.') && name !== 'simulation_clock.step_requested',
      );
    expect(order).toEqual(['simulation_clock.advanced', 'simulation_clock.ticked']);
    const ticked = events.find((event) => event.name === 'simulation_clock.ticked')!;
    expect(ticked.payload).toMatchObject({
      tick: 1,
      results: { market: { draw: draws.get(tenantOf(firm))![0] } },
    });
    expect(ticked.simulated_at?.toISOString()).toBe('2027-01-04T08:00:00.000Z');
  });

  it('a step while the clock runs is refused (the driver steps)', async () => {
    const firm = await fromScenario();
    await post(firm.cookie, '/api/simulation/start');
    const reply = await post<{ reason: string }>(firm.cookie, '/api/simulation/step');
    expect(reply.status).toBe(403);
    expect(reply.body.reason).toBe('already_running');
  });

  it('two steps for the same moment: only one moves the clock', async () => {
    const firm = await fromScenario();
    const [a, b] = await Promise.all([
      app.simulation.step(tenantOf(firm)),
      app.simulation.step(tenantOf(firm)),
    ]);
    expect([a.status, b.status].sort()).toEqual(['skipped', 'stepped']);
    expect((await clockOf(firm)).tick).toBe(1);
  });

  it('a step by hand while a step of the clock still runs moves the clock once more', async () => {
    // Task_26: paused while a tick of the running clock was still busy, "Ein
    // Schritt" waited for that tick and then did nothing of its own.
    const firm = await fromScenario();
    const running = app.simulation.step(tenantOf(firm));
    const reply = await post(firm.cookie, '/api/simulation/step');
    expect(reply.status).toBe(200);
    expect((await running).status).toBe('stepped');
    expect((await clockOf(firm)).tick).toBe(2);
  });

  it('counts the days in the time zone of the company', async () => {
    const firm = await fromScenario();
    for (let i = 0; i < 16; i++) await app.simulation.step(tenantOf(firm));
    // 07:00Z + 16 h = 23:00Z = 00:00 in Berlin on the next day.
    expect(await clockOf(firm)).toMatchObject({
      tick: 16,
      day: 1,
      simTime: '2027-01-04T23:00:00.000Z',
    });
  });
});

describe('repeatability', () => {
  // Builds three companies, with eight agents each since Task_24 (about 1.7 s
  // each). Longer limit approved by the user on 18.12.2026; assertions unchanged.
  it(
    'the same seed gives the same outside world; another seed another one',
    { timeout: 20_000 },
    async () => {
      const a = await fromScenario();
      const b = await fromScenario();
      const c = await fromScenario({ seed: '4712' });
      for (let i = 0; i < 3; i++) {
        for (const firm of [a, b, c]) await app.simulation.step(tenantOf(firm));
      }
      expect(draws.get(tenantOf(a))).toHaveLength(3);
      expect(draws.get(tenantOf(b))).toEqual(draws.get(tenantOf(a)));
      expect(draws.get(tenantOf(c))).not.toEqual(draws.get(tenantOf(a)));
      expect((await clockOf(c)).seed).toBe('4712');
    },
  );

  it('a subsystem that draws more numbers leaves the others unchanged', async () => {
    const a = await fromScenario();
    const b = await fromScenario();
    greedy.add(tenantOf(b));
    for (let i = 0; i < 3; i++) {
      for (const firm of [a, b]) await app.simulation.step(tenantOf(firm));
    }
    expect(draws.get(tenantOf(b))).toEqual(draws.get(tenantOf(a)));
    const ticked = (await eventsOf(tenantOf(b))).filter(
      (e) => e.name === 'simulation_clock.ticked',
    );
    expect(ticked[0]!.payload).toMatchObject({ results: { bank: { draws: 1_000 } } });
  });

  it('the tempo changes the speed, never the outcome', async () => {
    const a = await fromScenario();
    const b = await fromScenario();
    await post(a.cookie, '/api/simulation/tempo', { tempo: 'fast' });
    await post(b.cookie, '/api/simulation/tempo', { tempo: 'slow' });
    for (let i = 0; i < 3; i++) {
      for (const firm of [a, b]) await app.simulation.step(tenantOf(firm));
    }
    expect(draws.get(tenantOf(b))).toEqual(draws.get(tenantOf(a)));
    const results = async (firm: Firm) =>
      (await eventsOf(tenantOf(firm)))
        .filter((e) => e.name === 'simulation_clock.ticked')
        .map((e) => e.payload);
    expect(await results(b)).toEqual(await results(a));
  });

  it('refuses a seed that is no whole number in range', async () => {
    const reply = await post<{ fields: object }>(
      null,
      '/api/tenants',
      tenantInput({ scenario: 'schraubenhersteller', seed: '-3' }),
    );
    expect(reply.status).toBe(422);
    expect(reply.body.fields).toEqual({ seed: 'invalid_format' });
  });
});

describe('deadlines and budgets on the simulation clock', () => {
  it('a task deadline runs out after 24 simulated hours, not on real time', async () => {
    const firm = await fromScenario();
    const chart = await get<{ units: { id: string; name: string }[] }>(
      firm.cookie,
      '/api/org-chart',
    );
    const verwaltung = chart.body.units.find((unit) => unit.name === 'Verwaltung')!;
    const person = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      orgUnitId: verwaltung.id,
      displayName: 'Anna Acker',
      roleTitle: 'Einkauf',
      supervisorId: firm.session.actor.id,
      password: TEST_PASSWORD,
      roleTemplate: 'accounting',
    });
    expect(person.status, JSON.stringify(person.body)).toBe(201);
    const goal = (await post<GoalView>(firm.cookie, '/api/goals', { title: 'Liefern' })).body;
    const task = await post<TaskDetailView>(firm.cookie, '/api/tasks', {
      title: 'Draht bestellen',
      goalId: goal.id,
      orgUnitId: verwaltung.id,
      assigneeId: person.body.actor.id,
    });
    expect(task.status, JSON.stringify(task.body)).toBe(201);
    expect(task.body.acceptDeadline).toBe('2027-01-05T07:00:00.000Z');
    for (let i = 0; i < 23; i++) await app.simulation.step(tenantOf(firm));
    // Real time far beyond the deadline: the background run leaves the company alone.
    clock.set('2027-02-01T00:00:00.000Z');
    await sweepTaskDeadlines(database.db, catalog, clock);
    clock.set('2026-12-16T08:00:00.000Z');
    const before = await get<TaskDetailView>(firm.cookie, `/api/tasks/${task.body.id}`);
    expect(before.body.history.map((entry) => entry.name)).not.toContain('task.expired');
    await app.simulation.step(tenantOf(firm));
    const after = await get<TaskDetailView>(firm.cookie, `/api/tasks/${task.body.id}`);
    expect(after.body.history.map((entry) => entry.name)).toContain('task.expired');
  });

  it('a standing approval runs out on the simulation clock, not on real time', async () => {
    const firm = await fromScenario();
    const chart = await get<{ units: { id: string; name: string }[] }>(
      firm.cookie,
      '/api/org-chart',
    );
    const verwaltung = chart.body.units.find((unit) => unit.name === 'Verwaltung')!;
    const bea = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Bea Buchhaltung',
      roleTitle: 'Einkauf',
      supervisorId: firm.session.actor.id,
      orgUnitId: verwaltung.id,
      password: TEST_PASSWORD,
      roleTemplate: 'accounting',
    });
    expect(bea.status, JSON.stringify(bea.body)).toBe(201);
    const granted = await post(firm.cookie, '/api/standing-approvals', {
      granteeId: bea.body.actor.id,
      purpose: 'Büromaterial',
      counterparty: 'Papier AG',
      currency: 'EUR',
      maxPerUseMinor: 20_000,
      maxPerPeriodMinor: 50_000,
      period: 'month',
      validUntil: '2027-01-05',
    });
    expect(granted.status, JSON.stringify(granted.body)).toBe(201);
    const state = async () =>
      (await get<{ granted: { state: string }[] }>(firm.cookie, '/api/standing-approvals')).body
        .granted[0]!.state;
    // Until the end of 5 January in Berlin: 07:00Z on the 4th plus 40 hours.
    for (let i = 0; i < 39; i++) await app.simulation.step(tenantOf(firm));
    expect(await state()).toBe('active');
    for (let i = 0; i < 2; i++) await app.simulation.step(tenantOf(firm));
    // Real time is still 16 December 2026; the company's clock is past the end.
    expect(await state()).toBe('expired');
  });

  it('the budget month is the month of the simulation clock', async () => {
    const firm = await fromScenario();
    const costs = await get<CostOverviewView>(firm.cookie, '/api/costs');
    expect(costs.status).toBe(200);
    expect(costs.body.period).toBe('2027-01');
    expect(costs.body.company).toMatchObject({ limitMicros: 20_000_000 });
  });

  it('halts by itself when the upper limit of costs is used up', async () => {
    const firm = await fromScenario();
    const routed = await post(firm.cookie, '/api/model-settings', {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'strictly_confidential',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    });
    expect(routed.status, JSON.stringify(routed.body)).toBe(200);
    const price = await post(firm.cookie, '/api/model-prices', {
      connector: 'test',
      model: 'test',
      input: '1',
      output: '1',
      checkedOn: '2026-12-16',
    });
    expect(price.status, JSON.stringify(price.body)).toBe(201);
    expect(
      (await post(firm.cookie, '/api/operating-budgets', { amountMinor: 1, currency: 'USD' }))
        .status,
    ).toBe(200);
    testModel.script({ text: 'teuer', usage: [10_000, 0] });
    const spent = await app.models.call(tenantOf(firm), {
      purpose: 'work',
      caller: { kind: 'human', id: firm.session.actor.id },
      reason: { code: 'test.call' },
      instructions: { type: 'text', text: 'Answer briefly.', dataClass: 'internal' },
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'Hallo', dataClass: 'internal' }] },
      ],
      maxOutputTokens: 100,
    });
    expect(spent.status).toBe('completed');
    expect(await app.simulation.step(tenantOf(firm))).toEqual({
      status: 'halted',
      reason: 'budget_exhausted',
    });
    expect(await clockOf(firm)).toMatchObject({
      state: 'halted',
      haltReason: 'budget_exhausted',
      tick: 0,
    });
    const start = await post<{ reason: string }>(firm.cookie, '/api/simulation/start');
    expect(start.status).toBe(403);
    expect(start.body.reason).toBe('budget_exhausted');
  });

  it('does not start without an upper limit of costs for the company', async () => {
    const firm = await signUp(app);
    const tenantId = firm.session.tenant.id;
    const created = await catalog.run(
      database.db,
      tenantId,
      { actor: { kind: 'system' } },
      'simulation_run.create',
      {
        scenarioCode: 'probe',
        scenarioHash: 'a'.repeat(64),
        seed: '1',
        baseLabel: 'probe',
        runNumber: 1,
        startTime: START,
      },
    );
    expect(created.status, JSON.stringify(created)).toBe('done');
    const start = await post<{ reason: string }>(firm.cookie, '/api/simulation/start');
    expect(start.status).toBe(403);
    expect(start.body.reason).toBe('no_company_budget');
  });
});

describe('emergency stop', () => {
  it('halts the clock; it does not go on while the stop is active', async () => {
    const firm = await fromScenario();
    await post(firm.cookie, '/api/simulation/start');
    const stop = await post<{ stopId: string }>(firm.cookie, '/api/agent-stops', {
      targetType: 'tenant',
    });
    expect(stop.status, JSON.stringify(stop.body)).toBe(201);
    expect(await app.simulation.step(tenantOf(firm))).toEqual({
      status: 'halted',
      reason: 'emergency_stop',
    });
    const view = await clockOf(firm);
    expect(view).toMatchObject({
      state: 'halted',
      haltReason: 'emergency_stop',
      emergencyStop: { since: START, byName: 'Petra Lang' },
    });
    const start = await post<{ reason: string }>(firm.cookie, '/api/simulation/start');
    expect(start.body.reason).toBe('emergency_stop');
    const step = await post<{ reason: string }>(firm.cookie, '/api/simulation/step');
    expect(step.body.reason).toBe('emergency_stop');
    // Lifted: the clock may run again.
    expect((await post(firm.cookie, `/api/agent-stops/${stop.body.stopId}/resume`)).status).toBe(
      200,
    );
    expect((await post<SimulationView>(firm.cookie, '/api/simulation/start')).body).toMatchObject({
      state: 'running',
      haltReason: null,
    });
  });
});

describe('who steers the clock', () => {
  it('agents never steer the time of their world', async () => {
    const firm = await fromScenario();
    const agent = (await get<ActorView[]>(firm.cookie, '/api/actors')).body.find(
      (actor) => actor.kind === 'agent',
    )!;
    for (const name of [
      'simulation_clock.start',
      'simulation_clock.step',
      'simulation_run.reset',
    ]) {
      const outcome = await catalog.run(
        database.db,
        tenantOf(firm),
        { actor: { kind: 'agent', id: agent.id } },
        name,
        name === 'simulation_run.reset' ? { nextTenantId: tenantOf(firm), seed: '1' } : {},
      );
      expect(outcome.status, name).toBe('denied');
    }
  });

  it('a person without the right cannot start the clock', async () => {
    const firm = await fromScenario();
    const person = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Ben Berg',
      roleTitle: 'Einkauf',
      supervisorId: firm.session.actor.id,
      password: TEST_PASSWORD,
    });
    const outcome = await catalog.run(
      database.db,
      tenantOf(firm),
      { actor: { kind: 'human', id: person.body.actor.id } },
      'simulation_clock.start',
      {},
    );
    expect(outcome.status).toBe('denied');
  });

  it('the system moves the clock only from the tick it saw', async () => {
    const firm = await fromScenario();
    const outcome = await catalog.run(
      database.db,
      tenantOf(firm),
      { actor: { kind: 'system' } },
      'simulation_clock.advance',
      {
        fromTick: 5,
      },
    );
    expect(outcome).toEqual({ status: 'denied', reason: 'tick_moved' });
  });
});

describe('agents of a simulated company', () => {
  it('work only inside a step, on the simulation clock', async () => {
    const firm = await fromScenario();
    const agent = (await get<ActorView[]>(firm.cookie, '/api/actors')).body.find(
      (actor) => actor.kind === 'agent',
    )!;
    // Which model works is the company's choice (here: the free test model).
    const settings = await post(firm.cookie, '/api/model-settings', {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'confidential',
    });
    expect(settings.status, JSON.stringify(settings.body)).toBeLessThan(300);
    const sent = await post(firm.cookie, '/api/messages', {
      recipientId: agent.id,
      body: 'Kurzer Gruß.',
    });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    // The background tick of the agents leaves simulated companies alone.
    await app.agents.tick(tenantOf(firm));
    expect(await names(firm)).not.toContain('agent_run.started');
    const result = await app.simulation.step(tenantOf(firm));
    expect(result).toMatchObject({ status: 'stepped', tick: 1 });
    const started = (await eventsOf(tenantOf(firm))).find((e) => e.name === 'agent_run.started')!;
    expect(started).toBeDefined();
    expect(started.simulated_at?.toISOString()).toBe('2027-01-04T08:00:00.000Z');
    expect(result.status === 'stepped' && result.agentRuns).toBeGreaterThan(0);
    // The control room shows the real model costs of the run, like the cost page.
    const costs = (await get<CostOverviewView>(firm.cookie, '/api/costs')).body.totals;
    const view = (await get<SimulationView>(firm.cookie, '/api/simulation')).body;
    expect(view.simulated && view.costs).toEqual({
      measuredMicros: costs.measuredMicros,
      estimatedMicros: costs.estimatedMicros,
      todayMicros: costs.measuredMicros + costs.estimatedMicros,
      calls: costs.calls,
    });
    expect(costs.calls).toBeGreaterThan(0);
  });
});

describe('reset', () => {
  // Builds four companies from the scenario (about 1.5 s each, mostly hiring the
  // agents); with the sixth agent of Task_22 this passed the default 5 s.
  // Longer limit approved by the user on 18.12.2026; the assertions are unchanged.
  it(
    'starts the next run as a new company; the old run stays readable and paused',
    { timeout: 20_000 },
    async () => {
      const firm = await fromScenario();
      const other = await fromScenario();
      await app.simulation.step(tenantOf(other));
      await app.simulation.step(tenantOf(firm));
      await post(firm.cookie, '/api/simulation/start');
      const missing = await post<{ fields: object }>(firm.cookie, '/api/simulation/reset', {});
      expect(missing.status).toBe(422);
      const reply = await post<SessionView>(firm.cookie, '/api/simulation/reset', {
        password: TEST_PASSWORD,
      });
      expect(reply.status, JSON.stringify(reply.body)).toBe(201);
      const next: Firm = {
        cookie: sessionCookieOf(reply.setCookie),
        session: reply.body,
        label: `${firm.label}-2`,
      };
      expect(tenantOf(next)).not.toBe(tenantOf(firm));
      expect(next.session.tenant.mailDomain).toBe(`${firm.label}-2.sim`);
      expect(next.session.actor.displayName).toBe(firm.session.actor.displayName);
      expect(await clockOf(next)).toMatchObject({
        tick: 0,
        state: 'paused',
        seed: '4711',
        runNumber: 2,
        previousTenantId: tenantOf(firm),
      });
      // The old run: paused at its tick, with the reset recorded.
      expect(await clockOf(firm)).toMatchObject({ tick: 1, state: 'paused' });
      expect(await names(firm)).toContain('simulation_run.reset');
      // Another company is untouched.
      expect(await clockOf(other)).toMatchObject({ tick: 1, runNumber: 1 });
      // A reset of the new run with another seed counts on.
      const third = await post<SessionView>(next.cookie, '/api/simulation/reset', {
        password: TEST_PASSWORD,
        seed: '99',
      });
      expect(third.status, JSON.stringify(third.body)).toBe(201);
      expect(third.body.tenant.mailDomain).toBe(`${firm.label}-3.sim`);
    },
  );
});

describe('tenant separation', () => {
  it('a company sees only its own simulation run', async () => {
    const a = await fromScenario();
    const b = await fromScenario();
    const rows = await withTenant(database.db, tenantOf(b), (scope) =>
      scope.tx.select().from(simulationRuns),
    );
    expect(rows.map((row) => row.tenantId)).toEqual([tenantOf(b)]);
    const foreign = await withTenant(database.db, tenantOf(b), (scope) =>
      scope.tx
        .select()
        .from(simulationRuns)
        .where(eq(simulationRuns.tenantId, tenantOf(a))),
    );
    expect(foreign).toEqual([]);
  });
});
