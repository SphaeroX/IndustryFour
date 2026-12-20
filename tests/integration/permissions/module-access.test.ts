import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorPermissionsView,
  type ActorView,
  type OrgUnitView,
  type OwnPermissionsView,
  accessGrants,
  type RolesView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Task_34: access to modules by level, for a role and as a special right of one
// person, through the real interfaces. Every level still means single permissions.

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

const own = async (cookie: string) =>
  (await get<OwnPermissionsView>(cookie, '/api/session/permissions')).body.grants.map(
    (grant) => `${grant.permission}@${grant.scope.type === 'tenant' ? 'tenant' : grant.scope.id}`,
  );

async function company() {
  const firm = await signUp(app);
  const unit = async (name: string, parent?: OrgUnitView) =>
    (await post<OrgUnitView>(firm.cookie, '/api/org-units', { name, parentId: parent?.id })).body;
  const werk = await unit('Werk');
  const halle1 = await unit('Halle 1', werk);
  const halle2 = await unit('Halle 2', werk);
  const person = async (
    displayName: string,
    orgUnit: OrgUnitView | null,
    extra: Record<string, unknown> = {},
  ) => {
    const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName,
      roleTitle: 'Mitarbeiter',
      ...(orgUnit ? { orgUnitId: orgUnit.id } : {}),
      password: TEST_PASSWORD,
      ...extra,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return { actor: reply.body.actor, cookie: await login(reply.body.actor.email) };
  };
  const roles = async () => (await get<RolesView>(firm.cookie, '/api/roles')).body;
  return { firm, werk, halle1, halle2, person, roles };
}

const roleByCode = (view: RolesView, code: string) => view.roles.find((r) => r.code === code)!;

describe('access of a role to a module', () => {
  it('"Ansehen" of machines gives every actor of the role machine.read and nothing else', async () => {
    const { firm, halle1, person, roles } = await company();
    const mia = await person('Mia Wolf', halle1, { roleTemplate: 'employee' });
    const tom = await person('Tom Kern', halle1, { roleTemplate: 'employee' });
    const before = await own(mia.cookie);
    const employee = roleByCode(await roles(), 'employee');
    const reply = await post<RolesView>(firm.cookie, `/api/roles/${employee.id}/access`, {
      module: 'machines',
      level: 'view',
      scope: 'own_unit',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    for (const member of [mia, tom]) {
      const after = await own(member.cookie);
      expect(after.filter((grant) => !before.includes(grant))).toEqual([
        `machine.read@${halle1.id}`,
      ]);
    }
    const entries = roleByCode(reply.body, 'employee').entries;
    expect(entries).toContainEqual({ permission: 'machine.read', scope: 'own_unit' });
  });

  it('a higher level replaces the lower one; "Bearbeiten mit Freigabe" edits only with approval', async () => {
    const { firm, halle1, person, roles } = await company();
    const mia = await person('Mia Wolf', halle1, { roleTemplate: 'employee' });
    const employee = roleByCode(await roles(), 'employee');
    const url = `/api/roles/${employee.id}/access`;
    await post(firm.cookie, url, { module: 'machines', level: 'view', scope: 'tenant' });
    const reply = await post<RolesView>(firm.cookie, url, {
      module: 'machines',
      level: 'edit_approval',
      scope: 'own_unit',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    const view = await get<ActorPermissionsView>(
      firm.cookie,
      `/api/actors/${mia.actor.id}/permissions`,
    );
    const machines = view.body.grants
      .filter((grant) => grant.permission.startsWith('machine'))
      .map((grant) => ({
        permission: grant.permission,
        level: grant.level ?? 'full',
        scope: grant.scope,
      }))
      .sort((a, b) => a.permission.localeCompare(b.permission));
    expect(machines).toEqual(
      accessGrants('machines', 'edit_approval')
        .map((grant) => ({ ...grant, scope: { type: 'org_unit', id: halle1.id } }))
        .sort((a, b) => a.permission.localeCompare(b.permission)),
    );
    // "Kein Zugriff" takes every right of the module from the role again.
    const none = await post<RolesView>(firm.cookie, url, {
      module: 'machines',
      level: 'none',
      scope: 'own_unit',
    });
    expect(none.status).toBe(200);
    expect(
      roleByCode(none.body, 'employee').entries.some((e) => e.permission.startsWith('machine')),
    ).toBe(false);
  });

  it('writes one event with the module, the level, before and after', async () => {
    const { firm, roles } = await company();
    const employee = roleByCode(await roles(), 'employee');
    await post(firm.cookie, `/api/roles/${employee.id}/access`, {
      module: 'machines',
      level: 'view',
      scope: 'own_unit',
    });
    const event = (await eventsOf(firm.session.tenant.id)).find((e) => e.name === 'role.updated')!;
    expect(event.actor_id).toBe(firm.session.actor.id);
    expect(event.payload).toMatchObject({
      change: 'access',
      module: 'machines',
      level: 'view',
      after: expect.arrayContaining(['machine.read:own_unit']),
    });
  });

  it('the access of the CEO role cannot be changed', async () => {
    const { firm, roles } = await company();
    const ceo = roleByCode(await roles(), 'ceo');
    const reply = await post(firm.cookie, `/api/roles/${ceo.id}/access`, {
      module: 'machines',
      level: 'none',
      scope: 'tenant',
    });
    expect(reply.status).toBe(403);
  });

  it('without role.manage nobody changes the access of a role', async () => {
    const { halle1, person, roles } = await company();
    const jonas = await person('Jonas Krüger', halle1, { roleTemplate: 'foreman' });
    const employee = roleByCode(await roles(), 'employee');
    const reply = await post(jonas.cookie, `/api/roles/${employee.id}/access`, {
      module: 'machines',
      level: 'view',
      scope: 'own_unit',
    });
    expect(reply.status).toBe(403);
  });
});

describe('special access of one person to a module', () => {
  it('gives the rights of the level to this person only, and takes them again', async () => {
    const { firm, halle1, person } = await company();
    const mia = await person('Mia Wolf', halle1, { roleTemplate: 'employee' });
    const tom = await person('Tom Kern', halle1, { roleTemplate: 'employee' });
    const tomBefore = await own(tom.cookie);
    const reply = await post<RolesView>(firm.cookie, `/api/actors/${mia.actor.id}/access`, {
      module: 'stock',
      level: 'edit',
      scopeType: 'org_unit',
      scopeId: halle1.id,
      reason: 'Vertretung im Lager',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    expect(reply.body.specialGrants[mia.actor.id]!.map((g) => g.permission).sort()).toEqual(
      accessGrants('stock', 'edit')
        .map((g) => g.permission)
        .sort(),
    );
    expect(await own(mia.cookie)).toContain(`stock.move@${halle1.id}`);
    expect(await own(tom.cookie)).toEqual(tomBefore);
    const events = (await eventsOf(firm.session.tenant.id)).filter(
      (e) => e.name === 'permission.granted',
    );
    expect(events).toHaveLength(accessGrants('stock', 'edit').length);

    const none = await post<RolesView>(firm.cookie, `/api/actors/${mia.actor.id}/access`, {
      module: 'stock',
      level: 'none',
      scopeType: 'org_unit',
      scopeId: halle1.id,
    });
    expect(none.status).toBe(200);
    expect(none.body.specialGrants[mia.actor.id] ?? []).toEqual([]);
    expect((await own(mia.cookie)).some((grant) => grant.startsWith('stock.'))).toBe(false);
  });

  it('keeps the rights the person has from the role; they are not taken here', async () => {
    const { firm, halle1, person } = await company();
    const jonas = await person('Jonas Krüger', halle1, { roleTemplate: 'foreman' });
    // The foreman's role gives permission.read in his unit (module personnel, "Ansehen").
    const reply = await post<RolesView>(firm.cookie, `/api/actors/${jonas.actor.id}/access`, {
      module: 'personnel',
      level: 'none',
      scopeType: 'org_unit',
      scopeId: halle1.id,
    });
    expect(reply.status).toBe(422);
    expect(await own(jonas.cookie)).toContain(`permission.read@${halle1.id}`);
  });

  it('nobody gives by a line what he does not hold himself', async () => {
    const { firm, halle1, person, roles } = await company();
    // The foreman may give rights in his unit, but holds nothing of the stock.
    const jonas = await person('Jonas Krüger', halle1, { roleTemplate: 'foreman' });
    for (const permission of ['permission.grant', 'permission.revoke']) {
      const given = await post(firm.cookie, `/api/actors/${jonas.actor.id}/permissions`, {
        permission,
        scopeType: 'org_unit',
        scopeId: halle1.id,
      });
      expect(given.status).toBe(201);
    }
    const mia = await person('Mia Wolf', halle1, { roleTemplate: 'employee' });
    const reply = await post(jonas.cookie, `/api/actors/${mia.actor.id}/access`, {
      module: 'stock',
      level: 'view',
      scopeType: 'org_unit',
      scopeId: halle1.id,
    });
    expect(reply.status).toBe(403);
    expect(roleByCode(await roles(), 'employee')).toBeDefined();
  });

  it('another company sees neither the role nor the person', async () => {
    const a = await company();
    const b = await company();
    const mia = await a.person('Mia Wolf', a.halle1, { roleTemplate: 'employee' });
    const employee = roleByCode(await a.roles(), 'employee');
    const role = await post(b.firm.cookie, `/api/roles/${employee.id}/access`, {
      module: 'machines',
      level: 'view',
      scope: 'tenant',
    });
    expect(role.status).toBe(422);
    const actor = await post(b.firm.cookie, `/api/actors/${mia.actor.id}/access`, {
      module: 'machines',
      level: 'view',
      scopeType: 'tenant',
    });
    expect(actor.status).toBe(422);
    void withOwnerConnection;
  });
});
