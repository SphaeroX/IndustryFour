import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  PERMISSIONS,
  type ActorPermissionsView,
  type ActorView,
  type OrgUnitView,
  type OwnPermissionsView,
  type RolesView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Roles as linked rights and special rights on top (Task_33), through the real
// interfaces. Oracle: docs/research/Task_33-rollen-und-sonderrechte.md, sections 6 and 9.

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

describe('roles of a company', () => {
  it('every company starts with the template roles, the CEO role and "Ohne Rolle"', async () => {
    const { firm, roles } = await company();
    const view = await roles();
    expect(view.mayManage).toBe(true);
    const codes = view.roles.map((role) => role.code);
    expect(codes).toEqual(expect.arrayContaining(['ceo', 'none', 'teamLead', 'foreman', 'hr']));
    const ceo = roleByCode(view, 'ceo');
    expect(ceo).toMatchObject({ isCeo: true, fixed: true, memberIds: [firm.session.actor.id] });
    expect(roleByCode(view, 'none')).toMatchObject({ fixed: true, entries: [] });
    expect(roleByCode(view, 'teamLead').fixed).toBe(false);
  });

  it('the top holds every permission of the list through the CEO role', async () => {
    const { firm } = await company();
    const grants = await own(firm.cookie);
    for (const permission of PERMISSIONS) expect(grants).toContain(`${permission}@tenant`);
    const view = await get<ActorPermissionsView>(
      firm.cookie,
      `/api/actors/${firm.session.actor.id}/permissions`,
    );
    expect(view.body.role).toMatchObject({ code: 'ceo', isCeo: true });
    expect(view.body.grants.every((grant) => grant.origin === 'role' && !grant.revocable)).toBe(
      true,
    );
  });

  it('roles of company A are not visible to company B', async () => {
    const a = await company();
    const b = await company();
    const roleOfA = (
      await post<RolesView>(a.firm.cookie, '/api/roles', { name: 'Schichtleitung' })
    ).body.roles.find((role) => role.name === 'Schichtleitung')!;
    const seenByB = await b.roles();
    expect(seenByB.roles.map((role) => role.id)).not.toContain(roleOfA.id);
    const touch = await post(b.firm.cookie, `/api/roles/${roleOfA.id}/entries`, {
      change: 'add',
      permission: 'task.work',
      scope: 'own_unit',
    });
    expect(touch.status).toBe(422);
    const assign = await post(b.firm.cookie, `/api/actors/${b.firm.session.actor.id}/role`, {
      roleId: roleOfA.id,
    });
    expect(assign.status).not.toBe(200);
  });
});

describe('a role is linked: changes hold at once for all its actors', () => {
  it('creates a role, assigns two actors, adds and removes a right', async () => {
    const { firm, halle1, halle2, person } = await company();
    const created = await post<RolesView>(firm.cookie, '/api/roles', {
      name: 'Teamleitung Montage',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const role = created.body.roles.find((r) => r.name === 'Teamleitung Montage')!;
    expect(role).toMatchObject({ code: null, fixed: false, entries: [], memberIds: [] });

    const a = await person('Anna Acker', halle1);
    const b = await person('Bert Bauer', halle2);
    for (const actor of [a, b]) {
      const reply = await post<ActorPermissionsView>(
        firm.cookie,
        `/api/actors/${actor.actor.id}/role`,
        { roleId: role.id },
      );
      expect(reply.status, JSON.stringify(reply.body)).toBe(200);
      expect(reply.body.role?.id).toBe(role.id);
    }

    const added = await post<RolesView>(firm.cookie, `/api/roles/${role.id}/entries`, {
      change: 'add',
      permission: 'audit.read',
      scope: 'own_unit',
    });
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    expect(added.body.roles.find((r) => r.id === role.id)?.memberIds.sort()).toEqual(
      [a.actor.id, b.actor.id].sort(),
    );
    // Task_35 (changed under the user's mandate of 20.12.2026): every role carries the base
    // chat at the own place ("Ein genereller Chat ist immer als basic vorhanden für jeden").
    expect(await own(a.cookie)).toEqual([
      `audit.read@${halle1.id}`,
      `knowledge.search@${halle1.id}`,
    ]);
    expect(await own(b.cookie)).toEqual([
      `audit.read@${halle2.id}`,
      `knowledge.search@${halle2.id}`,
    ]);

    // A special right for Anna only, then the role loses the right: Anna keeps hers.
    const special = await post<ActorPermissionsView>(
      firm.cookie,
      `/api/actors/${a.actor.id}/permissions`,
      { permission: 'task.read', scopeType: 'org_unit', scopeId: halle1.id, reason: 'Vertretung' },
    );
    expect(special.status).toBe(201);
    expect(special.body.grants.find((g) => g.permission === 'task.read')).toMatchObject({
      origin: 'special',
      reason: 'Vertretung',
      grantedBy: { id: firm.session.actor.id },
      revocable: true,
    });
    expect(await own(b.cookie)).not.toContain(`task.read@${halle1.id}`);

    const removed = await post(firm.cookie, `/api/roles/${role.id}/entries`, {
      change: 'remove',
      permission: 'audit.read',
      scope: 'own_unit',
    });
    expect(removed.status).toBe(200);
    // Task_35 (changed under the user's mandate of 20.12.2026): the base chat stays.
    expect(await own(a.cookie)).toEqual([
      `knowledge.search@${halle1.id}`,
      `task.read@${halle1.id}`,
    ]);
    expect(await own(b.cookie)).toEqual([`knowledge.search@${halle2.id}`]);

    const events = await eventsOf(firm.session.tenant.id);
    const names = events.map((event) => event.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'role.created',
        'actor.role_assigned',
        'role.updated',
        'permission.granted',
      ]),
    );
    const updates = events.filter((event) => event.name === 'role.updated');
    expect(updates.map((event) => [event.payload.change, event.payload.affected])).toEqual([
      ['add', 2],
      ['remove', 2],
    ]);
    for (const event of events.filter((e) => e.name.startsWith('role.'))) {
      expect(event.actor_id).toBe(firm.session.actor.id);
    }
  });

  it('a right of the role is not taken at the actor, only in the role', async () => {
    const { firm, halle1, person } = await company();
    const meister = await person('Mia Meister', halle1, { roleTemplate: 'foreman' });
    const reply = await post<{ fields: Record<string, string> }>(
      firm.cookie,
      `/api/actors/${meister.actor.id}/permissions/revoke`,
      { permission: 'actor.create', scopeType: 'org_unit', scopeId: halle1.id },
    );
    expect(reply.status).toBe(422);
    expect(reply.body.fields).toEqual({ permission: 'from_role' });
    const view = await get<ActorPermissionsView>(
      firm.cookie,
      `/api/actors/${meister.actor.id}/permissions`,
    );
    expect(view.body.role?.code).toBe('foreman');
    expect(view.body.grants.find((g) => g.permission === 'actor.create')).toMatchObject({
      origin: 'role',
      revocable: false,
    });
  });

  it('rights of the own unit follow the actor to its new unit', async () => {
    const { firm, halle1, halle2, person } = await company();
    const meister = await person('Mia Meister', halle1, { roleTemplate: 'foreman' });
    expect(await own(meister.cookie)).toContain(`actor.create@${halle1.id}`);
    const moved = await post(firm.cookie, `/api/actors/${meister.actor.id}/move`, {
      orgUnitId: halle2.id,
    });
    expect(moved.status).toBe(200);
    const after = await own(meister.cookie);
    expect(after).toContain(`actor.create@${halle2.id}`);
    expect(after).not.toContain(`actor.create@${halle1.id}`);
  });
});

describe('fixed roles and the delegation rule', () => {
  it('the CEO role is never changed or given to anybody else', async () => {
    const { firm, halle1, person, roles } = await company();
    const ceo = roleByCode(await roles(), 'ceo');
    const change = await post(firm.cookie, `/api/roles/${ceo.id}/entries`, {
      change: 'remove',
      permission: 'audit.read',
      scope: 'tenant',
    });
    expect(change.status).toBe(403);
    const x = await person('Xaver', halle1);
    const give = await post(firm.cookie, `/api/actors/${x.actor.id}/role`, { roleId: ceo.id });
    expect(give.status).toBe(403);
    const create = await post(firm.cookie, '/api/actors', {
      displayName: 'Zweiter Chef',
      roleTitle: 'Chef',
      password: TEST_PASSWORD,
      roleId: ceo.id,
    });
    expect(create.status).toBe(422);
    const none = roleByCode(await roles(), 'none');
    const top = await post(firm.cookie, `/api/actors/${firm.session.actor.id}/role`, {
      roleId: none.id,
    });
    expect(top.status).toBe(403);
  });

  it('without role.manage nobody changes a role; only rights held for the whole company go in', async () => {
    const { firm, halle1, person, roles } = await company();
    const lead = await person('Theo Teamleiter', halle1, { roleTemplate: 'teamLead' });
    const foreman = roleByCode(await roles(), 'foreman');
    const refused = await post(lead.cookie, `/api/roles/${foreman.id}/entries`, {
      change: 'add',
      permission: 'task.work',
      scope: 'own_unit',
    });
    expect(refused.status).toBe(403);
    expect((await get<RolesView>(lead.cookie, '/api/roles')).body).toMatchObject({
      mayManage: false,
      addable: [],
    });
    // role.manage for the whole company, but audit.read only in Halle 1.
    const manager = await person('Rita Rollen', halle1);
    for (const grant of [
      { permission: 'role.manage', scopeType: 'tenant' },
      { permission: 'audit.read', scopeType: 'org_unit', scopeId: halle1.id },
    ]) {
      expect(
        (await post(firm.cookie, `/api/actors/${manager.actor.id}/permissions`, grant)).status,
      ).toBe(201);
    }
    const tooMuch = await post(manager.cookie, `/api/roles/${foreman.id}/entries`, {
      change: 'add',
      permission: 'audit.read',
      scope: 'own_unit',
    });
    expect(tooMuch.status).toBe(403);
    const view = (await get<RolesView>(manager.cookie, '/api/roles')).body;
    expect(view.mayManage).toBe(true);
    expect(view.addable).toEqual(['role.manage']);
  });

  it('a role is assigned only by somebody holding all of its rights', async () => {
    const { firm, halle1, person, roles } = await company();
    const meister = await person('Mia Meister', halle1, { roleTemplate: 'foreman' });
    for (const permission of ['permission.grant', 'permission.revoke']) {
      expect(
        (
          await post(firm.cookie, `/api/actors/${meister.actor.id}/permissions`, {
            permission,
            scopeType: 'org_unit',
            scopeId: halle1.id,
          })
        ).status,
      ).toBe(201);
    }
    const x = await person('Xaver', halle1);
    const view = await roles();
    const foreman = roleByCode(view, 'foreman');
    const manager = roleByCode(view, 'manager');
    const options = await get<ActorPermissionsView>(
      meister.cookie,
      `/api/actors/${x.actor.id}/permissions`,
    );
    expect(options.body.assignableRoleIds).toContain(foreman.id);
    expect(options.body.assignableRoleIds).not.toContain(manager.id);
    expect(
      (await post(meister.cookie, `/api/actors/${x.actor.id}/role`, { roleId: manager.id })).status,
    ).toBe(403);
    const allowed = await post<ActorPermissionsView>(
      meister.cookie,
      `/api/actors/${x.actor.id}/role`,
      { roleId: foreman.id },
    );
    expect(allowed.status, JSON.stringify(allowed.body)).toBe(200);
    expect(await own(x.cookie)).toContain(`actor.create@${halle1.id}`);
  });

  it('an agent gets no right for humans only, neither through its role nor as a special right', async () => {
    const { firm, halle1, roles } = await company();
    const sales = roleByCode(await roles(), 'sales');
    expect(sales.entries).toContainEqual({
      permission: 'message.send',
      scope: 'tenant',
      humansOnly: true,
    });
    const agent = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      kind: 'agent',
      displayName: 'Vertriebsagent',
      roleTitle: 'Vertrieb',
      orgUnitId: halle1.id,
      roleId: sales.id,
    });
    expect(agent.status, JSON.stringify(agent.body)).toBe(201);
    const view = await get<ActorPermissionsView>(
      firm.cookie,
      `/api/actors/${agent.body.actor.id}/permissions`,
    );
    expect(view.body.grants.map((g) => g.permission)).not.toContain('message.send');
    const decide = await post(firm.cookie, `/api/actors/${agent.body.actor.id}/permissions`, {
      permission: 'approval.decide',
      scopeType: 'tenant',
    });
    expect(decide.status).toBe(422);
  });
});

describe('migration of existing companies (section 6)', () => {
  it('turns copied template rows into role and special rights without changing any right', async () => {
    const { firm, halle1, person } = await company();
    const exact = await person('Exakt', halle1);
    const extra = await person('Mehr', halle1);
    const missing = await person('Weniger', halle1);
    const helper = await person('Ohne Vorlage', halle1);
    const tenantId = firm.session.tenant.id;
    const foremanRows = [
      'actor.create',
      'actor.move',
      'permission.read',
      'task.work',
      'knowledge.search',
    ];
    await withOwnerConnection(async (client) => {
      const template = await client.query<{ permission: string; scope_mode: string }>(
        `select p.permission, p.scope_mode from role_permissions p
         join roles r on r.id = p.role_id where r.tenant_id = $1 and r.code = 'foreman'`,
        [tenantId],
      );
      expect(template.rows.map((row) => row.permission).sort()).toEqual(
        [...foremanRows, 'message.send'].sort(),
      );
      // The state before Task_33: no role, the template copied into rows.
      const rowsOf = (actorId: string, list: { permission: string; scope_mode: string }[]) =>
        list.map((row) =>
          client.query(
            `insert into actor_permissions (id, tenant_id, actor_id, permission, scope_type, scope_id, granted_at)
             values (gen_random_uuid(), $1, $2, $3, $4, $5, now())`,
            [
              tenantId,
              actorId,
              row.permission,
              row.scope_mode === 'tenant' ? 'tenant' : 'org_unit',
              row.scope_mode === 'tenant' ? null : halle1.id,
            ],
          ),
        );
      for (const [who, list] of [
        [exact.actor.id, template.rows],
        [extra.actor.id, [...template.rows, { permission: 'audit.read', scope_mode: 'own_unit' }]],
        [missing.actor.id, template.rows.filter((row) => row.permission !== 'actor.create')],
        [helper.actor.id, [{ permission: 'task.work', scope_mode: 'own_unit' }]],
      ] as const) {
        await Promise.all(rowsOf(who, [...list]));
      }
      await client.query(
        `update actors set role_id = null, role_template = case when id = $2 then null else 'foreman' end
         where tenant_id = $1 and id = any($3)`,
        [
          tenantId,
          helper.actor.id,
          [exact.actor.id, extra.actor.id, missing.actor.id, helper.actor.id],
        ],
      );
    });
    const before = {
      exact: await own(exact.cookie),
      extra: await own(extra.cookie),
      missing: await own(missing.cookie),
      helper: await own(helper.cookie),
    };
    await withOwnerConnection((client) =>
      client.query('select app_assign_roles_0030($1)', [tenantId]),
    );
    const roleOf = async (id: string) =>
      (await get<ActorPermissionsView>(firm.cookie, `/api/actors/${id}/permissions`)).body;
    expect((await roleOf(exact.actor.id)).role?.code).toBe('foreman');
    expect((await roleOf(exact.actor.id)).grants.every((g) => g.origin === 'role')).toBe(true);
    const extraView = await roleOf(extra.actor.id);
    expect(extraView.role?.code).toBe('foreman');
    expect(extraView.grants.filter((g) => g.origin === 'special').map((g) => g.permission)).toEqual(
      ['audit.read'],
    );
    expect((await roleOf(missing.actor.id)).role?.code).toBe('none');
    expect((await roleOf(helper.actor.id)).role?.code).toBe('none');
    // Task_35 (changed under the user's mandate of 20.12.2026): every role carries the base
    // chat at the own place ("Ein genereller Chat ist immer als basic vorhanden für jeden").
    // The base chat is the one right a position may gain here (and the role may now give
    // what a copied row gave twice); every other right stays.
    const withBase = (list: string[], unit: string) =>
      [...new Set([...list, `knowledge.search@${unit}`])].sort();
    expect({
      exact: withBase(await own(exact.cookie), halle1.id),
      extra: withBase(await own(extra.cookie), halle1.id),
      missing: withBase(await own(missing.cookie), halle1.id),
      helper: withBase(await own(helper.cookie), halle1.id),
    }).toEqual({
      exact: withBase(before.exact, halle1.id),
      extra: withBase(before.extra, halle1.id),
      missing: withBase(before.missing, halle1.id),
      helper: withBase(before.helper, halle1.id),
    });
  });
});
