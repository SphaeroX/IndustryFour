import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorView,
  type CommissionsView,
  type OrgUnitView,
  type RolesView,
  type TaskDetailView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { eventsOf } from '../../support/events.ts';

// Task_36: commission paths between roles, through the real interfaces. A path
// from a role to a role lets its holders give tasks and write; without a path
// the commission is refused; a special path holds for one person only.

const clock = manualClock('2026-12-20T08:00:00.000Z');
let app: App;
beforeAll(async () => {
  app = await createTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});

interface Reply<T> {
  status: number;
  body: T;
}

async function call<T>(
  method: 'GET' | 'POST',
  cookie: string,
  url: string,
  payload?: object,
): Promise<Reply<T>> {
  const response = await app.inject({ method, url, headers: { cookie }, payload });
  return { status: response.statusCode, body: response.json<T>() };
}
const get = <T>(cookie: string, url: string) => call<T>('GET', cookie, url);
const post = <T>(cookie: string, url: string, payload: object = {}) =>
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

async function company() {
  const firm = await signUp(app);
  const werk = (await post<OrgUnitView>(firm.cookie, '/api/org-units', { name: 'Werk' })).body;
  const person = async (displayName: string, roleTemplate: string) => {
    const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName,
      roleTitle: displayName,
      orgUnitId: werk.id,
      roleTemplate,
      password: TEST_PASSWORD,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return { actor: reply.body.actor, cookie: await login(reply.body.actor.email) };
  };
  const agent = async (displayName: string, roleTemplate: string) => {
    const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      kind: 'agent',
      displayName,
      roleTitle: displayName,
      orgUnitId: werk.id,
      supervisorId: firm.session.actor.id,
      roleTemplate,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return reply.body.actor;
  };
  const roles = (await get<RolesView>(firm.cookie, '/api/roles')).body;
  const role = (code: string) => roles.roles.find((r) => r.code === code)!.id;
  const goalId = (await post<{ id: string }>(firm.cookie, '/api/goals', { title: 'Wachsen' })).body
    .id;
  const link = async (from: { fromRoleId: string } | { fromActorId: string }, toRoleId: string) => {
    const reply = await post<CommissionsView>(firm.cookie, '/api/commission-paths', {
      ...from,
      toRoleId,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return reply.body;
  };
  return { firm, werk, person, agent, role, goalId, link };
}

describe('commission paths', () => {
  it('with the path Teamleiter → Marktforschung a team lead gives the market research agent a task; without one it is refused', async () => {
    const c = await company();
    const tim = await person(c, 'Tim Becker', 'teamLead');
    const market = await c.agent('Marktforschung-Agent', 'marketing');
    await c.agent('HR-Agent', 'hr');
    const task = (toRoleId: string) =>
      post<{ id: string; assigneeId: string }>(tim.cookie, '/api/commissions/tasks', {
        toRoleId,
        title: 'Marktgröße Edelstahlschrauben DACH',
        goalId: c.goalId,
      });
    // Without a path: refused, with the reason.
    const before = await task(c.role('marketing'));
    expect(before.status).toBe(403);
    expect(before.body).toMatchObject({ reason: 'no_commission_path' });

    const view = await c.link({ fromRoleId: c.role('teamLead') }, c.role('marketing'));
    expect(view.paths).toEqual([
      expect.objectContaining({
        fromRoleId: c.role('teamLead'),
        fromActorId: null,
        toRoleId: c.role('marketing'),
      }),
    ]);
    const given = await task(c.role('marketing'));
    expect(given.status, JSON.stringify(given.body)).toBe(201);
    const detail = await get<TaskDetailView>(c.firm.cookie, `/api/tasks/${given.body.id}`);
    expect(detail.body).toMatchObject({
      assignee: { id: market.id },
      creator: { id: tim.actor.id },
    });
    // The path does not reach HR.
    expect((await task(c.role('hr'))).status).toBe(403);

    const names = (await eventsOf(c.firm.session.tenant.id)).map((event) => event.name);
    expect(names).toEqual(expect.arrayContaining(['commission_path.created', 'task.created']));
  });

  it('team leads among each other: Tim Becker commissions Lea Hoffmann', async () => {
    const c = await company();
    const tim = await person(c, 'Tim Becker', 'teamLead');
    const lea = await person(c, 'Lea Hoffmann', 'teamLead');
    await c.link({ fromRoleId: c.role('teamLead') }, c.role('teamLead'));
    const reply = await post<{ id: string; assigneeId: string }>(
      tim.cookie,
      '/api/commissions/tasks',
      { toRoleId: c.role('teamLead'), title: 'Zielpreis S-310 klären', goalId: c.goalId },
    );
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    // Tim is not asked himself: the task goes to the other team lead.
    expect(reply.body.assigneeId).toBe(lea.actor.id);
    const accepted = await post(lea.cookie, `/api/tasks/${reply.body.id}/accept`);
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
  });

  it('a message to a role goes to one position of it, humans first', async () => {
    const c = await company();
    const tim = await person(c, 'Tim Becker', 'teamLead');
    await c.agent('HR-Agent', 'hr');
    const nina = await person(c, 'Nina Hartmann', 'hr');
    await c.link({ fromRoleId: c.role('teamLead') }, c.role('hr'));
    const reply = await post<{ messageId: string; recipientId: string }>(
      tim.cookie,
      '/api/commissions/messages',
      { toRoleId: c.role('hr'), body: 'Wann startet der neue Konstrukteur?' },
    );
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    expect(reply.body.recipientId).toBe(nina.actor.id);
    // A position outside the role is refused.
    const wrong = await post(tim.cookie, '/api/commissions/messages', {
      toRoleId: c.role('hr'),
      recipientId: tim.actor.id,
      body: 'Falsche Stelle',
    });
    expect(wrong.status).toBe(422);
  });

  it('a special path holds for the one person only', async () => {
    const c = await company();
    const tim = await person(c, 'Tim Becker', 'teamLead');
    const lea = await person(c, 'Lea Hoffmann', 'teamLead');
    await c.agent('HR-Agent', 'hr');
    await c.link({ fromActorId: lea.actor.id }, c.role('hr'));
    const task = (cookie: string) =>
      post(cookie, '/api/commissions/tasks', {
        toRoleId: c.role('hr'),
        title: 'Stellenprofil Konstrukteur entwerfen',
        goalId: c.goalId,
      });
    expect((await task(lea.cookie)).status).toBe(201);
    expect((await task(tim.cookie)).status).toBe(403);
  });

  it('removing a path is an event and closes the way again', async () => {
    const c = await company();
    const tim = await person(c, 'Tim Becker', 'teamLead');
    await c.agent('Marktforschung-Agent', 'marketing');
    const view = await c.link({ fromRoleId: c.role('teamLead') }, c.role('marketing'));
    // The same path twice: taken.
    const again = await post(c.firm.cookie, '/api/commission-paths', {
      fromRoleId: c.role('teamLead'),
      toRoleId: c.role('marketing'),
    });
    expect(again.status).toBe(422);
    const removed = await post<CommissionsView>(
      c.firm.cookie,
      `/api/commission-paths/${view.paths[0]!.id}/delete`,
    );
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    expect(removed.body.paths).toEqual([]);
    const reply = await post(tim.cookie, '/api/commissions/tasks', {
      toRoleId: c.role('marketing'),
      title: 'Marktgröße',
      goalId: c.goalId,
    });
    expect(reply.status).toBe(403);
    const names = (await eventsOf(c.firm.session.tenant.id)).map((event) => event.name);
    expect(names).toContain('commission_path.deleted');
  });

  it('only who manages roles links paths; the CEO commissions without one', async () => {
    const c = await company();
    const tim = await person(c, 'Tim Becker', 'teamLead');
    await c.agent('HR-Agent', 'hr');
    const refused = await post(tim.cookie, '/api/commission-paths', {
      fromRoleId: c.role('teamLead'),
      toRoleId: c.role('hr'),
    });
    expect(refused.status).toBe(403);
    const ceo = await post(c.firm.cookie, '/api/commissions/tasks', {
      toRoleId: c.role('hr'),
      title: 'Stellenprofil',
      goalId: c.goalId,
    });
    expect(ceo.status, JSON.stringify(ceo.body)).toBe(201);
  });

  it('the side panel of a role shows its paths and the latest commissions with their state', async () => {
    const c = await company();
    const tim = await person(c, 'Tim Becker', 'teamLead');
    const market = await c.agent('Marktforschung-Agent', 'marketing');
    await c.link({ fromRoleId: c.role('teamLead') }, c.role('marketing'));
    const task = await post<{ id: string }>(tim.cookie, '/api/commissions/tasks', {
      toRoleId: c.role('marketing'),
      title: 'Marktgröße Edelstahlschrauben DACH',
      goalId: c.goalId,
    });
    expect(task.status).toBe(201);
    const view = await get<CommissionsView>(
      c.firm.cookie,
      `/api/commissions?roleId=${c.role('teamLead')}`,
    );
    expect(view.status).toBe(200);
    expect(view.body.mayManage).toBe(true);
    expect(view.body.recent).toEqual([
      expect.objectContaining({
        kind: 'task',
        id: task.body.id,
        title: 'Marktgröße Edelstahlschrauben DACH',
        fromId: tim.actor.id,
        toId: market.id,
        toRoleId: c.role('marketing'),
        state: 'offered',
      }),
    ]);
    // Somebody without role.manage, not involved, sees the paths but not the commissions.
    const lea = await person(c, 'Lea Hoffmann', 'employee');
    const other = await get<CommissionsView>(
      lea.cookie,
      `/api/commissions?roleId=${c.role('teamLead')}`,
    );
    expect(other.body.paths).toHaveLength(1);
    expect(other.body.recent).toEqual([]);
    expect(other.body.mayManage).toBe(false);
  });
});

function person(c: Awaited<ReturnType<typeof company>>, name: string, template: string) {
  return c.person(name, template);
}
