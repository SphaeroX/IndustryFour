import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorView,
  type ApprovalListView,
  type OrgUnitView,
  type RolesView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp } from '../../support/app.ts';
import { firmWithTestModel, http } from '../../support/agents.ts';
import { eventsOf } from '../../support/events.ts';

// Task_36: agents commission along paths (tools task.commission and
// message.commission; message.send to a position a path leads to). Without a
// path both stay refused; a chain of agents ends at the limit; a personnel
// decision an HR agent prepares ends in an approval for a human.

const clock = manualClock('2026-12-20T08:00:00.000Z');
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

const tool = (name: string, input: Record<string, unknown> = {}) => ({
  toolCalls: [{ name, input }],
});

async function company() {
  const firm = await firmWithTestModel(app, api);
  const werk = (await api.post<OrgUnitView>(firm.cookie, '/api/org-units', { name: 'Werk' })).body;
  const agent = async (displayName: string, roleTemplate: string, tools?: string[]) => {
    const reply = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      kind: 'agent',
      displayName,
      roleTitle: displayName,
      orgUnitId: werk.id,
      supervisorId: firm.session.actor.id,
      roleTemplate,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    const actor = reply.body.actor;
    const budget = await api.post(firm.cookie, '/api/operating-budgets', {
      actorId: actor.id,
      amountMinor: 1000,
      currency: 'USD',
    });
    expect(budget.status, JSON.stringify(budget.body)).toBe(200);
    if (tools) {
      const profile = await api.post(firm.cookie, `/api/agents/${actor.id}/profile`, {
        mission: `${displayName} der Firma.`,
        tools,
      });
      expect(profile.status, JSON.stringify(profile.body)).toBe(200);
    }
    return actor;
  };
  const roles = (await api.get<RolesView>(firm.cookie, '/api/roles')).body;
  const role = (code: string) => roles.roles.find((r) => r.code === code)!.id;
  const goalId = (await api.post<{ id: string }>(firm.cookie, '/api/goals', { title: 'Wachsen' }))
    .body.id;
  const link = async (fromCode: string, toCode: string) => {
    const reply = await api.post(firm.cookie, '/api/commission-paths', {
      fromRoleId: role(fromCode),
      toRoleId: role(toCode),
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  };
  const tick = () => app.agents.tick(firm.session.tenant.id);
  const outcomes = async () =>
    (await eventsOf(firm.session.tenant.id))
      .filter((event) => event.name === 'agent_run.tool_called')
      .map((event) => [event.payload.tool, event.payload.outcome]);
  return { firm, agent, role, goalId, link, tick, outcomes };
}

describe('agents commission along paths', () => {
  it('an agent gives a task and writes along a path; without a path both fail', async () => {
    const c = await company();
    const pl = await c.agent('Projektleiter-Agent', 'projectManager');
    const market = await c.agent('Marktforschung-Agent', 'marketing');
    const hr = await c.agent('HR-Agent', 'hr');
    await c.link('projectManager', 'marketing');
    // The project lead agent is woken by a message of the CEO.
    await api.post(c.firm.cookie, '/api/messages', { recipientId: pl.id, body: 'Marktgröße?' });
    model.script(
      tool('task.commission', {
        toRoleId: c.role('marketing'),
        title: 'Marktgröße Edelstahlschrauben DACH',
        goalId: c.goalId,
      }),
      tool('message.commission', { toRoleId: c.role('marketing'), body: 'Bis Freitag bitte.' }),
      tool('message.send', { recipientId: market.id, body: 'Danke!' }),
      tool('task.commission', { toRoleId: c.role('hr'), title: 'Stelle', goalId: c.goalId }),
      tool('message.commission', { toRoleId: c.role('hr'), body: 'Hallo HR' }),
      tool('message.send', { recipientId: hr.id, body: 'Hallo HR' }),
      { text: 'Erledigt.' },
    );
    await c.tick();
    expect(await c.outcomes()).toEqual([
      ['task.commission', 'done'],
      ['message.commission', 'done'],
      ['message.send', 'done'],
      ['task.commission', 'denied:no_commission_path'],
      ['message.commission', 'denied:no_commission_path'],
      ['message.send', 'denied:missing_permission'],
    ]);
    const events = await eventsOf(c.firm.session.tenant.id);
    const assigned = events.find((event) => event.name === 'task.assigned');
    expect(assigned?.payload.assigneeId).toBe(market.id);
    const sent = events
      .filter((event) => event.name === 'message.sent' && event.actor_id === pl.id)
      .map((event) => event.payload.recipientId);
    expect(sent).toEqual([market.id, market.id]);
  });

  it('a chain of agent commissions ends at the limit, not in a loop', async () => {
    const c = await company();
    const a = await c.agent('Marktforschung-Agent', 'marketing');
    const b = await c.agent('HR-Agent', 'hr');
    await c.link('marketing', 'hr');
    await c.link('hr', 'marketing');
    const human = await api.post(c.firm.cookie, '/api/commissions/tasks', {
      toRoleId: c.role('marketing'),
      title: 'Start',
      goalId: c.goalId,
    });
    expect(human.status, JSON.stringify(human.body)).toBe(201);
    const pass = (code: string) =>
      tool('task.commission', { toRoleId: c.role(code), title: 'Weiter', goalId: c.goalId });
    // Each run passes a task on, then stops; the fourth link is refused.
    for (let round = 0; round < 4; round++) {
      model.script(pass(round % 2 === 0 ? 'hr' : 'marketing'), { text: 'ok' });
      await c.tick();
    }
    const before = model.calls.length;
    await c.tick();
    expect(model.calls.length).toBe(before);
    const events = await eventsOf(c.firm.session.tenant.id);
    const created = events.filter((event) => event.name === 'task.created');
    expect(created.map((event) => event.payload.chainDepth ?? 0)).toEqual([0, 1, 2, 3]);
    expect(
      events.filter(
        (event) =>
          event.name === 'agent_run.tool_called' &&
          event.payload.outcome === 'denied:chain_too_deep',
      ),
    ).toHaveLength(1);
    expect([a.id, b.id]).toContain(created.at(-1)!.actor_id);
  });

  it('a commission to the HR agent that needs a personnel decision ends in an approval for a human', async () => {
    const c = await company();
    const hr = await c.agent('HR-Agent', 'hr', [
      'task.view',
      'task.accept',
      'task.start',
      'actor.create',
    ]);
    const given = await api.post<{ id: string; assigneeId: string }>(
      c.firm.cookie,
      '/api/commissions/tasks',
      { toRoleId: c.role('hr'), title: 'Konstrukteur einstellen', goalId: c.goalId },
    );
    expect(given.body.assigneeId).toBe(hr.id);
    const hired = async () =>
      (await eventsOf(c.firm.session.tenant.id)).filter((event) => event.name === 'actor.created')
        .length;
    const before = await hired();
    model.script(
      tool('task.accept', { taskId: given.body.id }),
      tool('actor.create', {
        kind: 'agent',
        displayName: 'Konstruktions-Agent',
        roleTitle: 'Konstruktion',
      }),
      { text: 'Einstellung vorbereitet.' },
    );
    await c.tick();
    expect(await c.outcomes()).toEqual([
      ['task.accept', 'done'],
      ['actor.create', 'pending_approval'],
    ]);
    const approvals = (await api.get<ApprovalListView>(c.firm.cookie, '/api/approvals')).body;
    expect(JSON.stringify(approvals)).toContain('personnel');
    // Nobody is hired before a human decided.
    expect(await hired()).toBe(before);
  });
});
