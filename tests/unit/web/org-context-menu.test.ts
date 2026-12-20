import { describe, expect, it } from 'vitest';
import { canvasMenuEntries, filterMenu } from '../../../apps/web/src/lib/canvas-menu.ts';

// Task_39: the entries of the context menu of the canvas depend on what is
// clicked and on the rights of the viewer; nothing without a right.

const ALL = {
  createActor: true,
  createOrgUnit: true,
  manageRoles: true,
  createGoal: true,
};
const NONE = { createActor: false, createOrgUnit: false, manageRoles: false, createGoal: false };

describe('menu on the empty canvas', () => {
  it('the CEO may create everything there', () => {
    expect(canvasMenuEntries({ kind: 'canvas' }, ALL).map((entry) => entry.id)).toEqual([
      'hire-human',
      'hire-agent',
      'goal',
      'role',
      'unit',
    ]);
  });

  it('without rights to create there is nothing to create', () => {
    expect(canvasMenuEntries({ kind: 'canvas' }, NONE)).toEqual([]);
  });

  it('only the entries of the rights held', () => {
    const ids = canvasMenuEntries({ kind: 'canvas' }, { ...NONE, createGoal: true }).map(
      (entry) => entry.id,
    );
    expect(ids).toEqual(['goal']);
  });
});

describe('menu on a node', () => {
  it('a position: open, fill below, move, deactivate, rights as allowed', () => {
    const ids = (may: Partial<Record<'addBelow' | 'move' | 'deactivate' | 'rights', boolean>>) =>
      canvasMenuEntries(
        {
          kind: 'actor',
          id: 'a1',
          addBelow: false,
          move: false,
          deactivate: false,
          rights: false,
          ...may,
        },
        ALL,
      ).map((entry) => entry.id);
    expect(ids({})).toEqual(['open']);
    expect(ids({ addBelow: true, move: true, deactivate: true, rights: true })).toEqual([
      'open',
      'add-below',
      'move',
      'deactivate',
      'rights',
    ]);
  });

  it('a goal: a sub-goal only while it is open and with the right', () => {
    const ids = (open: boolean, rights = ALL) =>
      canvasMenuEntries({ kind: 'goal', id: 'g1', open }, rights).map((entry) => entry.id);
    expect(ids(true)).toEqual(['open', 'sub-goal']);
    expect(ids(false)).toEqual(['open']);
    expect(ids(true, NONE)).toEqual(['open']);
  });

  it('company, role and module: open', () => {
    for (const target of [
      { kind: 'company' as const },
      { kind: 'role' as const, id: 'r1' },
      { kind: 'module' as const, id: 'tasks' },
    ]) {
      expect(canvasMenuEntries(target, ALL).map((entry) => entry.id)).toEqual(['open']);
    }
  });
});

describe('Task_40: module views', () => {
  it('a position offers "Modul-Ansicht anhängen" when allowed', () => {
    const ids = canvasMenuEntries(
      {
        kind: 'actor',
        id: 'a1',
        addBelow: false,
        move: false,
        deactivate: false,
        rights: false,
        view: true,
      },
      NONE,
    ).map((entry) => entry.id);
    expect(ids).toEqual(['open', 'view']);
  });

  it('a view offers its access and removing it', () => {
    expect(
      canvasMenuEntries({ kind: 'view', id: 'a1.tasks', arrange: true }, NONE).map(
        (entry) => entry.id,
      ),
    ).toEqual(['access', 'remove-view']);
  });
});

describe('search in the menu', () => {
  it('keeps the entries whose label contains the text, case ignored', () => {
    const entries = [
      { id: 'goal', label: 'Neues Ziel' },
      { id: 'role', label: 'Neue Rolle' },
    ];
    expect(filterMenu(entries, 'ziel').map((entry) => entry.id)).toEqual(['goal']);
    expect(filterMenu(entries, '  ')).toEqual(entries);
    expect(filterMenu(entries, 'xyz')).toEqual([]);
  });
});
