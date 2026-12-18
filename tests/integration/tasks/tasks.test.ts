import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorView,
  type EventPage,
  type GoalView,
  type OrgUnitView,
  type TaskDetailView,
  type TaskListView,
  type TaskSummaryView,
  type TaskTypeView,
} from '@industryfour/core';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { sweepTaskDeadlines } from '../../../apps/server/src/tasks/deadline-sweep.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Tasks with assignment and acceptance (Task_07) through the real interfaces:
// the rules, the chain up to the supervisor, the deadline run, concurrency,
// documentation before completion, and who sees which task.

const clock = manualClock('2026-12-08T08:00:00.000Z');
let app: App;
let database: DatabaseHandle;
beforeAll(async () => {
  app = await createTestApp({ clock });
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });
const sweep = () => sweepTaskDeadlines(database.db, catalog, clock);

interface Reply<T> {
  status: number;
  body: T;
}

async function call<T>(
  method: 'GET' | 'POST',
  cookie: string | null,
  url: string,
  payload?: object,
): Promise<Reply<T>> {
  const response = await app.inject({
    method,
    url,
    headers: cookie ? { cookie } : {},
    payload,
  });
  return { status: response.statusCode, body: response.json<T>() };
}
const get = <T>(cookie: string | null, url: string) => call<T>('GET', cookie, url);
const post = <T>(cookie: string | null, url: string, payload: object = {}) =>
  call<T>('POST', cookie, url, payload);

async function login(email: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email, password: TEST_PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return sessionCookieOf(response.headers['set-cookie']);
}

interface Member {
  actor: ActorView;
  cookie: string;
}

/** Sessions end with time; after the clock jumps a day, log in again. */
async function relogin(...members: Member[]) {
  for (const member of members) member.cookie = await login(member.actor.email);
}

/**
 * Company of the tests:
 *   CEO (top, all permissions)
 *   └─ Lena Lead (Vertrieb, template teamLead: creates, reads, works on tasks there)
 *      ├─ Anna, Ben (Vertrieb, role "Vertrieb", template sales: work on tasks)
 *      ├─ Agent Vera (Vertrieb, role "Vertrieb", template sales)
 *      └─ Leo Leser (Vertrieb, no permissions)
 */
async function company() {
  const firm = await signUp(app);
  clock.set('2026-12-08T08:00:00.000Z');
  const ceo: Member = { actor: firm.session.actor, cookie: firm.cookie };
  firm.session.actor.email = firm.email;
  const vertrieb = (await post<OrgUnitView>(firm.cookie, '/api/org-units', { name: 'Vertrieb' }))
    .body;
  const person = async (
    displayName: string,
    roleTitle: string,
    supervisor: ActorView,
    roleTemplate?: string,
  ): Promise<Member> => {
    const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName,
      roleTitle,
      supervisorId: supervisor.id,
      orgUnitId: vertrieb.id,
      password: TEST_PASSWORD,
      ...(roleTemplate ? { roleTemplate } : {}),
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return { actor: reply.body.actor, cookie: await login(reply.body.actor.email) };
  };
  const lead = await person('Lena Lead', 'Teamleiter', ceo.actor, 'teamLead');
  const anna = await person('Anna Acker', 'Vertrieb', lead.actor, 'sales');
  const ben = await person('Ben Berg', 'Vertrieb', lead.actor, 'sales');
  const agentReply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
    kind: 'agent',
    displayName: 'Agent Vera',
    roleTitle: 'Vertrieb',
    supervisorId: lead.actor.id,
    orgUnitId: vertrieb.id,
    roleTemplate: 'sales',
  });
  expect(agentReply.status, JSON.stringify(agentReply.body)).toBe(201);
  const agent = agentReply.body.actor;
  const leser = await person('Leo Leser', 'Vertrieb', lead.actor);
  const goal = (await post<GoalView>(firm.cookie, '/api/goals', { title: 'Umsatz halten' })).body;
  const type = async (code: string, rule: string) => {
    const reply = await post<TaskTypeView>(firm.cookie, '/api/task-types', {
      code,
      name: `Typ ${code}`,
      rule,
      orgUnitId: vertrieb.id,
      roleTitle: 'Vertrieb',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return reply.body;
  };
  const create = async (by: Member, extra: object = {}) => {
    const reply = await post<TaskDetailView>(by.cookie, '/api/tasks', {
      title: 'Angebot für Kunde Meier',
      goalId: goal.id,
      orgUnitId: vertrieb.id,
      ...extra,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return reply.body;
  };
  return { firm, ceo, vertrieb, lead, anna, ben, agent, leser, goal, type, create };
}

const detail = (cookie: string, id: string) => get<TaskDetailView>(cookie, `/api/tasks/${id}`);
const step = (member: Member, id: string, name: string, payload: object = {}) =>
  post<TaskDetailView & { fields?: Record<string, string> }>(
    member.cookie,
    `/api/tasks/${id}/${name}`,
    payload,
  );

describe('assignment by rule', () => {
  it('human first: the first human candidate gets the task, with a deadline of one day', async () => {
    const c = await company();
    await c.type('anfrage', 'human_first');
    const task = await c.create(c.ceo, { typeCode: 'anfrage' });
    expect(task.state).toBe('assigned');
    expect(task.assignee?.id).toBe(c.anna.actor.id);
    expect(task.acceptDeadline).toBe('2026-12-09T08:00:00.000Z');
    expect(task.nextRecipient?.id).toBe(c.ben.actor.id);
  });

  it('the built-in type asks the humans of the org unit first, never the creator', async () => {
    const c = await company();
    const task = await c.create(c.ceo);
    expect(task.typeCode).toBe('general');
    expect(task.assignee?.id).toBe(c.lead.actor.id);
    const byLead = await c.create(c.lead);
    expect(byLead.assignee?.id).toBe(c.anna.actor.id);
  });

  it('agent first: the agent gets the task (it works on it from Task_12 on)', async () => {
    const c = await company();
    await c.type('routine', 'agent_first');
    const task = await c.create(c.ceo, { typeCode: 'routine' });
    expect(task.assignee).toEqual({ id: c.agent.id, kind: 'agent', displayName: 'Agent Vera' });
    expect(task.state).toBe('assigned');
  });

  it('by workload: fewest open accepted tasks first', async () => {
    const c = await company();
    const first = await c.create(c.ceo, { assigneeId: c.anna.actor.id });
    expect((await step(c.anna, first.id, 'accept')).status).toBe(200);
    const agentTask = await c.create(c.ceo, { assigneeId: c.agent.id });
    expect(agentTask.assignee?.id).toBe(c.agent.id);
    await c.type('last', 'by_workload');
    const task = await c.create(c.ceo, { typeCode: 'last' });
    // Anna has one accepted task; Ben and the agent none (assigned is not accepted).
    expect(task.assignee?.id).toBe(c.ben.actor.id);
  });

  it('a direct assignee must be active and allowed to work on tasks', async () => {
    const c = await company();
    const task = await c.create(c.ceo, { assigneeId: c.ben.actor.id });
    expect(task.assignee?.id).toBe(c.ben.actor.id);
    const refused = await post<{ fields: object }>(c.ceo.cookie, '/api/tasks', {
      title: 'Für Leo',
      goalId: c.goal.id,
      assigneeId: c.leser.actor.id,
    });
    expect(refused.status).toBe(422);
    expect(refused.body.fields).toEqual({ assigneeId: 'not_selectable' });
  });

  it('a task needs a goal of the company', async () => {
    const c = await company();
    const missing = await post<{ fields: object }>(c.ceo.cookie, '/api/tasks', { title: 'X' });
    expect(missing.status).toBe(422);
    expect(missing.body.fields).toEqual({ goalId: 'required' });
    const unknown = await post<{ fields: object }>(c.ceo.cookie, '/api/tasks', {
      title: 'X',
      goalId: '0b6b7800-0000-4000-8000-000000000009',
    });
    expect(unknown.body.fields).toEqual({ goalId: 'not_found' });
  });
});

describe('acceptance and rejection', () => {
  it('after a rejection the next candidate, after the last one the supervisor; nobody twice', async () => {
    const c = await company();
    await c.type('anfrage', 'human_first');
    const task = await c.create(c.ceo, { typeCode: 'anfrage' });

    const noReason = await step(c.anna, task.id, 'reject', { reason: '  ' });
    expect(noReason.status).toBe(422);
    expect(noReason.body.fields).toEqual({ reason: 'required' });

    expect((await step(c.anna, task.id, 'reject', { reason: 'Kein Kundenkontakt' })).status).toBe(
      200,
    );
    expect((await detail(c.ben.cookie, task.id)).body.assignee?.id).toBe(c.ben.actor.id);
    expect((await step(c.ben, task.id, 'reject', { reason: 'Urlaub' })).status).toBe(200);
    // The agent is next; it does not decide until Task_12, so its deadline runs out.
    expect((await detail(c.ceo.cookie, task.id)).body.assignee?.id).toBe(c.agent.id);
    clock.advance(25 * 60 * 60 * 1000);
    expect(await sweep()).toBeGreaterThanOrEqual(1);
    await relogin(c.ceo, c.lead);
    const atLead = (await detail(c.lead.cookie, task.id)).body;
    expect(atLead.assignee?.id).toBe(c.lead.actor.id);
    expect(atLead.nextRecipient?.id).toBe(c.ceo.actor.id);
    expect((await step(c.lead, task.id, 'reject', { reason: 'Keine Zeit' })).status).toBe(200);
    const atTop = (await detail(c.ceo.cookie, task.id)).body;
    expect(atTop.assignee?.id).toBe(c.ceo.actor.id);
    expect(atTop.nextRecipient).toBeNull();
    expect(atTop.actions.reject).toBe(false);
    const last = await step(c.ceo, task.id, 'reject', { reason: 'Niemand mehr' });
    expect(last.status).toBe(422);
    expect(last.body.fields).toEqual({ reason: 'no_candidate' });

    const assigned = atTop.history.filter((entry) => entry.name === 'task.assigned');
    const ids = assigned.map((entry) => entry.assignee?.id);
    expect(ids).toEqual([
      c.anna.actor.id,
      c.ben.actor.id,
      c.agent.id,
      c.lead.actor.id,
      c.ceo.actor.id,
    ]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(assigned.map((entry) => entry.via)).toEqual([
      'rule',
      'rule',
      'rule',
      'supervisor',
      'supervisor',
    ]);
    const reasons = atTop.history.filter((entry) => entry.name === 'task.rejected');
    expect(reasons.map((entry) => entry.reason)).toEqual([
      'Kein Kundenkontakt',
      'Urlaub',
      'Keine Zeit',
    ]);
  });

  it('only the assignee decides, whoever else may work on tasks', async () => {
    const c = await company();
    const task = await c.create(c.ceo, { assigneeId: c.anna.actor.id });
    expect((await step(c.ben, task.id, 'accept')).status).toBe(403);
    expect((await step(c.ben, task.id, 'reject', { reason: 'Nicht meins' })).status).toBe(403);
    expect((await step(c.ceo, task.id, 'accept')).status).toBe(403);
    expect((await detail(c.anna.cookie, task.id)).body.state).toBe('assigned');
  });

  it('two simultaneous acceptances: exactly one wins', async () => {
    const c = await company();
    const task = await c.create(c.ceo, { assigneeId: c.anna.actor.id });
    const replies = await Promise.all([
      step(c.anna, task.id, 'accept'),
      step(c.anna, task.id, 'accept'),
      step(c.anna, task.id, 'accept'),
    ]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 422, 422]);
    const events = (await eventsOf(c.firm.session.tenant.id)).filter(
      (event) => event.name === 'task.accepted' && event.subject_id === task.id,
    );
    expect(events).toHaveLength(1);
  });

  it('acceptance racing the deadline run: one of them, never both', async () => {
    const c = await company();
    await c.type('anfrage', 'human_first');
    const task = await c.create(c.ceo, { typeCode: 'anfrage' });
    clock.advance(24 * 60 * 60 * 1000);
    await relogin(c.ceo, c.anna);
    const [accepted] = await Promise.all([step(c.anna, task.id, 'accept'), sweep()]);
    const final = (await detail(c.ceo.cookie, task.id)).body;
    if (accepted.status === 200) {
      expect(final.state).toBe('accepted');
      expect(final.assignee?.id).toBe(c.anna.actor.id);
      expect(final.history.map((entry) => entry.name)).not.toContain('task.expired');
    } else {
      expect([403, 422]).toContain(accepted.status);
      expect(final.state).toBe('assigned');
      expect(final.assignee?.id).toBe(c.ben.actor.id);
      expect(final.history.map((entry) => entry.name)).not.toContain('task.accepted');
    }
  });
});

describe('the deadline run', () => {
  it('passes an undecided task on exactly once, by the clock', async () => {
    const c = await company();
    await c.type('anfrage', 'human_first');
    const task = await c.create(c.ceo, { typeCode: 'anfrage' });
    clock.advance(23 * 60 * 60 * 1000);
    await sweep();
    expect((await detail(c.ceo.cookie, task.id)).body.assignee?.id).toBe(c.anna.actor.id);
    clock.advance(60 * 60 * 1000);
    await sweep();
    await sweep();
    await relogin(c.ceo);
    const after = (await detail(c.ceo.cookie, task.id)).body;
    expect(after.assignee?.id).toBe(c.ben.actor.id);
    expect(after.acceptDeadline).toBe('2026-12-10T08:00:00.000Z');
    const expired = after.history.filter((entry) => entry.name === 'task.expired');
    expect(expired).toHaveLength(1);
    expect(expired[0]!.actor.kind).toBe('system');
    expect(expired[0]!.via).toBe('deadline');
  });

  it('passes due tasks on in a fixed order: deadline, then the order they were created (Task_29)', async () => {
    // Without an order the database returns rows as they lie on disk; a row
    // that was updated moves to the end. Then the same seed passed tasks on in
    // a different order and the next assignee changed between runs.
    const c = await company();
    await c.type('anfrage', 'human_first');
    const first = await c.create(c.ceo, { typeCode: 'anfrage' });
    const second = await c.create(c.ceo, { typeCode: 'anfrage' });
    // Move the first task to a new place on disk and in the deadline index
    // (same values in the end).
    await withOwnerConnection(async (client) => {
      for (const shift of ['1 millisecond', '-1 millisecond']) {
        await client.query(
          `update tasks set accept_deadline = accept_deadline + $2::interval where id = $1`,
          [first.id, shift],
        );
      }
    });
    clock.advance(25 * 60 * 60 * 1000);
    await sweep();
    const expired = (await eventsOf(c.firm.session.tenant.id))
      .filter((event) => event.name === 'task.expired')
      .map((event) => event.subject_id);
    expect(expired).toEqual([first.id, second.id]);
  });

  it('leaves a task at the top without a deadline when nobody is left', async () => {
    const c = await company();
    const task = await c.create(c.lead, { assigneeId: c.ceo.actor.id });
    // Asked: the CEO only. The chain from the CEO has nobody else.
    expect(task.assignee?.id).toBe(c.ceo.actor.id);
    clock.advance(25 * 60 * 60 * 1000);
    await sweep();
    await relogin(c.ceo);
    const after = (await detail(c.ceo.cookie, task.id)).body;
    expect(after.assignee?.id).toBe(c.ceo.actor.id);
    expect(after.state).toBe('assigned');
    expect(after.acceptDeadline).toBeNull();
    expect(await sweep()).toBe(0);
  });
});

describe('work, documentation and completion', () => {
  it('runs through every step, refuses completion without documentation', async () => {
    const c = await company();
    const task = await c.create(c.ceo, { assigneeId: c.anna.actor.id });
    expect((await step(c.anna, task.id, 'start')).body.fields).toEqual({ taskId: 'not_allowed' });
    expect((await step(c.anna, task.id, 'accept')).body.state).toBe('accepted');
    expect((await step(c.anna, task.id, 'start')).body.state).toBe('in_progress');
    const early = await step(c.anna, task.id, 'complete');
    expect(early.status).toBe(422);
    expect(early.body.fields).toEqual({ taskId: 'not_allowed' });
    const token = await step(c.anna, task.id, 'document', { documentation: 'ok' });
    expect(token.body.fields).toEqual({ documentation: 'too_short' });
    const documented = await step(c.anna, task.id, 'document', {
      documentation: 'Angebot über 1.200 Stück verschickt, Rückmeldung bis Freitag.',
    });
    expect(documented.body.state).toBe('documented');
    const done = await step(c.anna, task.id, 'complete');
    expect(done.status).toBe(200);
    expect(done.body.state).toBe('completed');
    expect(done.body.documentation).toMatch(/1.200 Stück/);

    const events = (await eventsOf(c.firm.session.tenant.id)).filter(
      (event) => event.subject_type === 'task' && event.subject_id === task.id,
    );
    expect(events.map((event) => event.name)).toEqual([
      'task.created',
      'task.assigned',
      'task.accepted',
      'task.started',
      'task.documented',
      'task.completed',
    ]);
    // Free text stays out of the hashed payload.
    for (const event of events) expect(JSON.stringify(event.payload)).not.toMatch(/Angebot/);
    const created = events[0]!;
    expect(events[1]!.caused_by).toBe(created.id);
    expect(events[1]!.actor_kind).toBe('system');

    // The audit trail names the task by its title.
    const trail = await get<EventPage>(
      c.ceo.cookie,
      `/api/events?subjectType=task&subjectId=${task.id}`,
    );
    expect(trail.body.items).toHaveLength(6);
    expect(new Set(trail.body.items.map((item) => item.subject.label))).toEqual(
      new Set(['Angebot für Kunde Meier']),
    );
  });

  it('cancels with a reason, only with the permission for the place', async () => {
    const c = await company();
    const task = await c.create(c.ceo, { assigneeId: c.anna.actor.id });
    expect((await step(c.anna, task.id, 'cancel', { reason: 'Brauch ich nicht' })).status).toBe(
      403,
    );
    expect((await step(c.lead, task.id, 'cancel', { reason: 'Kein Recht' })).status).toBe(403);
    expect((await step(c.ceo, task.id, 'cancel', { reason: '' })).status).toBe(422);
    const cancelled = await step(c.ceo, task.id, 'cancel', { reason: 'Kunde hat abgesagt' });
    expect(cancelled.body.state).toBe('cancelled');
    expect(cancelled.body.acceptDeadline).toBeNull();
    expect((await step(c.anna, task.id, 'accept')).status).toBe(422);
  });
});

describe('who sees which task', () => {
  it('own tasks always; others with task.read for their place; else 404', async () => {
    const c = await company();
    const task = await c.create(c.ceo, { assigneeId: c.anna.actor.id });
    expect((await detail(c.anna.cookie, task.id)).status).toBe(200);
    expect((await detail(c.lead.cookie, task.id)).status).toBe(200);
    expect((await detail(c.ben.cookie, task.id)).status).toBe(404);
    expect((await detail(c.leser.cookie, task.id)).status).toBe(404);
    const benList = (await get<TaskListView>(c.ben.cookie, '/api/tasks')).body;
    expect([...benList.mine, ...benList.others].map((item) => item.id)).not.toContain(task.id);
    const annaList = (await get<TaskListView>(c.anna.cookie, '/api/tasks')).body;
    expect(annaList.mine.map((item) => item.id)).toEqual([task.id]);
    const leadList = (await get<TaskListView>(c.lead.cookie, '/api/tasks')).body;
    expect(leadList.others.map((item) => item.id)).toContain(task.id);
  });

  it('counts the open tasks assigned to me for the navigation', async () => {
    const c = await company();
    const summary = () => get<TaskSummaryView>(c.anna.cookie, '/api/tasks/summary');
    expect((await summary()).body).toEqual({ open: 0 });
    const task = await c.create(c.ceo, { assigneeId: c.anna.actor.id });
    await c.create(c.ceo, { assigneeId: c.anna.actor.id });
    expect((await summary()).body).toEqual({ open: 2 });
    await step(c.ceo, task.id, 'cancel', { reason: 'Doppelt angelegt' });
    expect((await summary()).body).toEqual({ open: 1 });
  });

  it('never shows or changes a task of another company', async () => {
    const c = await company();
    const task = await c.create(c.ceo, { assigneeId: c.anna.actor.id });
    const other = await signUp(app);
    expect((await detail(other.cookie, task.id)).status).toBe(404);
    const accept = await post(other.cookie, `/api/tasks/${task.id}/accept`);
    expect(accept.status).toBe(422);
    const cancel = await post(other.cookie, `/api/tasks/${task.id}/cancel`, { reason: 'Fremd' });
    expect(cancel.status).toBe(422);
    expect((await detail(c.anna.cookie, task.id)).body.state).toBe('assigned');
  });

  it('refuses every task route without a session', async () => {
    const id = '0b6b7800-0000-4000-8000-000000000001';
    for (const [method, url] of [
      ['GET', '/api/tasks'],
      ['GET', '/api/tasks/summary'],
      ['GET', '/api/tasks/setup'],
      ['GET', `/api/tasks/${id}`],
      ['POST', '/api/tasks'],
      ['POST', `/api/tasks/${id}/accept`],
      ['POST', `/api/tasks/${id}/reject`],
      ['POST', `/api/tasks/${id}/start`],
      ['POST', `/api/tasks/${id}/document`],
      ['POST', `/api/tasks/${id}/complete`],
      ['POST', `/api/tasks/${id}/cancel`],
      ['POST', '/api/goals'],
      ['POST', '/api/task-types'],
    ] as const) {
      expect((await call(method, null, url, method === 'POST' ? {} : undefined)).status).toBe(401);
    }
  });
});

describe('setup of the form', () => {
  it('offers goals and types; only who may create tasks sees the form', async () => {
    const c = await company();
    const setup = (
      await get<{ goals: GoalView[]; types: TaskTypeView[]; permissions: object }>(
        c.ceo.cookie,
        '/api/tasks/setup',
      )
    ).body;
    expect(setup.goals.map((goal) => goal.title)).toEqual(['Umsatz halten']);
    expect(setup.types.map((type) => type.code)).toEqual(['general']);
    expect(setup.permissions).toEqual({ createTask: true, createGoal: true });
    const anna = (await get<{ permissions: object }>(c.anna.cookie, '/api/tasks/setup')).body;
    expect(anna.permissions).toEqual({ createTask: false, createGoal: false });
    expect((await post(c.anna.cookie, '/api/goals', { title: 'Eigenes Ziel' })).status).toBe(403);
    const trail = await get<EventPage>(c.ceo.cookie, '/api/events?name=goal.created');
    expect(trail.body.items.map((item) => item.subject.label)).toEqual(['Umsatz halten']);
  });
});
