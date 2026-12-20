import { describe, expect, it } from 'vitest';
import type { OwnPermissionsView, RoleView } from '@industryfour/core';
import { assignableRoles, roleLabelKey } from '../../../apps/web/src/lib/rights.ts';

// Task_33: "Stelle besetzen" offers the roles whose rights the viewer holds himself.

const units = [
  { id: 'h1', name: 'Halle 1', parentId: null },
  { id: 'h2', name: 'Halle 2', parentId: null },
];
const role = (over: Partial<RoleView>): RoleView => ({
  id: 'r',
  code: null,
  name: 'Rolle',
  isCeo: false,
  fixed: false,
  entries: [],
  memberIds: [],
  ...over,
});
const roles: RoleView[] = [
  role({ id: 'ceo', code: 'ceo', name: null, isCeo: true, fixed: true }),
  role({ id: 'none', code: 'none', name: null, fixed: true }),
  role({ id: 'work', name: 'Werker', entries: [{ permission: 'task.work', scope: 'own_unit' }] }),
  role({ id: 'read', name: 'Leser', entries: [{ permission: 'audit.read', scope: 'tenant' }] }),
];
const own: OwnPermissionsView = {
  grants: [{ permission: 'task.work', scope: { type: 'org_unit', id: 'h1' } }],
};

describe('roles for a new position', () => {
  it('offers roles whose rights the viewer holds at that place, never CEO or "Ohne Rolle"', () => {
    expect(assignableRoles(own, 'me', roles, 'h1', units).map((r) => r.id)).toEqual(['work']);
    expect(assignableRoles(own, 'me', roles, 'h2', units)).toEqual([]);
  });

  it('a role with rights of the own unit needs a unit', () => {
    const all: OwnPermissionsView = {
      grants: [{ permission: 'task.work', scope: { type: 'tenant' } }],
    };
    expect(assignableRoles(all, 'me', roles, null, units).map((r) => r.id)).toEqual([]);
  });

  it('names start roles by their template, own roles by their name', () => {
    expect(roleLabelKey(roles[2]!)).toEqual({ name: 'Werker' });
    expect(roleLabelKey(role({ code: 'foreman', name: null }))).toEqual({
      key: 'roleTitle.foreman',
    });
    expect(roleLabelKey(roles[1]!)).toEqual({ key: 'roles.none' });
  });
});
