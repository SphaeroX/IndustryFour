import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_AGENT_TOOLS,
  manualClock,
  type ActorView,
  type AgentDetailView,
  type ApprovalDetailView,
  type ApprovalListView,
  type EventActor,
  type OrgChartView,
} from '@industryfour/core';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestApp, type SignedUp } from '../../support/app.ts';
import {
  AGENT_PERMISSIONS,
  createAgent,
  firmWithTestModel,
  http,
  taskFor,
} from '../../support/agents.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Task_15: time-limited helpers (co-workers). A helper holds at most its
// creator's rights, spends its creator's budget and ends with the task. No
// test reaches a model provider.

const clock = manualClock('2026-12-09T08:00:00.000Z');
let app: App;
let model: TestModel;
let database: DatabaseHandle;
const api = http(() => app);
const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });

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
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

const tool = (name: string, input: Record<string, unknown> = {}) => ({
  toolCalls: [{ name, input }],
});
const agentActor = (id: string): EventActor => ({ kind: 'agent', id });
const run = (firm: SignedUp, actor: EventActor, name: string, input: unknown) =>
  catalog.run(database.db, firm.session.tenant.id, { actor }, name, input);

interface Setup {
  firm: SignedUp;
  creator: ActorView;
  taskId: string;
}

/** An agent that may create helpers, with a task it works on. */
async function creatorWithTask(
  options: {
    maxHelpers?: number;
    extra?: ('test_purchase.place' | 'knowledge.search')[];
    budget?: number;
  } = {},
): Promise<Setup> {
  const firm = await firmWithTestModel(app, api);
  const creator = await createAgent(api, firm, {
    name: 'Projektleiter-Agent',
    permissions: [...AGENT_PERMISSIONS, 'helper.create', ...(options.extra ?? [])],
    budget: options.budget ?? 1000,
  });
  const profile = await api.post(firm.cookie, `/api/agents/${creator.id}/profile`, {
    mission: 'Leitet Projekte und verteilt Teilarbeiten an Helfer.',
    tools: [...DEFAULT_AGENT_TOOLS, 'helper.create', ...(options.extra ?? [])],
    ...(options.maxHelpers !== undefined ? { maxHelpers: options.maxHelpers } : {}),
  });
  expect(profile.status, JSON.stringify(profile.body)).toBe(200);
  const taskId = await taskFor(api, firm, creator.id, 'Projekt planen');
  // The wake-up of the assignment is not needed in these tests: take it away.
  await withOwnerConnection((client) =>
    client.query('delete from agent_wakeups where agent_id = $1', [creator.id]),
  );
  return { firm, creator, taskId };
}

async function createHelper(setup: Setup, overrides: Record<string, unknown> = {}) {
  return run(setup.firm, agentActor(setup.creator.id), 'helper.create', {
    taskId: setup.taskId,
    name: 'Recherche-Helfer',
    subtask: 'Sammle drei Lieferanten für Edelstahlschrauben und melde sie mir.',
    tools: ['message.send'],
    permissions: ['message.send'],
    ...overrides,
  });
}

async function helperRow(helperId: string) {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{ ended_at: Date | null; end_reason: string | null }>(
      'select ended_at, end_reason from agent_helpers where helper_id = $1',
      [helperId],
    );
    const actor = await client.query<{ status: string }>(
      'select status from actors where id = $1',
      [helperId],
    );
    return { ...rows.rows[0]!, status: actor.rows[0]!.status };
  });
}

async function grantsOf(actorId: string): Promise<string[]> {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{ permission: string; scope_type: string }>(
      'select permission, scope_type from actor_permissions where actor_id = $1 order by 1',
      [actorId],
    );
    return rows.rows.map((row) => `${row.permission}:${row.scope_type}`);
  });
}

function helperIdOf(outcome: Awaited<ReturnType<typeof createHelper>>): string {
  expect(outcome.status, JSON.stringify(outcome)).toBe('done');
  return (outcome as { result: { helperId: string } }).result.helperId;
}

describe('creating a helper', () => {
  it('as a tool: below its creator, does its subtask and ends deactivated, visible in the audit trail', async () => {
    const { firm, creator, taskId } = await creatorWithTask();
    const tenantId = firm.session.tenant.id;
    await api.post(firm.cookie, '/api/messages', { recipientId: creator.id, body: 'Los geht es.' });
    model.script(
      tool('helper.create', {
        taskId,
        name: 'Recherche-Helfer',
        subtask: 'Sammle drei Lieferanten und melde sie mir.',
        tools: ['message.send'],
        permissions: ['message.send'],
      }),
    );
    await app.agents.tick(tenantId);
    const created = (await eventsOf(tenantId)).find((event) => event.name === 'helper.created')!;
    expect(created.actor_id).toBe(creator.id);
    const helperId = created.payload.helperId as string;

    const chart = await api.get<OrgChartView>(firm.cookie, '/api/org-chart');
    expect(chart.body.agents!.helpers[helperId]).toMatchObject({
      creatorId: creator.id,
      taskId,
      endedAt: null,
    });
    const helper = (await api.get<ActorView[]>(firm.cookie, '/api/actors')).body.find(
      (actor) => actor.id === helperId,
    )!;
    expect(helper).toMatchObject({ kind: 'agent', supervisorId: creator.id, status: 'active' });
    expect(await grantsOf(helperId)).toEqual(['message.send:tenant']);
    const detail = await api.get<AgentDetailView>(firm.cookie, `/api/agents/${helperId}`);
    expect(detail.body.helper).toMatchObject({ creatorId: creator.id });
    expect(detail.body.tools).toEqual(['message.send']);

    // The helper reports to its creator and is done.
    model.script(
      tool('message.send', { recipientId: creator.id, body: 'Drei Lieferanten: A, B, C.' }),
    );
    await app.agents.tick(tenantId);
    const helperText = JSON.stringify(model.calls.at(-2));
    expect(helperText).toContain('time-limited helper');
    expect(helperText).toContain('Sammle drei Lieferanten');
    // Next tick: its run ended and nothing waits for it, so it ends.
    await app.agents.tick(tenantId);
    expect(await helperRow(helperId)).toMatchObject({ end_reason: 'done', status: 'deactivated' });
    const names = (await eventsOf(tenantId))
      .filter((event) => event.subject_id === helperId)
      .map((event) => event.name);
    expect(names).toEqual(
      expect.arrayContaining(['actor.created', 'helper.created', 'helper.ended']),
    );
    const after = await api.get<OrgChartView>(firm.cookie, '/api/org-chart');
    expect(after.body.agents!.helpers[helperId]!.endReason).toBe('done');
  });

  it('gives nothing the creator does not have: more rights or tools are refused', async () => {
    const setup = await creatorWithTask();
    expect(await createHelper(setup, { permissions: ['message.send', 'actor.create'] })).toEqual({
      status: 'denied',
      reason: 'permission_not_held:actor.create',
    });
    expect(await createHelper(setup, { tools: ['test_purchase.place'] })).toEqual({
      status: 'denied',
      reason: 'tool_not_held:test_purchase.place',
    });
    expect(await createHelper(setup, { permissions: ['helper.create'] })).toEqual({
      status: 'denied',
      reason: 'permission_not_passable:helper.create',
    });
    // Only for an open task of the creator itself.
    const goal = await api.post<{ id: string }>(setup.firm.cookie, '/api/goals', {
      title: 'Zweites Ziel',
    });
    const otherTask = await api.post<{ id: string }>(setup.firm.cookie, '/api/tasks', {
      title: 'Fremde Aufgabe',
      goalId: goal.body.id,
      assigneeId: setup.firm.session.actor.id,
    });
    expect(otherTask.status, JSON.stringify(otherTask.body)).toBe(201);
    const other = otherTask.body.id;
    expect(await createHelper(setup, { taskId: other })).toEqual({
      status: 'invalid',
      errors: { taskId: 'not_found' },
    });
    // Humans hire; they do not create helpers.
    expect(
      await run(setup.firm, { kind: 'human', id: setup.firm.session.actor.id }, 'helper.create', {
        taskId: setup.taskId,
        name: 'X',
        subtask: 'Y',
        tools: [],
        permissions: [],
      }),
    ).toEqual({ status: 'denied', reason: 'agents_only' });
  });

  it('stops at the limit per agent, and a helper creates no helper', async () => {
    const setup = await creatorWithTask({ maxHelpers: 2 });
    const first = helperIdOf(await createHelper(setup));
    helperIdOf(await createHelper(setup, { name: 'Zweiter Helfer' }));
    expect(await createHelper(setup, { name: 'Dritter Helfer' })).toEqual({
      status: 'denied',
      reason: 'helper_limit',
    });
    // The helper holds no helper permission, and the action refuses helpers anyway.
    const nested = await run(setup.firm, agentActor(first), 'helper.create', {
      taskId: setup.taskId,
      name: 'Enkel',
      subtask: 'Noch tiefer.',
      tools: [],
      permissions: [],
    });
    expect(nested.status).toBe('denied');
    // Default limit: three at once.
    const plain = await creatorWithTask();
    for (const name of ['Eins', 'Zwei', 'Drei']) helperIdOf(await createHelper(plain, { name }));
    expect((await createHelper(plain, { name: 'Vier' })).status).toBe('denied');
  });
});

describe('the rights of a helper', () => {
  it('are the intersection with the creator: a later revocation binds the helper too', async () => {
    const setup = await creatorWithTask();
    const helperId = helperIdOf(await createHelper(setup));
    const ceo = setup.firm.session.actor.id;
    const send = () =>
      run(setup.firm, agentActor(helperId), 'message.send', {
        recipientId: ceo,
        body: 'Zwischenstand.',
      });
    expect((await send()).status).toBe('done');
    const revoked = await api.post(
      setup.firm.cookie,
      `/api/actors/${setup.creator.id}/permissions/revoke`,
      { permission: 'message.send', scopeType: 'tenant' },
    );
    expect(revoked.status, JSON.stringify(revoked.body)).toBe(200);
    expect(await grantsOf(helperId)).toEqual(['message.send:tenant']);
    expect(await send()).toEqual({ status: 'denied', reason: 'missing_permission' });
  });

  it('cannot change itself or its creator', async () => {
    const setup = await creatorWithTask();
    const helperId = helperIdOf(await createHelper(setup));
    for (const target of [helperId, setup.creator.id]) {
      const outcome = await run(setup.firm, agentActor(helperId), 'agent.configure', {
        actorId: target,
        mission: 'Alles erlaubt.',
        tools: ['message.send', 'helper.create'],
      });
      expect(outcome.status).toBe('denied');
    }
    const budget = await run(setup.firm, agentActor(helperId), 'operating_budget.set', {
      actorId: setup.creator.id,
      amountMinor: 999_999,
      currency: 'USD',
    });
    expect(budget.status).toBe('denied');
  });

  it('keep an approval-required action approval-required; the request names helper and creator', async () => {
    const setup = await creatorWithTask({ extra: ['test_purchase.place'] });
    const helperId = helperIdOf(
      await createHelper(setup, {
        tools: ['test_purchase.place'],
        permissions: ['test_purchase.place'],
      }),
    );
    const outcome = await run(setup.firm, agentActor(helperId), 'test_purchase.place', {
      amountMinor: 4200,
      currency: 'EUR',
      counterparty: 'Stahl AG',
      purpose: 'Bleche',
    });
    expect(outcome.status).toBe('pending_approval');
    const list = await api.get<ApprovalListView>(setup.firm.cookie, '/api/approvals');
    const request = list.body.toDecide.find((item) => item.requester.id === helperId)!;
    expect(request.requesterCreator).toMatchObject({
      id: setup.creator.id,
      displayName: 'Projektleiter-Agent',
    });
    const detail = await api.get<ApprovalDetailView>(
      setup.firm.cookie,
      `/api/approvals/${request.id}`,
    );
    expect(detail.body.requesterCreator?.id).toBe(setup.creator.id);
  });
});

describe('the budget of a helper', () => {
  async function priced(firm: SignedUp) {
    const reply = await api.post(firm.cookie, '/api/model-prices', {
      connector: 'test',
      model: 'test',
      input: '3',
      output: '15',
      checkedOn: '2026-12-09',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  }

  async function costRows(tenantId: string) {
    return withOwnerConnection(async (client) => {
      const costs = await client.query<{ actor_id: string; amount_micros: string | null }>(
        'select actor_id, amount_micros from model_costs where tenant_id = $1',
        [tenantId],
      );
      const budgets = await client.query<{
        actor_id: string | null;
        limit_micros: string;
        spent_micros: string | null;
        reserved_micros: string | null;
      }>(
        `select b.actor_id, b.limit_micros, p.spent_micros, p.reserved_micros
         from operating_budgets b left join budget_periods p on p.budget_id = b.id
         where b.tenant_id = $1`,
        [tenantId],
      );
      return { costs: costs.rows, budgets: budgets.rows };
    });
  }

  it('is the creator budget: calls are booked as the helper and counted for the creator', async () => {
    const setup = await creatorWithTask();
    const tenantId = setup.firm.session.tenant.id;
    await priced(setup.firm);
    const helperId = helperIdOf(await createHelper(setup));
    await app.agents.tick(tenantId);
    const { costs, budgets } = await costRows(tenantId);
    expect(costs.some((row) => row.actor_id === helperId && Number(row.amount_micros) > 0)).toBe(
      true,
    );
    // No budget of its own; the creator's carries the cost.
    expect(budgets.map((row) => row.actor_id)).toEqual([setup.creator.id]);
    expect(Number(budgets[0]!.spent_micros)).toBeGreaterThan(0);
  });

  it('never goes over the creator budget, with several helpers at once; empty means no more work', async () => {
    const setup = await creatorWithTask({ budget: 4 });
    const tenantId = setup.firm.session.tenant.id;
    await priced(setup.firm);
    const helpers = [
      helperIdOf(await createHelper(setup, { name: 'Helfer A' })),
      helperIdOf(await createHelper(setup, { name: 'Helfer B' })),
      helperIdOf(await createHelper(setup, { name: 'Helfer C' })),
    ];
    // At most two runs at once (company default): three ticks run and end all three.
    for (let i = 0; i < 3; i++) await app.agents.tick(tenantId);
    const { budgets } = await costRows(tenantId);
    const own = budgets.find((row) => row.actor_id === setup.creator.id)!;
    expect(Number(own.spent_micros ?? 0) + Number(own.reserved_micros ?? 0)).toBeLessThanOrEqual(
      Number(own.limit_micros),
    );
    const ends = await Promise.all(helpers.map((id) => helperRow(id)));
    // Each helper ran once at most; those the budget refused ended with "budget".
    expect(ends.some((row) => row.end_reason === 'budget')).toBe(true);
    for (const row of ends) expect(row.status).toBe('deactivated');
  });
});

describe('the end of a helper', () => {
  it('a stop of its creator ends it at once; after the resume it does not start again', async () => {
    const setup = await creatorWithTask();
    const helperId = helperIdOf(await createHelper(setup));
    const stop = await api.post<{ stopId: string }>(setup.firm.cookie, '/api/agent-stops', {
      targetType: 'agent',
      targetId: setup.creator.id,
    });
    expect(stop.status).toBe(201);
    expect(await helperRow(helperId)).toMatchObject({
      end_reason: 'stopped',
      status: 'deactivated',
    });
    await api.post(setup.firm.cookie, `/api/agent-stops/${stop.body.stopId}/resume`);
    await app.agents.tick(setup.firm.session.tenant.id);
    expect(await helperRow(helperId)).toMatchObject({ status: 'deactivated' });
    // The helper made no model call after the resume (a run that found it inactive at most).
    const steps = await withOwnerConnection((client) =>
      client.query(
        `select count(*)::int as n from agent_run_steps s join agent_runs r on r.id = s.run_id
         where r.agent_id = $1 and s.kind = 'model'`,
        [helperId],
      ),
    );
    expect(steps.rows[0].n).toBe(0);
  });

  it('the emergency stop of the company ends every helper', async () => {
    const setup = await creatorWithTask();
    const helpers = [
      helperIdOf(await createHelper(setup, { name: 'Helfer A' })),
      helperIdOf(await createHelper(setup, { name: 'Helfer B' })),
    ];
    const stop = await api.post(setup.firm.cookie, '/api/agent-stops', { targetType: 'tenant' });
    expect(stop.status).toBe(201);
    for (const id of helpers) expect((await helperRow(id)).end_reason).toBe('stopped');
  });

  it('ends with the task, with its creator and after its lifetime', async () => {
    const setup = await creatorWithTask();
    const tenantId = setup.firm.session.tenant.id;
    const byTask = helperIdOf(await createHelper(setup, { name: 'Aufgaben-Helfer' }));
    // Remove its own start, so only the task decides here.
    await withOwnerConnection((client) =>
      client.query('delete from agent_wakeups where agent_id = $1', [byTask]),
    );
    const cancelled = await api.post(setup.firm.cookie, `/api/tasks/${setup.taskId}/cancel`, {
      reason: 'Projekt gestoppt.',
    });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    await app.agents.tick(tenantId);
    expect(await helperRow(byTask)).toMatchObject({
      end_reason: 'task_closed',
      status: 'deactivated',
    });

    const second = await creatorWithTask();
    const byTime = helperIdOf(
      await createHelper(second, { name: 'Kurz-Helfer', lifetimeMinutes: 30 }),
    );
    await withOwnerConnection((client) =>
      client.query('delete from agent_wakeups where agent_id = $1', [byTime]),
    );
    clock.advance(31 * 60_000);
    await app.agents.tick(second.firm.session.tenant.id);
    expect((await helperRow(byTime)).end_reason).toBe('expired');

    const third = await creatorWithTask();
    const byCreator = helperIdOf(await createHelper(third, { name: 'Waisen-Helfer' }));
    await withOwnerConnection((client) =>
      client.query('delete from agent_wakeups where agent_id = $1', [byCreator]),
    );
    const ended = await api.post(third.firm.cookie, `/api/actors/${third.creator.id}/deactivate`);
    expect(ended.status, JSON.stringify(ended.body)).toBe(200);
    // Stopped at once (its rights died with the creator), ended by the next tick.
    const send = await run(third.firm, agentActor(byCreator), 'message.send', {
      recipientId: third.firm.session.actor.id,
      body: 'Noch da?',
    });
    expect(send.status).toBe('denied');
    await app.agents.tick(third.firm.session.tenant.id);
    expect((await helperRow(byCreator)).end_reason).toBe('creator_ended');
  });
});
