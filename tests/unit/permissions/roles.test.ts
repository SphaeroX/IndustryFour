import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  checkPermission,
  checkRoleAssignment,
  checkRoleEdit,
  effectiveGrants,
  migrateActorGrants,
  resolveRole,
  roleEntriesOfTemplate,
  type Grant,
  type Holder,
  type RoleDefinition,
  type Scope,
  type UnitNode,
} from '@industryfour/core';

// Oracle: docs/research/Task_33-rollen-und-sonderrechte.md, section 9 (R-01 … R-17, M-01 … M-07).

const UNITS: UnitNode[] = [
  { id: 'werk', parentId: null },
  { id: 'halle1', parentId: 'werk' },
  { id: 'linieA', parentId: 'halle1' },
  { id: 'halle2', parentId: 'werk' },
  { id: 'verwaltung', parentId: null },
];
const unit = (id: string): Scope => ({ type: 'org_unit', id });
const TENANT: Scope = { type: 'tenant' };

const MEISTER: RoleDefinition = {
  isCeo: false,
  entries: [
    { permission: 'actor.create', scope: 'own_unit' },
    { permission: 'permission.read', scope: 'own_unit' },
    { permission: 'task.work', scope: 'own_unit' },
    { permission: 'message.send', scope: 'tenant', humansOnly: true },
  ],
};
const CEO: RoleDefinition = { isCeo: true, entries: [] };

function holderOf(
  id: string,
  role: RoleDefinition,
  place: { kind: 'human' | 'agent'; orgUnitId: string | null },
  special: Grant[] = [],
): Holder {
  return { id, active: true, grants: effectiveGrants(resolveRole(role, place), special) };
}

const allowed = (holder: Holder, permission: string, at: Scope) =>
  checkPermission(holder, permission, [at], UNITS).allowed;

describe('a role is linked, not copied (R-01 … R-07)', () => {
  const m1 = holderOf('m1', MEISTER, { kind: 'human', orgUnitId: 'halle1' });

  it('R-01/R-02: the role gives its rights in the own unit only', () => {
    expect(allowed(m1, 'actor.create', unit('halle1'))).toBe(true);
    expect(allowed(m1, 'actor.create', unit('linieA'))).toBe(true);
    expect(allowed(m1, 'actor.create', unit('halle2'))).toBe(false);
  });

  it('R-03/R-04: a change of the role holds at once for every actor of it', () => {
    const changed: RoleDefinition = {
      ...MEISTER,
      entries: [...MEISTER.entries, { permission: 'audit.read', scope: 'own_unit' }],
    };
    const a = holderOf('m1', changed, { kind: 'human', orgUnitId: 'halle1' });
    const b = holderOf('m2', changed, { kind: 'human', orgUnitId: 'halle2' });
    expect(allowed(a, 'audit.read', unit('halle1'))).toBe(true);
    expect(allowed(b, 'audit.read', unit('halle2'))).toBe(true);
    const a2 = holderOf('m1', MEISTER, { kind: 'human', orgUnitId: 'halle1' });
    expect(allowed(a2, 'audit.read', unit('halle1'))).toBe(false);
  });

  it('R-05/R-06: a special right stays when the role loses it, and holds for that actor only', () => {
    const special: Grant[] = [{ permission: 'audit.read', scope: unit('halle1') }];
    const a = holderOf('m1', MEISTER, { kind: 'human', orgUnitId: 'halle1' }, special);
    const b = holderOf('m2', MEISTER, { kind: 'human', orgUnitId: 'halle1' });
    expect(allowed(a, 'audit.read', unit('halle1'))).toBe(true);
    expect(allowed(b, 'audit.read', unit('halle1'))).toBe(false);
  });

  it('R-07: an agent never gets entries for humans only or reserved permissions', () => {
    const withReserved: RoleDefinition = {
      ...MEISTER,
      entries: [...MEISTER.entries, { permission: 'approval.decide', scope: 'tenant' }],
    };
    const a1 = holderOf('a1', withReserved, { kind: 'agent', orgUnitId: 'halle1' });
    expect(allowed(a1, 'message.send', TENANT)).toBe(false);
    expect(allowed(a1, 'approval.decide', TENANT)).toBe(false);
    expect(allowed(a1, 'task.work', unit('halle1'))).toBe(true);
  });

  it('marks where each right comes from', () => {
    const special: Grant[] = [{ permission: 'audit.read', scope: unit('halle1') }];
    const grants = effectiveGrants(
      resolveRole(MEISTER, { kind: 'human', orgUnitId: 'halle1' }),
      special,
    );
    expect(grants.find((g) => g.permission === 'audit.read')?.origin).toBe('special');
    expect(grants.find((g) => g.permission === 'task.work')?.origin).toBe('role');
  });
});

describe('the CEO role (R-09, R-10)', () => {
  it('gives every permission of the list for the whole company, also new ones', () => {
    const top = holderOf('top', CEO, { kind: 'human', orgUnitId: null });
    for (const permission of PERMISSIONS)
      expect(allowed(top, permission, unit('linieA'))).toBe(true);
    expect(allowed(top, 'task.dispatch', TENANT)).toBe(false);
    expect(allowed(top, 'tenant.create', TENANT)).toBe(false);
  });

  it('gives an agent nothing', () => {
    expect(resolveRole(CEO, { kind: 'agent', orgUnitId: null })).toEqual([]);
  });
});

describe('scopes follow the place (R-15, R-16)', () => {
  it('R-15: after a move the rights of the own unit hold in the new unit', () => {
    const moved = holderOf('m1', MEISTER, { kind: 'human', orgUnitId: 'halle2' });
    expect(allowed(moved, 'actor.create', unit('halle2'))).toBe(true);
    expect(allowed(moved, 'actor.create', unit('halle1'))).toBe(false);
  });

  it('R-16: without a unit the entries of the own unit drop out, never the whole company', () => {
    const loose = holderOf('x', MEISTER, { kind: 'human', orgUnitId: null });
    expect(allowed(loose, 'actor.create', unit('halle1'))).toBe(false);
    expect(allowed(loose, 'actor.create', TENANT)).toBe(false);
    expect(allowed(loose, 'message.send', TENANT)).toBe(true);
  });

  it('own_place is the own unit, without one the company level', () => {
    const role: RoleDefinition = {
      isCeo: false,
      entries: [{ permission: 'approval.decide', scope: 'own_place' }],
    };
    expect(resolveRole(role, { kind: 'human', orgUnitId: 'halle1' })[0]?.scope).toEqual(
      unit('halle1'),
    );
    expect(resolveRole(role, { kind: 'human', orgUnitId: null })[0]?.scope).toEqual(TENANT);
  });
});

describe('who may change a role (R-11 … R-13)', () => {
  const manager: Holder = {
    id: 'mgr',
    active: true,
    grants: [
      { permission: 'role.manage', scope: TENANT },
      { permission: 'task.work', scope: TENANT },
      { permission: 'audit.read', scope: unit('halle1') },
    ],
  };

  it('R-11: the fixed roles are never changed', () => {
    expect(
      checkRoleEdit({ actor: manager, roleFixed: true, permission: 'task.work', units: UNITS }),
    ).toEqual({ allowed: false, reason: 'role_fixed' });
  });

  it('R-12: without role.manage for the whole company: missing permission', () => {
    const lead: Holder = {
      id: 't1',
      active: true,
      grants: [{ permission: 'task.work', scope: TENANT }],
    };
    expect(
      checkRoleEdit({ actor: lead, roleFixed: false, permission: 'task.work', units: UNITS }),
    ).toEqual({ allowed: false, reason: 'missing_permission' });
  });

  it('R-13: only rights held fully for the whole company go into a role', () => {
    expect(
      checkRoleEdit({ actor: manager, roleFixed: false, permission: 'task.work', units: UNITS }),
    ).toEqual({ allowed: true });
    expect(
      checkRoleEdit({ actor: manager, roleFixed: false, permission: 'audit.read', units: UNITS }),
    ).toEqual({ allowed: false, reason: 'exceeds_own_permissions' });
    const approvalOnly: Holder = {
      ...manager,
      grants: [
        ...manager.grants,
        { permission: 'ledger.read', scope: TENANT, level: 'with_approval' },
      ],
    };
    expect(
      checkRoleEdit({
        actor: approvalOnly,
        roleFixed: false,
        permission: 'ledger.read',
        units: UNITS,
      }).allowed,
    ).toBe(false);
  });
});

describe('who may assign a role (R-14)', () => {
  const m1: Holder = {
    id: 'm1',
    active: true,
    grants: effectiveGrants(resolveRole(MEISTER, { kind: 'human', orgUnitId: 'halle1' }), [
      { permission: 'permission.grant', scope: unit('halle1') },
      { permission: 'permission.revoke', scope: unit('halle1') },
    ]),
  };
  const x = { id: 'x', location: unit('linieA'), isTop: false };
  const meisterOfX = resolveRole(MEISTER, { kind: 'human', orgUnitId: 'linieA' });

  it('allows a role whose rights the assigner holds himself', () => {
    expect(
      checkRoleAssignment({ actor: m1, target: x, before: [], after: meisterOfX, units: UNITS }),
    ).toEqual({ allowed: true });
  });

  it('refuses a role with rights the assigner lacks, also taking them away', () => {
    const more: Grant[] = [...meisterOfX, { permission: 'ledger.read', scope: TENANT }];
    expect(
      checkRoleAssignment({ actor: m1, target: x, before: [], after: more, units: UNITS }),
    ).toEqual({ allowed: false, reason: 'exceeds_own_permissions' });
    expect(
      checkRoleAssignment({ actor: m1, target: x, before: more, after: [], units: UNITS }),
    ).toEqual({ allowed: false, reason: 'exceeds_own_permissions' });
  });

  it('never for oneself, the top, or outside the own permission.grant', () => {
    expect(
      checkRoleAssignment({
        actor: m1,
        target: { id: 'm1', location: unit('halle1'), isTop: false },
        before: [],
        after: [],
        units: UNITS,
      }),
    ).toEqual({ allowed: false, reason: 'own_permissions' });
    expect(
      checkRoleAssignment({
        actor: m1,
        target: { id: 'top', location: TENANT, isTop: true },
        before: [],
        after: [],
        units: UNITS,
      }),
    ).toEqual({ allowed: false, reason: 'top_fixed' });
    expect(
      checkRoleAssignment({
        actor: m1,
        target: { id: 'y', location: unit('halle2'), isTop: false },
        before: [],
        after: [],
        units: UNITS,
      }),
    ).toEqual({ allowed: false, reason: 'out_of_scope' });
  });
});

describe('start roles come from the templates', () => {
  it('copies the entries of a template', () => {
    expect(roleEntriesOfTemplate('consultant')).toContainEqual({
      permission: 'audit.read',
      scope: 'tenant',
    });
    expect(roleEntriesOfTemplate('consultant')).toContainEqual({
      permission: 'message.send',
      scope: 'tenant',
      humansOnly: true,
    });
  });
});

describe('migration of an existing company (M-01 … M-07)', () => {
  const tpl = (code: string, orgUnitId: string | null, kind: 'human' | 'agent' = 'human') =>
    resolveRole({ isCeo: false, entries: roleEntriesOfTemplate(code) }, { kind, orgUnitId });

  it('M-01: the top gets the CEO role and keeps no rows', () => {
    const rows = tpl('ceo', null);
    expect(
      migrateActorGrants({ isTop: true, template: 'ceo', kind: 'human', orgUnitId: null, rows }),
    ).toEqual({ role: 'ceo', keep: [] });
  });

  it('M-02/M-03: exactly the template, or more: the template role, extras stay special', () => {
    const rows = tpl('foreman', 'halle1');
    expect(
      migrateActorGrants({
        isTop: false,
        template: 'foreman',
        kind: 'human',
        orgUnitId: 'halle1',
        rows,
      }),
    ).toEqual({ role: 'foreman', keep: [] });
    const extra: Grant = { permission: 'audit.read', scope: unit('halle1') };
    expect(
      migrateActorGrants({
        isTop: false,
        template: 'foreman',
        kind: 'human',
        orgUnitId: 'halle1',
        rows: [...rows, extra],
      }),
    ).toEqual({ role: 'foreman', keep: [extra] });
  });

  it('M-04/M-07: a missing or restricted template right: no role, every row stays', () => {
    const rows = tpl('foreman', 'halle1');
    const missing = rows.slice(1);
    expect(
      migrateActorGrants({
        isTop: false,
        template: 'foreman',
        kind: 'human',
        orgUnitId: 'halle1',
        rows: missing,
      }),
    ).toEqual({ role: 'none', keep: missing });
    const restricted = [{ ...rows[0]!, level: 'with_approval' as const }, ...rows.slice(1)];
    expect(
      migrateActorGrants({
        isTop: false,
        template: 'foreman',
        kind: 'human',
        orgUnitId: 'halle1',
        rows: restricted,
      }),
    ).toEqual({ role: 'none', keep: restricted });
  });

  it('M-05: an agent of a template with entries for humans only gets the role', () => {
    const rows = tpl('sales', null, 'agent');
    expect(
      migrateActorGrants({ isTop: false, template: 'sales', kind: 'agent', orgUnitId: null, rows }),
    ).toEqual({ role: 'sales', keep: [] });
  });

  it('M-06: without a template: no role, rows stay special', () => {
    const rows: Grant[] = [{ permission: 'task.work', scope: unit('halle1') }];
    expect(
      migrateActorGrants({
        isTop: false,
        template: null,
        kind: 'agent',
        orgUnitId: 'halle1',
        rows,
      }),
    ).toEqual({ role: 'none', keep: rows });
  });

  it('keeps the rights of every actor except the top', () => {
    const rows = [...tpl('teamLead', 'halle1'), { permission: 'ledger.read', scope: TENANT }];
    const result = migrateActorGrants({
      isTop: false,
      template: 'teamLead',
      kind: 'human',
      orgUnitId: 'halle1',
      rows,
    });
    const after = effectiveGrants(
      resolveRole(
        { isCeo: false, entries: roleEntriesOfTemplate(result.role) },
        { kind: 'human', orgUnitId: 'halle1' },
      ),
      result.keep,
    ).map((g) => `${g.permission}@${JSON.stringify(g.scope)}`);
    expect(new Set(after)).toEqual(
      new Set(rows.map((g) => `${g.permission}@${JSON.stringify(g.scope)}`)),
    );
  });
});
