import { describe, expect, it } from 'vitest';
import type { RolesView, RoleView } from '@industryfour/core';
import {
  accessLines,
  moduleHolders,
  roleAccess,
  specialAccess,
} from '../../../apps/web/src/lib/module-access.ts';

// Task_34: which lines the canvas draws between roles, people and modules, and
// who holds a module. Oracle: the module catalog in packages/core.

function role(partial: Partial<RoleView> & { id: string }): RoleView {
  return {
    code: null,
    name: partial.id,
    isCeo: false,
    fixed: false,
    entries: [],
    memberIds: [],
    ...partial,
  };
}

const ceo = role({ id: 'ceo', code: 'ceo', isCeo: true, fixed: true, memberIds: ['petra'] });
const worker = role({
  id: 'worker',
  memberIds: ['mia', 'tom'],
  entries: [
    { permission: 'machine.read', scope: 'own_unit' },
    { permission: 'task.work', scope: 'own_place' },
  ],
});
const view: RolesView = {
  roles: [ceo, worker],
  mayManage: true,
  addable: [],
  specials: { mia: 1 },
  specialGrants: { mia: [{ permission: 'stock.read', scope: { type: 'org_unit', id: 'h1' } }] },
};

describe('roleAccess', () => {
  it('names the level and the scope of a role on a module', () => {
    expect(roleAccess(worker, 'machines')).toEqual({ level: 'view', scope: 'own_unit' });
    expect(roleAccess(worker, 'stock')).toEqual({ level: 'none', scope: null });
    expect(roleAccess(worker, 'tasks')).toEqual({ level: 'custom', scope: 'own_place' });
  });
  it('gives the CEO role everything, fixed', () => {
    expect(roleAccess(ceo, 'ledger')).toEqual({ level: 'all', scope: 'tenant' });
  });
});

describe('specialAccess', () => {
  it('names the level of the special rights of a person', () => {
    expect(specialAccess(view.specialGrants.mia!, 'stock')).toEqual({
      level: 'view',
      scope: { type: 'org_unit', id: 'h1' },
    });
    expect(specialAccess(view.specialGrants.mia!, 'machines').level).toBe('none');
  });
});

describe('accessLines', () => {
  it('draws only the lines of the selection by default', () => {
    expect(accessLines(view, { roleId: 'worker' }, false)).toEqual([
      // In the order of the module column.
      { from: { kind: 'role', id: 'worker' }, module: 'tasks', level: 'custom', fixed: false },
      { from: { kind: 'role', id: 'worker' }, module: 'machines', level: 'view', fixed: false },
    ]);
    expect(accessLines(view, {}, false)).toEqual([]);
  });
  it('draws the special lines of a chosen person', () => {
    expect(accessLines(view, { actorId: 'mia' }, false)).toEqual([
      { from: { kind: 'actor', id: 'mia' }, module: 'stock', level: 'view', fixed: false },
    ]);
  });
  it('draws a fixed line from the CEO role to every module', () => {
    const lines = accessLines(view, { roleId: 'ceo' }, false);
    expect(lines).toHaveLength(9);
    expect(lines.every((line) => line.fixed && line.level === 'all')).toBe(true);
  });
  it('draws every access with "Alle Zugriffe", the CEO lines left out', () => {
    const lines = accessLines(view, {}, true);
    expect(lines.map((line) => `${line.from.id}>${line.module}`)).toEqual([
      'worker>tasks',
      'worker>machines',
      'mia>stock',
    ]);
  });
  it('draws the holders of a chosen module', () => {
    expect(accessLines(view, { module: 'stock' }, false).map((l) => l.from.id)).toEqual(['mia']);
  });
});

describe('moduleHolders', () => {
  it('lists roles and special rights apart', () => {
    expect(moduleHolders(view, 'machines')).toEqual({
      roles: [
        { roleId: 'ceo', level: 'all', scope: 'tenant', fixed: true },
        { roleId: 'worker', level: 'view', scope: 'own_unit', fixed: false },
      ],
      specials: [],
    });
    expect(moduleHolders(view, 'stock').specials).toEqual([
      { actorId: 'mia', level: 'view', scope: { type: 'org_unit', id: 'h1' } },
    ]);
  });
});
