import { describe, expect, it } from 'vitest';
import {
  checkDelegation,
  checkPermission,
  checkPermissionLevel,
  checkTemplate,
  type Holder,
  type UnitNode,
} from '@industryfour/core';

// Permission level "only with approval" (Task_08): the actor may start the
// action, but it runs only after a human approved it. Such a permission is
// never passed on to others (delegation counts full permissions only).

const units: UnitNode[] = [
  { id: 'werk', parentId: null },
  { id: 'halle', parentId: 'werk' },
];
const halle = { type: 'org_unit' as const, id: 'halle' };

const holder = (grants: Holder['grants']): Holder => ({ id: 'me', active: true, grants });

describe('permission level', () => {
  it('a full permission runs directly', () => {
    const me = holder([{ permission: 'actor.create', scope: { type: 'tenant' } }]);
    expect(checkPermissionLevel(me, 'actor.create', [halle], units)).toEqual({
      allowed: true,
      withApproval: false,
    });
  });

  it('a permission "only with approval" allows the request, marked for approval', () => {
    const me = holder([
      { permission: 'actor.create', scope: { type: 'tenant' }, level: 'with_approval' },
    ]);
    expect(checkPermissionLevel(me, 'actor.create', [halle], units)).toEqual({
      allowed: true,
      withApproval: true,
    });
    // Buttons and the plain check still see that the actor may start it.
    expect(checkPermission(me, 'actor.create', [halle], units)).toEqual({ allowed: true });
  });

  it('a full permission wins over one with approval where both cover the place', () => {
    const me = holder([
      { permission: 'actor.create', scope: { type: 'tenant' }, level: 'with_approval' },
      { permission: 'actor.create', scope: halle },
    ]);
    expect(checkPermissionLevel(me, 'actor.create', [halle], units)).toEqual({
      allowed: true,
      withApproval: false,
    });
    expect(
      checkPermissionLevel(me, 'actor.create', [{ type: 'org_unit', id: 'werk' }], units),
    ).toEqual({ allowed: true, withApproval: true });
  });

  it('without any permission: refused as before', () => {
    expect(checkPermissionLevel(holder([]), 'actor.create', [halle], units)).toEqual({
      allowed: false,
      reason: 'missing_permission',
    });
  });

  it('a permission with approval is never passed on, neither single nor in a template', () => {
    const me = holder([
      { permission: 'permission.grant', scope: { type: 'tenant' } },
      { permission: 'actor.create', scope: { type: 'tenant' }, level: 'with_approval' },
    ]);
    expect(
      checkDelegation({
        mode: 'grant',
        actor: me,
        target: { id: 'other', location: halle, isTop: false },
        grant: { permission: 'actor.create', scope: halle },
        units,
      }),
    ).toEqual({ allowed: false, reason: 'exceeds_own_permissions' });
    expect(checkTemplate(me, [{ permission: 'actor.create', scope: halle }], units)).toEqual({
      allowed: false,
      reason: 'exceeds_own_permissions',
    });
  });
});
