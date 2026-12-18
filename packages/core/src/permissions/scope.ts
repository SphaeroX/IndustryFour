/**
 * Scope of a permission and location of what an action touches (Task_06,
 * docs/research/Task_06-rechtemodell.md, section 2). `tenant` is the whole
 * company as scope and the company level (no org unit) as location. An org unit
 * covers itself and every unit below it in the current tree, and since Task_16
 * the projects of these units (when the tree lists them, `withProjects`).
 * Machines and projects (Task_21, Task_16) cover exactly themselves; a unit
 * covers the machines that hang below it in the tree (Task_21).
 */
export const SCOPE_TYPES = ['tenant', 'org_unit', 'machine', 'project'] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];

export type Scope = { type: 'tenant' } | { type: 'org_unit' | 'machine' | 'project'; id: string };

/** An org unit with its parent; the tree is always read fresh, never stored per grant. */
export interface UnitNode {
  id: string;
  parentId: string | null;
}

/** Whether `id` is `unitId` or lies below it. Stops after as many steps as there are units. */
export function isUnitWithin(units: readonly UnitNode[], unitId: string, id: string): boolean {
  const parents = new Map(units.map((unit) => [unit.id, unit.parentId]));
  let current: string | null | undefined = id;
  for (let step = 0; current && step <= units.length; step++) {
    if (current === unitId) return true;
    current = parents.get(current);
  }
  return false;
}

/** Whether a permission with this scope applies at this location. */
export function covers(units: readonly UnitNode[], scope: Scope, location: Scope): boolean {
  if (scope.type === 'tenant') return true;
  if (location.type === 'tenant') return false;
  if (scope.type === 'org_unit') {
    // Task_16: a project hangs below its unit in the tree (`withProjects`);
    // Task_21: so does a machine (`withMachines`).
    return isUnitWithin(units, scope.id, location.id);
  }
  return scope.type === location.type && scope.id === location.id;
}

/** Whether scope `outer` is at least as large as scope `inner` (delegation rule). */
export function encloses(units: readonly UnitNode[], outer: Scope, inner: Scope): boolean {
  return covers(units, outer, inner);
}

export function sameScope(a: Scope, b: Scope): boolean {
  return scopeKey(a) === scopeKey(b);
}

/** Stable text form: `tenant` or `<type>:<id>`. */
export function scopeKey(scope: Scope): string {
  return scope.type === 'tenant' ? 'tenant' : `${scope.type}:${scope.id}`;
}

/** Location of an actor or a unit reference: its org unit, the company level without one. */
export function unitLocation(orgUnitId: string | null | undefined): Scope {
  return orgUnitId ? { type: 'org_unit', id: orgUnitId } : { type: 'tenant' };
}
