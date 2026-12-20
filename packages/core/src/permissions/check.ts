import { covers, encloses, sameScope, type Scope, type UnitNode } from './scope.ts';

/**
 * The permission check of the rights model (Task_06), one pure function for
 * humans and agents alike. Formulas and the decision table that the tests use
 * as oracle: docs/research/Task_06-rechtemodell.md.
 */

export interface Grant {
  permission: string;
  scope: Scope;
  /**
   * Task_08: `with_approval` means the actor may start the action, but it runs
   * only after a human approved it. Missing means the full permission.
   */
  level?: PermissionLevel;
}

/** Level of a held permission (Task_08). */
export const PERMISSION_LEVELS = ['full', 'with_approval'] as const;
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];

const isFull = (grant: Grant) => (grant.level ?? 'full') === 'full';

/** An actor as the check sees it: its id, whether it is active, its grants. */
export interface Holder {
  id: string;
  active: boolean;
  grants: readonly Grant[];
}

export type DenialReason =
  | 'inactive_actor'
  | 'missing_permission'
  | 'out_of_scope'
  | 'exceeds_own_permissions'
  | 'own_permissions'
  | 'top_fixed'
  /** Task_33: the CEO role and "Ohne Rolle" are never changed or assigned. */
  | 'role_fixed';

export type PermissionDecision = { allowed: true } | { allowed: false; reason: DenialReason };

const ALLOWED: PermissionDecision = { allowed: true };
const deny = (reason: DenialReason): PermissionDecision => ({ allowed: false, reason });

/**
 * Allowed when the actor is active and, for every location the action touches,
 * holds the permission with a scope covering it. Without locations: whether the
 * actor holds the permission anywhere at all (to show a button).
 */
export function checkPermission(
  actor: Holder,
  permission: string,
  locations: readonly Scope[],
  units: readonly UnitNode[],
): PermissionDecision {
  if (!actor.active) return deny('inactive_actor');
  const scopes = actor.grants
    .filter((grant) => grant.permission === permission)
    .map((grant) => grant.scope);
  if (scopes.length === 0) return deny('missing_permission');
  const coveredEverywhere = locations.every((location) =>
    scopes.some((scope) => covers(units, scope, location)),
  );
  return coveredEverywhere ? ALLOWED : deny('out_of_scope');
}

/**
 * Like `checkPermission`, and tells whether the action needs an approval because
 * the covering permissions are held only "with approval" (Task_08). A full
 * permission covering every place wins.
 */
export function checkPermissionLevel(
  actor: Holder,
  permission: string,
  locations: readonly Scope[],
  units: readonly UnitNode[],
): { allowed: true; withApproval: boolean } | { allowed: false; reason: DenialReason } {
  const any = checkPermission(actor, permission, locations, units);
  if (!any.allowed) return any;
  const full = checkPermission(
    { ...actor, grants: actor.grants.filter(isFull) },
    permission,
    locations,
    units,
  );
  return { allowed: true, withApproval: !full.allowed };
}

/**
 * Whether the actor holds the permission fully with a scope at least as large as
 * `scope`. A permission "only with approval" is never passed on.
 */
export function holdsAtLeast(actor: Holder, grant: Grant, units: readonly UnitNode[]): boolean {
  return actor.grants.some(
    (own) =>
      isFull(own) && own.permission === grant.permission && encloses(units, own.scope, grant.scope),
  );
}

export interface DelegationRequest {
  mode: 'grant' | 'revoke';
  actor: Holder;
  target: { id: string; location: Scope; isTop: boolean };
  grant: Grant;
  units: readonly UnitNode[];
}

/**
 * Delegation rule (concept, principle 5): nobody gives (or takes) a permission
 * he does not hold himself in the same or a larger scope, only to actors in the
 * scope of his own `permission.grant` (`permission.revoke`), never to himself,
 * and nothing is taken from the top of the org chart.
 */
export function checkDelegation(request: DelegationRequest): PermissionDecision {
  const { actor, target, grant, units } = request;
  if (target.id === actor.id) return deny('own_permissions');
  if (request.mode === 'revoke' && target.isTop) return deny('top_fixed');
  const needed = request.mode === 'grant' ? 'permission.grant' : 'permission.revoke';
  const own = checkPermission(actor, needed, [target.location], units);
  if (!own.allowed) return own;
  return holdsAtLeast(actor, grant, units) ? ALLOWED : deny('exceeds_own_permissions');
}

/** A role template given to a new actor is a grant of all its permissions at once. */
export function checkTemplate(
  actor: Holder,
  grants: readonly Grant[],
  units: readonly UnitNode[],
): PermissionDecision {
  if (!actor.active) return deny('inactive_actor');
  return grants.every((grant) => holdsAtLeast(actor, grant, units))
    ? ALLOWED
    : deny('exceeds_own_permissions');
}

/** Whether the grant list already contains exactly this permission and scope. */
export function hasGrant(grants: readonly Grant[], grant: Grant): boolean {
  return grants.some(
    (own) => own.permission === grant.permission && sameScope(own.scope, grant.scope),
  );
}
