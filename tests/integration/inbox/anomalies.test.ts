import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock, type ActorView, type AnomalyListView } from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, sessionCookieOf, TEST_PASSWORD } from '../../support/app.ts';
import { createAgent, firmWithTestModel, http, taskFor } from '../../support/agents.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Task_14: anomalies are computed by the system from runs, costs and tasks,
// with the company clock and the thresholds of the company; no model takes part.
// The figures below are worked out by hand.

const clock = manualClock('2026-12-09T14:37:00.000Z');
let app: App;
let model: TestModel;
const api = http(() => app);
beforeAll(async () => {
  model = createTestModel();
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
});
afterAll(async () => {
  await app.close();
});

async function login(email: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email, password: TEST_PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return sessionCookieOf(response.headers['set-cookie']);
}

/** CEO ─ Lena Lead (human) ─ Agent; Anna beside Lena. */
async function company() {
  clock.set('2026-12-09T14:37:00.000Z');
  const firm = await firmWithTestModel(app, api);
  const person = async (displayName: string) => {
    const reply = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName,
      roleTitle: 'Leitung',
      supervisorId: firm.session.actor.id,
      password: TEST_PASSWORD,
      roleTemplate: 'employee',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return { actor: reply.body.actor, cookie: await login(reply.body.actor.email) };
  };
  const lena = await person('Lena Lead');
  const anna = await person('Anna Acker');
  const agent = await createAgent(api, firm, { supervisorId: lena.actor.id });
  return { firm, tenantId: firm.session.tenant.id, lena, anna, agent };
}

const anomaliesOf = async (cookie: string) =>
  (await api.get<AnomalyListView>(cookie, '/api/anomalies')).body.items;

describe('an agent that turns in circles', () => {
  it('repeating the same tool call reaches the threshold and is reported to the next human above', async () => {
    const { tenantId, firm, lena, anna, agent } = await company();
    await api.post(firm.cookie, '/api/messages', {
      recipientId: agent.id,
      body: 'Lies deine Post.',
    });
    const read = { toolCalls: [{ name: 'message.read', input: {} }] };
    model.script(read, read, read, read, { text: 'Fertig.' });
    await app.agents.tick(tenantId);

    const calls = model.calls.length;
    expect(await app.inbox.sweepAnomalies(tenantId)).toBe(1);
    // Computed by the system: no model call.
    expect(model.calls.length).toBe(calls);
    expect(await anomaliesOf(lena.cookie)).toEqual([
      expect.objectContaining({
        kind: 'tool_loop',
        agentId: agent.id,
        agentName: agent.displayName,
        figures: { tool: 'message.read', count: 4, threshold: 4 },
      }),
    ]);
    // Only the recipient sees it.
    expect(await anomaliesOf(anna.cookie)).toEqual([]);
    expect(await anomaliesOf(firm.cookie)).toEqual([]);
    // Reported once, also when the sweep runs again.
    expect(await app.inbox.sweepAnomalies(tenantId)).toBe(0);
    const reported = (await eventsOf(tenantId)).filter((e) => e.name === 'anomaly.reported');
    expect(reported).toHaveLength(1);
    expect(reported[0]!.payload).toMatchObject({ kind: 'tool_loop', recipientId: lena.actor.id });
  });

  it('stays quiet below the threshold, and the threshold is a setting', async () => {
    const { tenantId, firm, lena, agent } = await company();
    await api.post(firm.cookie, '/api/messages', { recipientId: agent.id, body: 'Lies.' });
    const read = { toolCalls: [{ name: 'message.read', input: {} }] };
    model.script(read, read, read, { text: 'Fertig.' });
    await app.agents.tick(tenantId);
    expect(await app.inbox.sweepAnomalies(tenantId)).toBe(0);

    const lower = await api.post(firm.cookie, '/api/decision-settings', { toolLoopThreshold: 3 });
    expect(lower.status, JSON.stringify(lower.body)).toBe(200);
    expect(await app.inbox.sweepAnomalies(tenantId)).toBe(1);
    expect((await anomaliesOf(lena.cookie))[0]).toMatchObject({
      figures: { tool: 'message.read', count: 3, threshold: 3 },
    });
  });
});

/** Bookings of an agent at given times (test data: the cost path itself is tested in Task_11). */
async function book(tenantId: string, actorId: string, entries: [string, number][]) {
  await withOwnerConnection(async (client) => {
    for (const [at, amountMicros] of entries) {
      await client.query(
        `insert into model_costs (tenant_id, call_id, actor_id, caller_kind, caller_id, connector,
           model, period, flag, amount_micros, currency, price_source, booked_at)
         values ($1, $2, $3, 'agent', $3, 'test', 'test', '2026-12', 'measured', $4, 'USD',
           'company', $5)`,
        [tenantId, randomUUID(), actorId, amountMicros, at],
      );
    }
  });
}

describe('a budget that runs out unusually fast', () => {
  it('reports an hour far above the average hour of the day before', async () => {
    const { tenantId, lena, agent } = await company();
    // Day before 13:00: 2.40 $ in all → 0.10 $ an hour. Hour 13:00–14:00: 0.60 $ > 3 × 0.10 $.
    await book(tenantId, agent.id, [
      ['2026-12-08T15:00:00Z', 1_200_000],
      ['2026-12-09T09:30:00Z', 1_200_000],
      ['2026-12-09T13:10:00Z', 300_000],
      ['2026-12-09T13:50:00Z', 300_000],
    ]);
    expect(await app.inbox.sweepAnomalies(tenantId)).toBe(1);
    expect(await anomaliesOf(lena.cookie)).toEqual([
      expect.objectContaining({
        kind: 'budget_burn',
        agentId: agent.id,
        figures: { lastHourMicros: 600_000, averageHourMicros: 100_000, factor: 3 },
      }),
    ]);
  });

  it('stays quiet with normal spending', async () => {
    const { tenantId, lena, agent } = await company();
    // Day before: 4.80 $ → 0.20 $ an hour; last hour 0.60 $ = 3 × 0.20 $, not more.
    await book(tenantId, agent.id, [
      ['2026-12-08T20:00:00Z', 4_800_000],
      ['2026-12-09T13:30:00Z', 600_000],
      // Before the day window and in the running hour: not counted.
      ['2026-12-08T12:00:00Z', 9_000_000],
      ['2026-12-09T14:10:00Z', 9_000_000],
    ]);
    expect(await app.inbox.sweepAnomalies(tenantId)).toBe(0);
    expect(await anomaliesOf(lena.cookie)).toEqual([]);
  });
});

describe('a task that wanders through many hands', () => {
  it('is reported to the human above its current assignee', async () => {
    const { tenantId, firm, lena } = await company();
    const worker = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Willi Werk',
      roleTitle: 'Werk',
      supervisorId: lena.actor.id,
      password: TEST_PASSWORD,
      roleTemplate: 'employee',
    });
    const taskId = await taskFor(api, firm, worker.body.actor.id, 'Lieferung prüfen');
    // Passed on four times without acceptance (test data for the count).
    await withOwnerConnection((client) =>
      client.query(
        `update tasks set asked_ids = array[$2::uuid, $2::uuid, $2::uuid, $2::uuid]
         where tenant_id = $1 and id = $3`,
        [tenantId, worker.body.actor.id, taskId],
      ),
    );
    expect(await app.inbox.sweepAnomalies(tenantId)).toBe(1);
    expect(await anomaliesOf(lena.cookie)).toEqual([
      expect.objectContaining({
        kind: 'handoffs',
        taskId,
        taskTitle: 'Lieferung prüfen',
        figures: { handoffs: 4, threshold: 4 },
      }),
    ]);
  });
});

describe('the list of anomalies', () => {
  it('needs a login', async () => {
    const reply = await app.inject({ method: 'GET', url: '/api/anomalies' });
    expect(reply.statusCode).toBe(401);
  });
});
