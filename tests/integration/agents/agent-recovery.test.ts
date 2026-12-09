import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type AgentDetailView,
  type ApprovalListView,
  type OrgUnitView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { SimulatedCrash } from '../../../apps/server/src/agents/agent-runtime.ts';
import type { ModelConnectors } from '../../../apps/server/src/models/connector.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp } from '../../support/app.ts';
import { createAgent, decide, firmWithTestModel, http, taskFor } from '../../support/agents.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Task_12: locks, crash recovery, restart and emergency stop (oracles O-03,
// O-08 to O-10, O-15, O-16). A "restart" is a second app instance against the
// same database; a "crash" is a fault hook that lets the first instance die
// right after it stored a step.

const clock = manualClock('2026-12-09T10:00:00.000Z');
let model: TestModel;
let connectors: ModelConnectors;
let app: App;
let current: App;
const api = http(() => current);
const opened: App[] = [];

async function instance(options: Parameters<typeof createTestApp>[0] = {}): Promise<App> {
  const created = await createTestApp({ clock, modelConnectors: connectors, ...options });
  opened.push(created);
  return created;
}

beforeAll(async () => {
  model = createTestModel();
  connectors = {
    claude: createTestModel({
      kind: 'claude',
      status: { available: false, reason: 'missing_key' },
    }),
    local: createTestModel({ kind: 'local', status: { available: false, reason: 'missing_url' } }),
    test: model,
  };
  app = await instance({ agentRuntime: { leaseOwner: 'main' } });
  current = app;
});
afterAll(async () => {
  for (const each of opened) await each.close();
});

const tool = (name: string, input: Record<string, unknown> = {}) => ({
  toolCalls: [{ name, input }],
});
const minutes = (n: number) => clock.advance(n * 60_000);

async function runsOf(cookie: string, agentId: string) {
  return (await api.get<AgentDetailView>(cookie, `/api/agents/${agentId}`)).body.runs;
}
async function countEvents(tenantId: string, name: string) {
  return (await eventsOf(tenantId)).filter((event) => event.name === name).length;
}

describe('exclusive runs', () => {
  it('two simultaneous starts for one agent: exactly one works (O-03)', async () => {
    current = app;
    const firm = await firmWithTestModel(app, api);
    const agent = await createAgent(api, firm);
    await taskFor(api, firm, agent.id);
    const { buildActionCatalog } = await import('../../../apps/server/src/actions/registry.ts');
    const { rightsAuthorizer } = await import('../../../apps/server/src/permissions/authorizer.ts');
    const { connectDatabase } = await import('../../../apps/server/src/db/database.ts');
    const { testAppUrl } = await import('../../support/database.ts');
    const database = connectDatabase(testAppUrl());
    try {
      const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });
      const start = () =>
        catalog.run(
          database.db,
          firm.session.tenant.id,
          { actor: { kind: 'system' } },
          'agent_run.start',
          {
            runId: crypto.randomUUID(),
            agentId: agent.id,
            leaseOwner: 'probe',
          },
        );
      const results = await Promise.allSettled([start(), start()]);
      const done = results.filter(
        (result) => result.status === 'fulfilled' && result.value.status === 'done',
      );
      expect(done).toHaveLength(1);
    } finally {
      await database.close();
    }
    // The database itself refuses a second running run on the same task.
    await expect(
      withOwnerConnection((client) =>
        client.query(
          `insert into agent_runs (tenant_id, id, agent_id, task_id, state, triggers, max_steps, started_at)
           select tenant_id, gen_random_uuid(), agent_id, task_id, 'running', '[]', 12, started_at
           from agent_runs where agent_id = $1 and state = 'running'`,
          [agent.id],
        ),
      ),
    ).rejects.toThrow(/agent_runs_one_per/);
    await withOwnerConnection((client) =>
      client.query(
        `update agent_runs set state = 'ended', end_reason = 'error' where agent_id = $1`,
        [agent.id],
      ),
    );
  });
});

describe('crash and restart', () => {
  it('after a crash behind a stored answer, the next instance runs the tool exactly once (O-08)', async () => {
    current = app;
    const firm = await firmWithTestModel(app, api);
    const agent = await createAgent(api, firm);
    const taskId = await taskFor(api, firm, agent.id);
    const dying = await instance({
      agentRuntime: { leaseOwner: 'dying', crashAfter: 'model_step' },
    });
    model.script(tool('task.accept', { taskId }));
    await expect(dying.agents.tick(firm.session.tenant.id)).rejects.toThrow(SimulatedCrash);
    expect(await countEvents(firm.session.tenant.id, 'task.accepted')).toBe(0);

    // The lock still holds: another instance leaves the run alone.
    const restarted = await instance({ agentRuntime: { leaseOwner: 'restarted' } });
    await restarted.agents.tick(firm.session.tenant.id);
    expect(await countEvents(firm.session.tenant.id, 'agent_run.taken_over')).toBe(0);

    // The orphaned lock runs out; the run goes on from its stored steps.
    minutes(11);
    model.script({ text: 'Angenommen.' });
    await restarted.agents.tick(firm.session.tenant.id);
    expect(await countEvents(firm.session.tenant.id, 'agent_run.taken_over')).toBe(1);
    expect(await countEvents(firm.session.tenant.id, 'task.accepted')).toBe(1);
    const runs = await runsOf(firm.cookie, agent.id);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ endReason: 'completed', steps: 2 });
  });

  it('after a crash behind the first tool, that tool is not repeated (O-09)', async () => {
    current = app;
    const firm = await firmWithTestModel(app, api);
    const agent = await createAgent(api, firm);
    const taskId = await taskFor(api, firm, agent.id);
    const dying = await instance({
      agentRuntime: { leaseOwner: 'dying-2', crashAfter: 'tool_step' },
    });
    model.script({
      toolCalls: [
        { name: 'task.accept', input: { taskId } },
        { name: 'task.start', input: { taskId } },
      ],
    });
    await expect(dying.agents.tick(firm.session.tenant.id)).rejects.toThrow(SimulatedCrash);
    expect(await countEvents(firm.session.tenant.id, 'task.accepted')).toBe(1);
    expect(await countEvents(firm.session.tenant.id, 'task.started')).toBe(0);

    minutes(11);
    model.script({ text: 'Begonnen.' });
    await app.agents.tick(firm.session.tenant.id);
    expect(await countEvents(firm.session.tenant.id, 'task.accepted')).toBe(1);
    expect(await countEvents(firm.session.tenant.id, 'task.started')).toBe(1);
    expect((await runsOf(firm.cookie, agent.id))[0]!.endReason).toBe('completed');
  });

  it('after a restart a waiting approval is still there and decidable; a stopped agent stays stopped (O-15)', async () => {
    current = app;
    const firm = await firmWithTestModel(app, api);
    const buyer = await createAgent(api, firm, {
      name: 'Einkauf',
      permissions: ['message.read', 'test_purchase.place'],
    });
    await api.post(firm.cookie, `/api/agents/${buyer.id}/profile`, {
      mission: 'Kauft.',
      tools: ['message.read', 'test_purchase.place'],
    });
    const idle = await createAgent(api, firm, { name: 'Ruhend' });
    const stop = await api.post<{ stopId: string }>(firm.cookie, '/api/agent-stops', {
      targetType: 'agent',
      targetId: idle.id,
    });
    expect(stop.status).toBe(201);
    await api.post(firm.cookie, '/api/messages', { recipientId: buyer.id, body: 'Bitte kaufen.' });
    await api.post(firm.cookie, '/api/messages', { recipientId: idle.id, body: 'Bitte melden.' });
    model.script(
      tool('test_purchase.place', {
        amountMinor: 1200,
        currency: 'EUR',
        counterparty: 'Stahl AG',
        purpose: 'Bleche',
      }),
    );
    await app.agents.tick(firm.session.tenant.id);

    const restarted = await instance({ agentRuntime: { leaseOwner: 'after-restart' } });
    current = restarted;
    await restarted.agents.tick(firm.session.tenant.id);
    expect(await runsOf(firm.cookie, idle.id)).toHaveLength(0);
    const list = await api.get<ApprovalListView>(firm.cookie, '/api/approvals');
    const request = list.body.toDecide.find((item) => item.requester.id === buyer.id)!;
    expect(request).toBeDefined();
    await decide(api, firm, request.id, 'approve');
    model.script({ text: 'Danke.' });
    await restarted.agents.tick(firm.session.tenant.id);
    expect((await runsOf(firm.cookie, buyer.id))[0]!.endReason).toBe('completed');
    expect(await runsOf(firm.cookie, idle.id)).toHaveLength(0);
    current = app;
  });
});

describe('emergency stop', () => {
  it('a stopped agent or org unit wakes none of its agents; a human resumes (O-10)', async () => {
    current = app;
    const firm = await firmWithTestModel(app, api);
    const unit = await api.post<OrgUnitView>(firm.cookie, '/api/org-units', { name: 'Einkauf' });
    expect(unit.status).toBe(201);
    const agent = await createAgent(api, firm, { orgUnitId: unit.body.id });
    const stop = await api.post<{ stopId: string }>(firm.cookie, '/api/agent-stops', {
      targetType: 'org_unit',
      targetId: unit.body.id,
    });
    expect(stop.status).toBe(201);
    await api.post(firm.cookie, '/api/messages', { recipientId: agent.id, body: 'Hallo.' });
    await app.agents.tick(firm.session.tenant.id);
    expect(await runsOf(firm.cookie, agent.id)).toHaveLength(0);
    const chart = await api.get<{ agents: { states: Record<string, { status: string }> } }>(
      firm.cookie,
      '/api/org-chart',
    );
    expect(chart.body.agents.states[agent.id]!.status).toBe('stopped');

    const resumed = await api.post(firm.cookie, `/api/agent-stops/${stop.body.stopId}/resume`);
    expect(resumed.status).toBe(200);
    model.script({ text: 'Weiter geht es.' });
    await app.agents.tick(firm.session.tenant.id);
    const runs = await runsOf(firm.cookie, agent.id);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.endReason).toBe('completed');
    const names = (await eventsOf(firm.session.tenant.id)).map((event) => event.name);
    expect(names).toContain('agent.stopped');
    expect(names).toContain('agent.resumed');
  });

  it('the company stop aborts a hanging model call at once; nothing starts until a human resumes (O-16)', async () => {
    current = app;
    const firm = await firmWithTestModel(app, api);
    const agent = await createAgent(api, firm);
    await api.post(firm.cookie, '/api/messages', { recipientId: agent.id, body: 'Hallo.' });
    model.script({ hang: true });
    const calls = model.calls.length;
    const ticking = app.agents.tick(firm.session.tenant.id);
    for (let i = 0; i < 200 && model.calls.length === calls; i++) {
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(model.calls.length).toBe(calls + 1);
    const stop = await api.post<{ stopId: string }>(firm.cookie, '/api/agent-stops', {
      targetType: 'tenant',
    });
    expect(stop.status).toBe(201);
    await ticking;
    expect((await runsOf(firm.cookie, agent.id))[0]!.endReason).toBe('stopped');

    await api.post(firm.cookie, '/api/messages', { recipientId: agent.id, body: 'Noch da?' });
    await app.agents.tick(firm.session.tenant.id);
    expect(await runsOf(firm.cookie, agent.id)).toHaveLength(1);

    // Only a human resumes; the agent cannot even hold the permission.
    const grant = await api.post(firm.cookie, `/api/actors/${agent.id}/permissions`, {
      permission: 'agent.resume',
      scopeType: 'tenant',
    });
    expect(grant.status).toBeGreaterThanOrEqual(400);
    await api.post(firm.cookie, `/api/agent-stops/${stop.body.stopId}/resume`);
    model.script({ text: 'Wieder da.' });
    await app.agents.tick(firm.session.tenant.id);
    expect(await runsOf(firm.cookie, agent.id)).toHaveLength(2);
  });
});

describe('tenant isolation', () => {
  it('another company neither sees nor stops, configures or messages an agent', async () => {
    const owner = await firmWithTestModel(app, api);
    const agent = await createAgent(api, owner);
    const other = await firmWithTestModel(app, api);

    expect((await api.get(other.cookie, `/api/agents/${agent.id}`)).status).toBe(404);
    const chart = await api.get<{ agents: { states: Record<string, unknown> } }>(
      other.cookie,
      '/api/org-chart',
    );
    expect(chart.body.agents.states[agent.id]).toBeUndefined();

    const stop = await api.post(other.cookie, '/api/agent-stops', {
      targetType: 'agent',
      targetId: agent.id,
    });
    expect(stop.status).toBeGreaterThanOrEqual(400);
    const profile = await api.post(other.cookie, `/api/agents/${agent.id}/profile`, {
      mission: 'Fremd.',
      tools: ['task.view'],
    });
    expect(profile.status).toBeGreaterThanOrEqual(400);
    const message = await api.post(other.cookie, '/api/messages', {
      recipientId: agent.id,
      body: 'Hallo von außen.',
    });
    expect(message.status).toBeGreaterThanOrEqual(400);

    // Nothing reached the owner's agent.
    const detail = await api.get<AgentDetailView>(owner.cookie, `/api/agents/${agent.id}`);
    expect(detail.body.mission).toBe('');
    expect(detail.body.state.status).toBe('resting');
    await app.agents.tick(owner.session.tenant.id);
    expect(
      (await api.get<AgentDetailView>(owner.cookie, `/api/agents/${agent.id}`)).body.runs,
    ).toEqual([]);
  });
});
