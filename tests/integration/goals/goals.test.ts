import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorView,
  type GoalDetailView,
  type GoalsView,
  type OrgUnitView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, sessionCookieOf, TEST_PASSWORD } from '../../support/app.ts';
import { firmWithTestModel, http } from '../../support/agents.ts';
import { eventsOf } from '../../support/events.ts';

// Task_37: goals as a tree with responsible positions, through the real
// interfaces. Sub-goals of any depth; no cycles; linking and unlinking an owner
// are events with an author; the place of the owner decides who may link;
// progress counts achieved sub-goals and completed tasks; an agent sees its
// own goals in the run; goals stay inside their company.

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

async function login(email: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email, password: TEST_PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return sessionCookieOf(response.headers['set-cookie']);
}

async function company() {
  const firm = await firmWithTestModel(app, api);
  const unit = async (name: string) =>
    (await api.post<OrgUnitView>(firm.cookie, '/api/org-units', { name })).body;
  const werk = await unit('Werk');
  const person = async (displayName: string, roleTemplate: string, orgUnitId = werk.id) => {
    const reply = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName,
      roleTitle: displayName,
      orgUnitId,
      roleTemplate,
      password: TEST_PASSWORD,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return { actor: reply.body.actor, cookie: await login(reply.body.actor.email) };
  };
  const goal = async (title: string, parentId?: string, cookie = firm.cookie) => {
    const reply = await api.post<{ id: string }>(cookie, '/api/goals', {
      title,
      ...(parentId ? { parentId } : {}),
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return reply.body.id;
  };
  const tree = async (cookie = firm.cookie) =>
    (await api.get<GoalsView>(cookie, '/api/goals')).body;
  return { firm, unit, werk, person, goal, tree };
}

describe('goals as a tree', () => {
  it('a goal with two sub-goals and a sub-sub-goal; moving below its own sub-goal is refused', async () => {
    const c = await company();
    const umsatz = await c.goal('Umsatz 2027');
    const nord = await c.goal('Neukunden Nord', umsatz);
    const sued = await c.goal('Neukunden Süd', umsatz);
    const messe = await c.goal('Messe Hannover', nord);
    const view = await c.tree();
    expect(view.mayCreate).toBe(true);
    expect(view.goals.map((goal) => [goal.title, goal.depth, goal.parentId])).toEqual([
      ['Umsatz 2027', 0, null],
      ['Neukunden Nord', 1, umsatz],
      ['Messe Hannover', 2, nord],
      ['Neukunden Süd', 1, umsatz],
    ]);
    // A parent that does not exist.
    const orphan = await api.post(c.firm.cookie, '/api/goals', {
      title: 'Ohne Halt',
      parentId: '00000000-0000-4000-8000-000000000000',
    });
    expect(orphan.status).toBe(422);
    expect(orphan.body).toMatchObject({ fields: { parentId: 'not_found' } });

    // Below its own sub-sub-goal: a cycle.
    const cycle = await api.post(c.firm.cookie, `/api/goals/${umsatz}/move`, { parentId: messe });
    expect(cycle.status).toBe(422);
    expect(cycle.body).toMatchObject({ fields: { parentId: 'creates_cycle' } });
    // Moving a sub-goal elsewhere works and is an event.
    const moved = await api.post<GoalsView>(c.firm.cookie, `/api/goals/${messe}/move`, {
      parentId: sued,
    });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body.goals.find((goal) => goal.id === messe)?.parentId).toBe(sued);
    const names = (await eventsOf(c.firm.session.tenant.id)).map((event) => event.name);
    expect(names.filter((name) => name === 'goal.created')).toHaveLength(4);
    expect(names).toContain('goal.moved');
  });

  it('dropping a goal with open sub-goals needs a confirmation', async () => {
    const c = await company();
    const umsatz = await c.goal('Umsatz 2027');
    await c.goal('Neukunden Nord', umsatz);
    const first = await api.post(c.firm.cookie, `/api/goals/${umsatz}/state`, {
      state: 'dropped',
    });
    expect(first.status).toBe(422);
    expect(first.body).toMatchObject({ fields: { confirm: 'has_dependents' } });
    const confirmed = await api.post<GoalsView>(c.firm.cookie, `/api/goals/${umsatz}/state`, {
      state: 'dropped',
      confirm: true,
    });
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    expect(confirmed.body.goals.find((goal) => goal.id === umsatz)?.state).toBe('dropped');
    const names = (await eventsOf(c.firm.session.tenant.id)).map((event) => event.name);
    expect(names).toContain('goal.state_changed');
  });
});

describe('responsible positions', () => {
  it('a position is linked and unlinked; both are events with an author', async () => {
    const c = await company();
    const tim = await c.person('Tim Becker', 'teamLead');
    const umsatz = await c.goal('Umsatz 2027');
    const linked = await api.post<GoalsView>(c.firm.cookie, `/api/goals/${umsatz}/owners`, {
      actorId: tim.actor.id,
    });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    expect(linked.body.goals.find((goal) => goal.id === umsatz)?.ownerIds).toEqual([tim.actor.id]);
    // Twice: taken.
    const again = await api.post(c.firm.cookie, `/api/goals/${umsatz}/owners`, {
      actorId: tim.actor.id,
    });
    expect(again.status).toBe(422);
    const unlinked = await api.post<GoalsView>(
      c.firm.cookie,
      `/api/goals/${umsatz}/owners/${tim.actor.id}/delete`,
    );
    expect(unlinked.status, JSON.stringify(unlinked.body)).toBe(200);
    expect(unlinked.body.goals.find((goal) => goal.id === umsatz)?.ownerIds).toEqual([]);

    const events = (await eventsOf(c.firm.session.tenant.id)).filter((event) =>
      ['goal.owner_assigned', 'goal.owner_removed'].includes(event.name),
    );
    expect(events.map((event) => [event.name, event.actor_id, event.payload.actorId])).toEqual([
      ['goal.owner_assigned', c.firm.session.actor.id, tim.actor.id],
      ['goal.owner_removed', c.firm.session.actor.id, tim.actor.id],
    ]);
  });

  it('without the right at the place of the position linking is refused', async () => {
    const c = await company();
    const nord = await c.unit('Vertrieb Nord');
    const sued = await c.unit('Vertrieb Süd');
    const leiterNord = await c.person('Leiter Nord', 'manager', nord.id);
    const anna = await c.person('Anna Krüger', 'employee', nord.id);
    const ben = await c.person('Ben Schulz', 'employee', sued.id);
    const umsatz = await c.goal('Umsatz 2027');
    const link = (actorId: string) =>
      api.post(leiterNord.cookie, `/api/goals/${umsatz}/owners`, { actorId });
    expect((await link(anna.actor.id)).status).toBe(200);
    expect((await link(ben.actor.id)).status).toBe(403);
    // Someone without the right at all.
    const refused = await api.post(anna.cookie, `/api/goals/${umsatz}/owners`, {
      actorId: anna.actor.id,
    });
    expect(refused.status).toBe(403);
    expect((await c.tree(anna.cookie)).mayAssign).toBe(false);
  });
});

describe('progress and detail', () => {
  it('the progress of a goal counts achieved sub-goals and completed tasks', async () => {
    const c = await company();
    const umsatz = await c.goal('Umsatz 2027');
    const nord = await c.goal('Neukunden Nord', umsatz);
    await c.goal('Neukunden Süd', umsatz);
    const anna = await c.person('Anna Krüger', 'employee');
    const task = async (title: string) => {
      const reply = await api.post<{ id: string }>(c.firm.cookie, '/api/tasks', {
        title,
        goalId: umsatz,
        assigneeId: anna.actor.id,
      });
      expect(reply.status, JSON.stringify(reply.body)).toBe(201);
      return reply.body.id;
    };
    const done = await task('Angebot Kunde Meier');
    await task('Angebot Kunde Schulz');
    for (const [name, payload] of [
      ['accept', {}],
      ['start', {}],
      ['document', { documentation: 'Angebot über 1.200 Stück verschickt, Antwort bis Freitag.' }],
      ['complete', {}],
    ] as const) {
      const reply = await api.post(anna.cookie, `/api/tasks/${done}/${name}`, payload);
      expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    }
    const achieved = await api.post(c.firm.cookie, `/api/goals/${nord}/state`, {
      state: 'achieved',
    });
    expect(achieved.status, JSON.stringify(achieved.body)).toBe(200);
    const goal = (await c.tree()).goals.find((g) => g.id === umsatz)!;
    expect(goal.progress).toEqual({ done: 2, total: 4 });
    expect(goal.dependents).toEqual({ openGoals: 1, openTasks: 1 });

    const detail = await api.get<GoalDetailView>(c.firm.cookie, `/api/goals/${umsatz}`);
    expect(detail.status).toBe(200);
    expect(detail.body.tasks.map((t) => [t.title, t.state])).toEqual(
      expect.arrayContaining([
        ['Angebot Kunde Meier', 'completed'],
        ['Angebot Kunde Schulz', 'assigned'],
      ]),
    );
  });
});

describe('agents and companies', () => {
  it('an agent sees in its run the goals it is responsible for', async () => {
    const c = await company();
    const reply = await api.post<{ actor: ActorView }>(c.firm.cookie, '/api/actors', {
      kind: 'agent',
      displayName: 'Vertriebs-Agent',
      roleTitle: 'Vertrieb',
      orgUnitId: c.werk.id,
      supervisorId: c.firm.session.actor.id,
      roleTemplate: 'sales',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    const agent = reply.body.actor;
    const budget = await api.post(c.firm.cookie, '/api/operating-budgets', {
      actorId: agent.id,
      amountMinor: 1000,
      currency: 'USD',
    });
    expect(budget.status, JSON.stringify(budget.body)).toBe(200);
    const umsatz = await c.goal('Umsatz 2027');
    const nord = await c.goal('Neukunden Nord', umsatz);
    await c.goal('Fremdes Ziel Qualität');
    for (const goalId of [umsatz, nord]) {
      const linked = await api.post(c.firm.cookie, `/api/goals/${goalId}/owners`, {
        actorId: agent.id,
      });
      expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    }
    await api.post(c.firm.cookie, '/api/messages', { recipientId: agent.id, body: 'Stand?' });
    model.script({ text: 'Alles auf Kurs.' });
    await app.agents.tick(c.firm.session.tenant.id);
    const call = model.calls.at(-1)!;
    const system = JSON.stringify(call.system);
    expect(system).toContain('Umsatz 2027');
    expect(system).toContain('Neukunden Nord');
    expect(system).not.toContain('Fremdes Ziel Qualität');
  });

  it('goals of company A are not visible to company B', async () => {
    const a = await company();
    const b = await company();
    const umsatz = await a.goal('Umsatz 2027 A');
    expect((await b.tree()).goals.map((goal) => goal.title)).not.toContain('Umsatz 2027 A');
    expect((await api.get(b.firm.cookie, `/api/goals/${umsatz}`)).status).toBe(404);
    const foreign = await api.post(b.firm.cookie, '/api/goals', {
      title: 'Unterziel fremd',
      parentId: umsatz,
    });
    expect(foreign.status).toBe(422);
  });
});
