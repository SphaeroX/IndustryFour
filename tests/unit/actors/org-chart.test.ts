import { describe, expect, it } from 'vitest';
import {
  buildOrgTree,
  checkDeactivate,
  checkMove,
  checkSupervisor,
  type OrgMember,
} from '@industryfour/core';

/**
 * Petra (human, top)
 * ├─ Jonas (human)
 * │  └─ Instandhalter (agent)
 * │     └─ Helfer (agent)
 * ├─ Einkauf (agent)
 * └─ Alt (human, deactivated)
 */
function company(): OrgMember[] {
  return [
    { id: 'petra', kind: 'human', status: 'active', supervisorId: null },
    { id: 'jonas', kind: 'human', status: 'active', supervisorId: 'petra' },
    { id: 'instandhalter', kind: 'agent', status: 'active', supervisorId: 'jonas' },
    { id: 'helfer', kind: 'agent', status: 'active', supervisorId: 'instandhalter' },
    { id: 'einkauf', kind: 'agent', status: 'active', supervisorId: 'petra' },
    { id: 'alt', kind: 'human', status: 'deactivated', supervisorId: 'petra' },
  ];
}

describe('supervisor of a new actor', () => {
  it('must exist and be active', () => {
    expect(checkSupervisor(company(), 'jonas')).toBeNull();
    expect(checkSupervisor(company(), 'einkauf')).toBeNull();
    expect(checkSupervisor(company(), 'unbekannt')).toBe('not_found');
    expect(checkSupervisor(company(), 'alt')).toBe('inactive');
  });
});

describe('moving an actor', () => {
  it('allows a new supervisor elsewhere in the tree', () => {
    expect(checkMove(company(), 'instandhalter', 'einkauf')).toBeNull();
    expect(checkMove(company(), 'einkauf', 'helfer')).toBeNull();
  });

  it('rejects moving an actor below itself or one of its subordinates', () => {
    expect(checkMove(company(), 'jonas', 'jonas')).toEqual({
      field: 'supervisorId',
      code: 'creates_cycle',
    });
    expect(checkMove(company(), 'jonas', 'instandhalter')).toEqual({
      field: 'supervisorId',
      code: 'creates_cycle',
    });
    expect(checkMove(company(), 'jonas', 'helfer')).toEqual({
      field: 'supervisorId',
      code: 'creates_cycle',
    });
  });

  it('keeps the human top in place: it cannot be put below an agent', () => {
    expect(checkMove(company(), 'petra', 'einkauf')).toEqual({
      field: 'actorId',
      code: 'top_fixed',
    });
  });

  it('rejects unknown or deactivated actors and supervisors', () => {
    expect(checkMove(company(), 'unbekannt', 'petra')).toEqual({
      field: 'actorId',
      code: 'not_found',
    });
    expect(checkMove(company(), 'alt', 'jonas')).toEqual({ field: 'actorId', code: 'inactive' });
    expect(checkMove(company(), 'einkauf', 'alt')).toEqual({
      field: 'supervisorId',
      code: 'inactive',
    });
  });
});

describe('deactivating an actor', () => {
  it('hands the subordinates to the supervisor of the deactivated actor', () => {
    expect(checkDeactivate(company(), 'instandhalter')).toEqual({
      ok: true,
      successorId: 'jonas',
      subordinateIds: ['helfer'],
    });
    expect(checkDeactivate(company(), 'jonas')).toEqual({
      ok: true,
      successorId: 'petra',
      subordinateIds: ['instandhalter'],
    });
  });

  it('never deactivates the human top, so an active human always remains', () => {
    expect(checkDeactivate(company(), 'petra')).toEqual({ ok: false, code: 'top_fixed' });
  });

  it('rejects unknown and already deactivated actors', () => {
    expect(checkDeactivate(company(), 'unbekannt')).toEqual({ ok: false, code: 'not_found' });
    expect(checkDeactivate(company(), 'alt')).toEqual({ ok: false, code: 'inactive' });
  });
});

describe('org tree', () => {
  it('nests the active actors below their supervisors, in the given order', () => {
    const tree = buildOrgTree(company(), { depth: 10 });
    expect(tree?.id).toBe('petra');
    expect(tree?.children?.map((node) => node.id)).toEqual(['jonas', 'einkauf']);
    expect(tree?.children?.[0]?.children?.[0]?.children?.[0]?.id).toBe('helfer');
  });

  it('cuts the tree at a depth and keeps the number of hidden children (load later)', () => {
    const tree = buildOrgTree(company(), { depth: 2 });
    const jonas = tree?.children?.[0];
    expect(jonas?.childCount).toBe(1);
    expect(jonas?.children).toBeNull();
    expect(tree?.childCount).toBe(2);
  });

  it('starts at any actor to load a collapsed branch', () => {
    const branch = buildOrgTree(company(), { rootId: 'jonas', depth: 2 });
    expect(branch?.id).toBe('jonas');
    expect(branch?.children?.map((node) => node.id)).toEqual(['instandhalter']);
    expect(branch?.children?.[0]?.children).toBeNull();
    expect(buildOrgTree(company(), { rootId: 'alt', depth: 2 })).toBeNull();
  });
});
