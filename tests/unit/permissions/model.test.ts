import { describe, expect, it } from 'vitest';
import {
  checkDelegation,
  checkPermission,
  covers,
  encloses,
  isPermissionName,
  PERMISSION_NAME_PATTERN,
  PERMISSIONS,
  resolveRoleTemplate,
  ROLE_TEMPLATE_CODES,
  ROLE_TEMPLATES,
  scopeKey,
  type UnitNode,
} from '@industryfour/core';

const tree: UnitNode[] = [
  { id: 'werk', parentId: null },
  { id: 'halle', parentId: 'werk' },
  { id: 'linie', parentId: 'halle' },
];

describe('permissions', () => {
  it('names every permission like an action: object and verb', () => {
    for (const permission of PERMISSIONS) expect(permission).toMatch(PERMISSION_NAME_PATTERN);
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
    expect(isPermissionName('actor.create')).toBe(true);
    expect(isPermissionName('order.place')).toBe(false);
  });
});

describe('scopes', () => {
  it('lets a unit cover itself and everything below, never the company or its parent', () => {
    const halle = { type: 'org_unit', id: 'halle' } as const;
    expect(covers(tree, halle, { type: 'org_unit', id: 'linie' })).toBe(true);
    expect(covers(tree, halle, halle)).toBe(true);
    expect(covers(tree, halle, { type: 'org_unit', id: 'werk' })).toBe(false);
    expect(covers(tree, halle, { type: 'tenant' })).toBe(false);
    expect(covers(tree, { type: 'tenant' }, { type: 'org_unit', id: 'linie' })).toBe(true);
  });

  it('keeps machine and project scopes to exactly themselves', () => {
    const press = { type: 'machine', id: 'presse-1' } as const;
    expect(covers(tree, press, press)).toBe(true);
    expect(covers(tree, press, { type: 'machine', id: 'presse-2' })).toBe(false);
    expect(covers(tree, press, { type: 'project', id: 'presse-1' })).toBe(false);
    expect(encloses(tree, { type: 'tenant' }, press)).toBe(true);
    expect(encloses(tree, { type: 'org_unit', id: 'werk' }, press)).toBe(false);
  });

  it('stops on a broken tree with a cycle instead of running forever', () => {
    const broken: UnitNode[] = [
      { id: 'a', parentId: 'b' },
      { id: 'b', parentId: 'a' },
    ];
    expect(covers(broken, { type: 'org_unit', id: 'c' }, { type: 'org_unit', id: 'a' })).toBe(
      false,
    );
  });

  it('writes a scope as a stable key', () => {
    expect(scopeKey({ type: 'tenant' })).toBe('tenant');
    expect(scopeKey({ type: 'org_unit', id: 'halle' })).toBe('org_unit:halle');
  });
});

describe('reasons of a refusal', () => {
  const meister = {
    id: 'm',
    active: true,
    grants: [{ permission: 'actor.create', scope: { type: 'org_unit', id: 'halle' } as const }],
  };

  it('tells a missing permission from one outside its scope and from an inactive actor', () => {
    expect(checkPermission(meister, 'actor.move', [], tree)).toEqual({
      allowed: false,
      reason: 'missing_permission',
    });
    expect(checkPermission(meister, 'actor.create', [{ type: 'tenant' }], tree)).toEqual({
      allowed: false,
      reason: 'out_of_scope',
    });
    expect(checkPermission({ ...meister, active: false }, 'actor.create', [], tree)).toEqual({
      allowed: false,
      reason: 'inactive_actor',
    });
  });

  it('refuses changes of the own permissions and taking anything from the top', () => {
    const boss = {
      id: 'boss',
      active: true,
      grants: PERMISSIONS.map((permission) => ({ permission, scope: { type: 'tenant' } as const })),
    };
    const grant = { permission: 'actor.create', scope: { type: 'tenant' } as const };
    expect(
      checkDelegation({
        mode: 'grant',
        actor: boss,
        target: { id: 'boss', location: { type: 'tenant' }, isTop: true },
        grant,
        units: tree,
      }),
    ).toEqual({ allowed: false, reason: 'own_permissions' });
    expect(
      checkDelegation({
        mode: 'revoke',
        actor: boss,
        target: { id: 'other', location: { type: 'tenant' }, isTop: true },
        grant,
        units: tree,
      }),
    ).toEqual({ allowed: false, reason: 'top_fixed' });
  });
});

describe('role templates', () => {
  it('cover the roles of the concept and contain known permissions only', () => {
    expect(Object.keys(ROLE_TEMPLATES).sort()).toEqual(
      [
        'accounting',
        'ceo',
        'consultant',
        'employee',
        'foreman',
        'hr',
        'maintenance',
        'manager',
        'marketing',
        'processEngineer',
        'projectManager',
        'sales',
        'teamLead',
      ].sort(),
    );
    for (const entries of Object.values(ROLE_TEMPLATES)) {
      for (const entry of entries) expect(isPermissionName(entry.permission)).toBe(true);
    }
  });

  it('give the CEO every permission for the whole company', () => {
    const resolved = resolveRoleTemplate('ceo', null);
    expect(resolved.ok && resolved.grants.map((grant) => grant.permission).sort()).toEqual(
      [...PERMISSIONS].sort(),
    );
    expect(resolved.ok && resolved.grants.every((grant) => grant.scope.type === 'tenant')).toBe(
      true,
    );
  });

  it('give every template the chat in the scope the template has anyway', () => {
    // Decision of the coordinating session for the user, 09.12.2026 (concept 5.3):
    // everybody may ask the company knowledge; the search returns only what the
    // asker may read, so the permission opens no further content.
    for (const [code, entries] of Object.entries(ROLE_TEMPLATES)) {
      const chat = entries.filter((entry) => entry.permission === 'knowledge.search');
      expect(chat, code).toHaveLength(1);
      // Messages for humans are company-wide in every template (decided 09.12.2026).
      const own = entries.filter((entry) => entry.permission !== 'message.send');
      const scopes = new Set(own.map((entry) => entry.scope));
      expect(scopes.size, code).toBe(1);
      expect(chat[0]!.scope, code).toBe(own[0]!.scope);
    }
  });

  it('let every human write messages across the company; agents keep their template', () => {
    // Decision of the coordinating session for the user, 09.12.2026 (concept 5.1:
    // every actor has an address): humans write to superiors and colleagues of
    // other units. Agents get it only where their template already had it.
    for (const code of ROLE_TEMPLATE_CODES) {
      const human = resolveRoleTemplate(code, 'halle');
      const sends = human.ok ? human.grants.filter((g) => g.permission === 'message.send') : [];
      expect(sends, code).toEqual([{ permission: 'message.send', scope: { type: 'tenant' } }]);
      const agent = resolveRoleTemplate(code, 'halle', 'agent');
      const agentSends = agent.ok
        ? agent.grants.filter((g) => g.permission === 'message.send')
        : [];
      expect(agentSends, code).toHaveLength(code === 'ceo' ? 1 : 0);
    }
  });

  it('bind unit-scoped templates to the unit of the new actor, which they require', () => {
    expect(resolveRoleTemplate('foreman', 'halle')).toEqual({
      ok: true,
      grants: [
        { permission: 'actor.create', scope: { type: 'org_unit', id: 'halle' } },
        { permission: 'actor.move', scope: { type: 'org_unit', id: 'halle' } },
        { permission: 'permission.read', scope: { type: 'org_unit', id: 'halle' } },
        // Task_08 (approved by the coordinating session): own tasks at the own place.
        { permission: 'task.work', scope: { type: 'org_unit', id: 'halle' } },
        // Chat for every template (decided for the user, 09.12.2026).
        { permission: 'knowledge.search', scope: { type: 'org_unit', id: 'halle' } },
        // Messages across the company for humans (decided for the user, 09.12.2026).
        { permission: 'message.send', scope: { type: 'tenant' } },
      ],
    });
    expect(resolveRoleTemplate('foreman', null)).toEqual({ ok: false, code: 'required' });
    expect(resolveRoleTemplate('employee', null)).toEqual({
      ok: true,
      grants: [
        { permission: 'task.work', scope: { type: 'tenant' } },
        { permission: 'knowledge.search', scope: { type: 'tenant' } },
        { permission: 'message.send', scope: { type: 'tenant' } },
      ],
    });
    expect(resolveRoleTemplate('nobody', null)).toEqual({ ok: false, code: 'invalid_format' });
  });
});
