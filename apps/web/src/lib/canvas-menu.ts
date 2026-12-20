/**
 * Task_39: entries of the context menu of the canvas (right click, long
 * press, context menu key, "Neu"). Pure: what is clicked and the rights of the
 * viewer decide; an entry without the right is never offered.
 */

export interface CanvasRights {
  createActor: boolean;
  createOrgUnit: boolean;
  manageRoles: boolean;
  createGoal: boolean;
}

export type MenuTarget =
  | { kind: 'canvas' }
  | { kind: 'company' }
  | {
      kind: 'actor';
      id: string;
      addBelow: boolean;
      move: boolean;
      deactivate: boolean;
      rights: boolean;
      /** Task_40: may attach a module view (always in the own view at least). */
      view?: boolean;
    }
  | { kind: 'goal'; id: string; open: boolean }
  | { kind: 'role'; id: string }
  | { kind: 'module'; id: string }
  /** Task_40: a module view attached to a person. */
  | { kind: 'view'; id: string; arrange: boolean };

export type MenuEntryId =
  | 'hire-human'
  | 'hire-agent'
  | 'goal'
  | 'role'
  | 'unit'
  | 'open'
  | 'add-below'
  | 'move'
  | 'deactivate'
  | 'rights'
  | 'sub-goal'
  | 'view'
  | 'access'
  | 'remove-view';

export interface MenuEntry {
  id: MenuEntryId;
}

export function canvasMenuEntries(target: MenuTarget, rights: CanvasRights): MenuEntry[] {
  const ids: MenuEntryId[] = [];
  const add = (id: MenuEntryId, when = true) => {
    if (when) ids.push(id);
  };
  switch (target.kind) {
    case 'canvas':
      add('hire-human', rights.createActor);
      add('hire-agent', rights.createActor);
      add('goal', rights.createGoal);
      add('role', rights.manageRoles);
      add('unit', rights.createOrgUnit);
      break;
    case 'actor':
      add('open');
      add('add-below', target.addBelow);
      add('move', target.move);
      add('deactivate', target.deactivate);
      add('rights', target.rights);
      add('view', target.view ?? false);
      break;
    case 'view':
      add('access');
      add('remove-view');
      break;
    case 'goal':
      add('open');
      add('sub-goal', target.open && rights.createGoal);
      break;
    default:
      add('open');
  }
  return ids.map((id) => ({ id }));
}

/** The entries whose label contains the text (case ignored); an empty text keeps all. */
export function filterMenu<E extends { label: string }>(entries: readonly E[], text: string): E[] {
  const needle = text.trim().toLocaleLowerCase('de');
  if (!needle) return [...entries];
  return entries.filter((entry) => entry.label.toLocaleLowerCase('de').includes(needle));
}
