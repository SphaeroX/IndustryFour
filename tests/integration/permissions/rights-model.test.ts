import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorPermissionsView,
  type ActorView,
  type EventPage,
  type OrgUnitView,
  type OwnPermissionsView,
} from '@industryfour/core';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf } from '../../support/events.ts';

// The rights model through the real interfaces (Task_06): the cases listed in
// the task, on top of the decision table in tests/unit/permissions.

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

const tenantWide = { scopeType: 'tenant' };
const inUnit = (unit: OrgUnitView) => ({ scopeType: 'org_unit', scopeId: unit.id });

/**
 * Company of the decision table:
 *   Werk ─┬─ Halle 1 ── Linie A
 *         └─ Halle 2
 * Meister 1 and Meister 2 (humans, template "foreman" in Halle 1, plus giving and
 * taking permissions there), Meisterin Süd (foreman in Halle 2), Leser (Halle 1,
 * no permissions).
 */
async function company() {
  const firm = await signUp(app);
  const unit = async (name: string, parent?: OrgUnitView) =>
    (await post<OrgUnitView>(firm.cookie, '/api/org-units', { name, parentId: parent?.id })).body;
  const werk = await unit('Werk');
  const halle1 = await unit('Halle 1', werk);
  const linieA = await unit('Linie A', halle1);
  const halle2 = await unit('Halle 2', werk);
  const person = async (displayName: string, orgUnit: OrgUnitView, roleTemplate?: string) => {
    const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName,
      roleTitle: 'Meister',
      orgUnitId: orgUnit.id,
      password: TEST_PASSWORD,
      ...(roleTemplate ? { roleTemplate } : {}),
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    const actor = reply.body.actor;
    return { actor, cookie: await login(actor.email) };
  };
  const meister1 = await person('Meister Eins', halle1, 'foreman');
  const meister2 = await person('Meister Zwei', halle1, 'foreman');
  const sued = await person('Meisterin Süd', halle2, 'foreman');
  const leser = await person('Leser', halle1);
  for (const permission of ['permission.grant', 'permission.revoke']) {
    const reply = await post(firm.cookie, `/api/actors/${meister1.actor.id}/permissions`, {
      permission,
      ...inUnit(halle1),
    });
    expect(reply.status).toBe(201);
  }
  return { firm, werk, halle1, linieA, halle2, meister1, meister2, sued, leser };
}

/**
 * Task_08 (consent of the coordinating session): filling a position needs a
 * human decision unless the top fills it. A position filled by a foreman is a
 * request (202) that runs once its decider, the top above the foreman, approves
 * it; the result is the created actor as before. Stricter than the direct 201:
 * the request must be filed, decided and run.
 */
async function hiredThroughApproval(
  topCookie: string,
  reply: Reply<unknown>,
): Promise<Reply<{ actor: ActorView }>> {
  expect(reply.status, JSON.stringify(reply.body)).toBe(202);
  const { approval } = reply.body as {
    approval: { id: string; checksum: string; input: { displayName: string } };
  };
  const decided = await post<{ state: string; executedAt: string | null }>(
    topCookie,
    `/api/approvals/${approval.id}/approve`,
    { checksum: approval.checksum },
  );
  expect(decided.status, JSON.stringify(decided.body)).toBe(200);
  expect(decided.body.executedAt).not.toBeNull();
  const actors = await get<ActorView[]>(topCookie, '/api/actors');
  const actor = actors.body.find((item) => item.displayName === approval.input.displayName);
  expect(actor).toBeDefined();
  return { status: 201, body: { actor: actor! } };
}

function newActor(supervisor: ActorView, orgUnit: OrgUnitView, extra: object = {}) {
  return {
    kind: 'agent',
    displayName: `Agent ${Math.random().toString(36).slice(2, 8)}`,
    roleTitle: 'Helfer',
    supervisorId: supervisor.id,
    orgUnitId: orgUnit.id,
    ...extra,
  };
}

describe('single permissions instead of roles', () => {
  it('a foreman without the hiring permission cannot create an actor, another foreman can', async () => {
    const { firm, halle1, meister1, meister2 } = await company();
    // Task_33 (user's decision of 20.12.2026: roles are linked, special rights only add):
    // a right of the role is not taken at one actor; Meister Eins gets the role
    // "Ohne Rolle" and keeps his special rights, so he loses the hiring permission.
    const none = (
      await get<{ roles: { id: string; code: string | null }[] }>(firm.cookie, '/api/roles')
    ).body.roles.find((role) => role.code === 'none')!;
    const reassign = await post(firm.cookie, `/api/actors/${meister1.actor.id}/role`, {
      roleId: none.id,
    });
    expect(reassign.status).toBe(200);
    const revoke = await post(firm.cookie, `/api/actors/${meister2.actor.id}/permissions/revoke`, {
      permission: 'actor.create',
      ...inUnit(halle1),
    });
    expect(revoke.status).toBe(422);

    const refused = await post(meister1.cookie, '/api/actors', newActor(meister1.actor, halle1));
    expect(refused).toEqual({ status: 403, body: { error: 'forbidden' } });
    const allowed = await hiredThroughApproval(
      firm.cookie,
      await post(meister2.cookie, '/api/actors', newActor(meister2.actor, halle1)),
    );
    expect(allowed.status).toBe(201);
  });

  it('a permission for an org unit works in its sub-units, not in neighbouring units', async () => {
    const { firm, linieA, halle2, meister2, sued } = await company();
    const below = await hiredThroughApproval(
      firm.cookie,
      await post(meister2.cookie, '/api/actors', newActor(meister2.actor, linieA)),
    );
    expect(below.status).toBe(201);
    const neighbour = await post(meister2.cookie, '/api/actors', newActor(meister2.actor, halle2));
    expect(neighbour.status).toBe(403);
    // Not below somebody outside the own scope either (the new supervisor counts, too).
    const foreignBoss = await post(meister2.cookie, '/api/actors', newActor(sued.actor, linieA));
    expect(foreignBoss.status).toBe(403);
    // Without an org unit the actor would sit on the company level: outside.
    const withoutUnit: Record<string, unknown> = newActor(meister2.actor, linieA);
    delete withoutUnit.orgUnitId;
    expect((await post(meister2.cookie, '/api/actors', withoutUnit)).status).toBe(403);
  });

  it('shows buttons by permission: the org chart offers what the actor may do somewhere', async () => {
    const { meister1, leser } = await company();
    const chart = await get<{ permissions: Record<string, boolean> }>(
      meister1.cookie,
      '/api/org-chart',
    );
    expect(chart.body.permissions).toEqual({
      createActor: true,
      moveActor: true,
      deactivateActor: false,
      createOrgUnit: false,
    });
    const own = await get<OwnPermissionsView>(meister1.cookie, '/api/session/permissions');
    expect(own.body.grants.map((grant) => grant.permission).sort()).toEqual([
      'actor.create',
      'actor.move',
      // Chat for every template (decided for the user, 09.12.2026).
      'knowledge.search',
      // Messages across the company for every human template (decided for the user, 09.12.2026).
      'message.send',
      'permission.grant',
      'permission.read',
      'permission.revoke',
      // Task_08 (approved by the coordinating session): foreman template got task.work.
      'task.work',
    ]);
    // Task_35 (changed under the user's mandate of 20.12.2026): every role carries the base
    // chat at the own place ("Ein genereller Chat ist immer als basic vorhanden für jeden").
    expect((await get<OwnPermissionsView>(leser.cookie, '/api/session/permissions')).body).toEqual({
      grants: [
        {
          permission: 'knowledge.search',
          scope: { type: 'org_unit', id: leser.actor.orgUnitId },
        },
      ],
    });
  });
});

describe('delegation: nobody gives more than he holds', () => {
  it('gives within the own permission and scope, nothing he lacks, nothing larger', async () => {
    const { linieA, halle1, werk, meister1, leser } = await company();
    const target = `/api/actors/${leser.actor.id}/permissions`;
    const lacking = await post(meister1.cookie, target, {
      permission: 'actor.deactivate',
      ...inUnit(linieA),
    });
    expect(lacking).toEqual({ status: 403, body: { error: 'forbidden' } });
    for (const larger of [inUnit(werk), tenantWide]) {
      const reply = await post(meister1.cookie, target, { permission: 'actor.create', ...larger });
      expect(reply.status).toBe(403);
    }
    const same = await post<ActorPermissionsView>(meister1.cookie, target, {
      permission: 'actor.create',
      ...inUnit(halle1),
    });
    expect(same.status).toBe(201);
    // Task_35 (changed under the user's mandate of 20.12.2026): every role carries the base
    // chat at the own place ("Ein genereller Chat ist immer als basic vorhanden für jeden").
    expect(
      same.body.grants.filter((grant) => grant.permission !== 'knowledge.search'),
    ).toMatchObject([
      {
        permission: 'actor.create',
        scope: { type: 'org_unit', id: halle1.id },
        grantedBy: { id: meister1.actor.id, displayName: 'Meister Eins' },
        revocable: true,
      },
    ]);
  });

  it('never changes his own permissions and takes nothing from the top', async () => {
    const { firm, halle1, linieA, meister1 } = await company();
    const own = await post(meister1.cookie, `/api/actors/${meister1.actor.id}/permissions`, {
      permission: 'actor.create',
      ...inUnit(linieA),
    });
    expect(own.status).toBe(403);
    const fromTop = await post(
      meister1.cookie,
      `/api/actors/${firm.session.actor.id}/permissions/revoke`,
      { permission: 'actor.create', ...inUnit(halle1) },
    );
    expect(fromTop.status).toBe(403);
    const self = await post(
      firm.cookie,
      `/api/actors/${firm.session.actor.id}/permissions/revoke`,
      {
        permission: 'audit.read',
        ...tenantWide,
      },
    );
    expect(self.status).toBe(403);
  });

  it('gives a role template only with permissions the creator holds himself', async () => {
    const { firm, halle1, linieA, meister1 } = await company();
    const foreman = await hiredThroughApproval(
      firm.cookie,
      await post(
        meister1.cookie,
        '/api/actors',
        newActor(meister1.actor, linieA, { roleTemplate: 'foreman' }),
      ),
    );
    expect(foreman.status).toBe(201);
    const view = await get<ActorPermissionsView>(
      meister1.cookie,
      `/api/actors/${foreman.body.actor.id}/permissions`,
    );
    expect(view.body.roleTemplate).toBe('foreman');
    expect(view.body.grants.map((grant) => [grant.permission, grant.scope])).toEqual([
      ['actor.create', { type: 'org_unit', id: linieA.id }],
      ['actor.move', { type: 'org_unit', id: linieA.id }],
      // Chat for every template (decided for the user, 09.12.2026).
      ['knowledge.search', { type: 'org_unit', id: linieA.id }],
      ['permission.read', { type: 'org_unit', id: linieA.id }],
      // Task_08 (approved by the coordinating session): own tasks at the own place.
      ['task.work', { type: 'org_unit', id: linieA.id }],
    ]);

    const manager = await post(
      meister1.cookie,
      '/api/actors',
      newActor(meister1.actor, linieA, { roleTemplate: 'manager' }),
    );
    expect(manager.status).toBe(403);
    const byTop = await post(
      firm.cookie,
      '/api/actors',
      newActor(firm.session.actor, halle1, { roleTemplate: 'manager' }),
    );
    expect(byTop.status).toBe(201);
    const withoutUnit: Record<string, unknown> = newActor(firm.session.actor, halle1, {
      roleTemplate: 'manager',
    });
    delete withoutUnit.orgUnitId;
    expect(await post(firm.cookie, '/api/actors', withoutUnit)).toEqual({
      status: 422,
      body: { error: 'validation_failed', fields: { orgUnitId: 'required' } },
    });
  });

  it('keeps permissions given by an actor who later loses his own', async () => {
    const { firm, halle1, linieA, meister1, leser } = await company();
    await post(meister1.cookie, `/api/actors/${leser.actor.id}/permissions`, {
      permission: 'actor.create',
      ...inUnit(halle1),
    });
    await post(firm.cookie, `/api/actors/${meister1.actor.id}/permissions/revoke`, {
      permission: 'actor.create',
      ...inUnit(halle1),
    });
    const reply = await hiredThroughApproval(
      firm.cookie,
      await post(leser.cookie, '/api/actors', newActor(leser.actor, linieA)),
    );
    expect(reply.status).toBe(201);
  });
});

describe('events of permission changes', () => {
  it('records every grant and revocation with the state before and after', async () => {
    const { firm, linieA, meister1, leser } = await company();
    const target = `/api/actors/${leser.actor.id}/permissions`;
    await post(meister1.cookie, target, { permission: 'actor.create', ...inUnit(linieA) });
    await post(meister1.cookie, target, { permission: 'actor.move', ...inUnit(linieA) });
    await post(meister1.cookie, `${target}/revoke`, {
      permission: 'actor.create',
      ...inUnit(linieA),
    });
    const rows = (await eventsOf(firm.session.tenant.id)).filter(
      (row) => row.subject_id === leser.actor.id && row.name.startsWith('permission.'),
    );
    const at = `org_unit:${linieA.id}`;
    // Task_35 (changed under the user's mandate of 20.12.2026): every role carries the base
    // chat at the own place ("Ein genereller Chat ist immer als basic vorhanden für jeden").
    const base = `knowledge.search:org_unit:${leser.actor.orgUnitId}`;
    expect(rows.map((row) => [row.name, row.actor_id, row.payload])).toEqual([
      [
        'permission.granted',
        meister1.actor.id,
        {
          action: 'permission.grant',
          permission: 'actor.create',
          scope: at,
          before: [base],
          after: [base, `actor.create:${at}`],
        },
      ],
      [
        'permission.granted',
        meister1.actor.id,
        {
          action: 'permission.grant',
          permission: 'actor.move',
          scope: at,
          before: [base, `actor.create:${at}`],
          after: [base, `actor.create:${at}`, `actor.move:${at}`],
        },
      ],
      [
        'permission.revoked',
        meister1.actor.id,
        {
          action: 'permission.revoke',
          permission: 'actor.create',
          scope: at,
          before: [base, `actor.create:${at}`, `actor.move:${at}`],
          after: [base, `actor.move:${at}`],
        },
      ],
    ]);
  });

  it('records the permissions an actor starts with in its creation event', async () => {
    const { firm, meister1 } = await company();
    const rows = await eventsOf(firm.session.tenant.id);
    const founder = rows.find(
      (row) => row.name === 'actor.created' && row.subject_id === firm.session.actor.id,
    );
    expect(founder?.payload).toMatchObject({ roleTemplate: 'ceo' });
    expect(founder?.payload.permissions).toContain('audit.read:tenant');
    const created = rows.find(
      (row) => row.name === 'actor.created' && row.subject_id === meister1.actor.id,
    );
    expect(created?.payload).toMatchObject({ roleTemplate: 'foreman' });
  });

  it('refuses to give a permission twice or to take one the actor does not have', async () => {
    const { firm, linieA, leser } = await company();
    const target = `/api/actors/${leser.actor.id}/permissions`;
    await post(firm.cookie, target, { permission: 'actor.create', ...inUnit(linieA) });
    expect(
      await post(firm.cookie, target, { permission: 'actor.create', ...inUnit(linieA) }),
    ).toEqual({
      status: 422,
      body: { error: 'validation_failed', fields: { permission: 'taken' } },
    });
    expect(
      await post(firm.cookie, `${target}/revoke`, { permission: 'audit.read', ...tenantWide }),
    ).toEqual({
      status: 422,
      body: { error: 'validation_failed', fields: { permission: 'not_found' } },
    });
    expect(
      await post(firm.cookie, target, { permission: 'order.place', scopeType: 'org_unit' }),
    ).toEqual({
      status: 422,
      body: {
        error: 'validation_failed',
        fields: { permission: 'invalid_format', scopeId: 'required' },
      },
    });
  });
});

describe('lists only contain what the scope allows', () => {
  it('shows a unit-scoped auditor only events of actors and units in his scope', async () => {
    const { firm, halle1, linieA, halle2, meister1, sued } = await company();
    await post(firm.cookie, `/api/actors/${meister1.actor.id}/permissions`, {
      permission: 'audit.read',
      ...inUnit(halle1),
    });
    const inside = (
      await hiredThroughApproval(
        firm.cookie,
        await post(meister1.cookie, '/api/actors', newActor(meister1.actor, linieA)),
      )
    ).body.actor;
    const outside = (
      await hiredThroughApproval(
        firm.cookie,
        await post(sued.cookie, '/api/actors', newActor(sued.actor, halle2)),
      )
    ).body.actor;

    const page = await get<EventPage>(meister1.cookie, '/api/events?limit=200');
    expect(page.status).toBe(200);
    const subjects = new Set(page.body.items.map((item) => item.subject.id));
    expect(subjects.has(inside.id)).toBe(true);
    expect(subjects.has(outside.id)).toBe(false);
    expect(subjects.has(sued.actor.id)).toBe(false);
    expect(page.body.items.some((item) => item.name === 'tenant.created')).toBe(false);

    const all = await get<EventPage>(firm.cookie, '/api/events?limit=200');
    const foreignEvent = all.body.items.find((item) => item.subject.id === outside.id)!;
    expect((await get(meister1.cookie, `/api/events/${foreignEvent.id}`)).status).toBe(404);
    const ownEvent = all.body.items.find((item) => item.subject.id === inside.id)!;
    expect((await get(meister1.cookie, `/api/events/${ownEvent.id}`)).status).toBe(200);
  });

  it('refuses the audit trail and the permissions of others without the permission', async () => {
    const { meister1, leser, sued } = await company();
    expect((await get(leser.cookie, '/api/events')).status).toBe(403);
    expect((await get(leser.cookie, `/api/actors/${meister1.actor.id}/permissions`)).status).toBe(
      403,
    );
    expect((await get(leser.cookie, `/api/actors/${leser.actor.id}/permissions`)).status).toBe(200);
    // permission.read for Halle 1 does not reach Halle 2.
    expect((await get(meister1.cookie, `/api/actors/${sued.actor.id}/permissions`)).status).toBe(
      403,
    );
  });
});

describe('agents are no special case', () => {
  it('an agent with the same permissions as a human gets the same results', async () => {
    const { firm, halle1, linieA, halle2, meister1 } = await company();
    const agentReply = await post<{ actor: ActorView }>(
      firm.cookie,
      '/api/actors',
      newActor(firm.session.actor, halle1, { roleTemplate: 'foreman' }),
    );
    const agent = agentReply.body.actor;
    for (const permission of ['permission.grant', 'permission.revoke']) {
      await post(firm.cookie, `/api/actors/${agent.id}/permissions`, {
        permission,
        ...inUnit(halle1),
      });
    }
    const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });
    const tenantId = firm.session.tenant.id;
    const asActor = (kind: 'human' | 'agent', id: string, name: string, input: object) =>
      catalog.run(database.db, tenantId, { actor: { kind, id } }, name, input);

    const cases: [string, (self: ActorView) => object][] = [
      ['actor.create', (self) => newActor(self, linieA)],
      ['actor.create', (self) => newActor(self, halle2)],
      ['actor.deactivate', () => ({ actorId: meister1.actor.id })],
      [
        'permission.grant',
        () => ({ actorId: meister1.actor.id, permission: 'actor.deactivate', ...inUnit(linieA) }),
      ],
    ];
    for (const [name, input] of cases) {
      const human = await asActor('human', meister1.actor.id, name, input(meister1.actor));
      const machine = await asActor('agent', agent.id, name, input(agent));
      expect(machine.status, name).toBe(human.status);
    }
    const statuses = await Promise.all(
      cases.map(([name, input]) => asActor('agent', agent.id, name, input(agent))),
    );
    // Task_08 (consent of the coordinating session): allowed hiring is a request now.
    expect(statuses.map((outcome) => outcome.status)).toEqual([
      'pending_approval',
      'denied',
      'denied',
      'denied',
    ]);
    // An agent cannot pass as a human (and the other way round).
    const disguised = await asActor('human', agent.id, 'actor.create', newActor(agent, linieA));
    expect(disguised).toEqual({ status: 'denied', reason: 'unknown_actor' });
  });
});

describe('tenant isolation of permissions', () => {
  it('neither shows nor changes the permissions of actors of another tenant', async () => {
    const a = await company();
    const b = await signUp(app);
    const foreign = `/api/actors/${a.meister1.actor.id}/permissions`;
    expect((await get(b.cookie, foreign)).status).toBe(404);
    expect(await post(b.cookie, foreign, { permission: 'audit.read', ...tenantWide })).toEqual({
      status: 422,
      body: { error: 'validation_failed', fields: { actorId: 'not_found' } },
    });
    const own = await post<{ actor: ActorView }>(
      b.cookie,
      '/api/actors',
      newActor(b.session.actor, a.halle1),
    );
    expect(own.body).toEqual({ error: 'validation_failed', fields: { orgUnitId: 'not_found' } });
    const agentOfB = (
      await post<{ actor: ActorView }>(b.cookie, '/api/actors', {
        kind: 'agent',
        displayName: 'Agent B',
        roleTitle: 'Helfer',
      })
    ).body.actor;
    expect(
      await post(b.cookie, `/api/actors/${agentOfB.id}/permissions`, {
        permission: 'audit.read',
        ...inUnit(a.halle1),
      }),
    ).toEqual({
      status: 422,
      body: { error: 'validation_failed', fields: { scopeId: 'not_found' } },
    });
  });
});
