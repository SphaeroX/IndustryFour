import {
  checkPermission,
  holdsAtLeast,
  type Grant,
  type Holder,
  type PermissionDecision,
  type PermissionLevel,
} from './check.ts';
import { BASE_CHAT_PERMISSION, withoutBaseChat } from '../chat/base-chat.ts';
import { HUMAN_ONLY_PERMISSIONS, PERMISSIONS } from './permissions.ts';
import { ROLE_TEMPLATES, type RoleTemplateCode } from './role-templates.ts';
import { sameScope, type Scope, type UnitNode } from './scope.ts';

/**
 * Roles (Task_33, docs/research/Task_33-rollen-und-sonderrechte.md): every
 * actor has exactly one role, linked, not copied. The rights of an actor are
 * the entries of its role, resolved at its current place on every check, plus
 * its special rights (stored grants). Special rights only add.
 */

export const ROLE_SCOPE_MODES = ['tenant', 'own_unit', 'own_place'] as const;
export type RoleScopeMode = (typeof ROLE_SCOPE_MODES)[number];

export interface RoleEntry {
  permission: string;
  scope: RoleScopeMode;
  /** Only "full" is stored for the start roles; missing means full. */
  level?: PermissionLevel;
  /** Given to humans only; agents of the role do not get it. */
  humansOnly?: boolean;
}

export interface RoleDefinition {
  /** The CEO role: every permission of the list for the whole company, fixed. */
  isCeo: boolean;
  entries: readonly RoleEntry[];
}

/** Code of the CEO role and of the empty role "Ohne Rolle". Both are fixed. */
export const CEO_ROLE_CODE = 'ceo';
export const NO_ROLE_CODE = 'none';
export const FIXED_ROLE_CODES = [CEO_ROLE_CODE, NO_ROLE_CODE] as const;

export type GrantOrigin = 'role' | 'special';
export interface OriginGrant extends Grant {
  origin: GrantOrigin;
}

export interface RolePlace {
  kind: 'human' | 'agent';
  orgUnitId: string | null;
}

const reserved = new Set<string>(HUMAN_ONLY_PERMISSIONS);

/** The grants a role gives an actor at this place (never stored). */
export function resolveRole(role: RoleDefinition, place: RolePlace): Grant[] {
  if (role.isCeo) {
    if (place.kind !== 'human') return [];
    return PERMISSIONS.map((permission) => ({ permission, scope: { type: 'tenant' } }));
  }
  const grants: Grant[] = [];
  for (const entry of role.entries) {
    if (place.kind === 'agent' && (entry.humansOnly || reserved.has(entry.permission))) continue;
    let scope: Scope;
    if (entry.scope === 'tenant') scope = { type: 'tenant' };
    else if (place.orgUnitId) scope = { type: 'org_unit', id: place.orgUnitId };
    else if (entry.scope === 'own_place') scope = { type: 'tenant' };
    // own_unit without a unit: the entry drops out, never widened to the company.
    else continue;
    grants.push({
      permission: entry.permission,
      scope,
      ...(entry.level === 'with_approval' ? { level: entry.level } : {}),
    });
  }
  // Task_35: the base chat belongs to every role at the own place, never taken.
  if (!grants.some((grant) => grant.permission === BASE_CHAT_PERMISSION)) {
    grants.push({
      permission: BASE_CHAT_PERMISSION,
      scope: place.orgUnitId ? { type: 'org_unit', id: place.orgUnitId } : { type: 'tenant' },
    });
  }
  return grants;
}

/** Rights of the role and special rights together, each marked with its origin. */
export function effectiveGrants<S extends Grant>(
  roleGrants: readonly Grant[],
  special: readonly S[],
): (OriginGrant & Partial<Omit<S, keyof Grant>>)[] {
  return [
    ...roleGrants.map((grant) => ({ ...grant, origin: 'role' as const })),
    ...special.map((grant) => ({ ...grant, origin: 'special' as const })),
  ] as (OriginGrant & Partial<Omit<S, keyof Grant>>)[];
}

/** Whether the role gives exactly this permission in exactly this scope, fully. */
export function roleGives(roleGrants: readonly Grant[], grant: Grant): boolean {
  return roleGrants.some(
    (own) =>
      own.permission === grant.permission &&
      sameScope(own.scope, grant.scope) &&
      (own.level ?? 'full') === 'full',
  );
}

/** The entries of a start role made from a template (empty for unknown codes). */
export function roleEntriesOfTemplate(code: string): RoleEntry[] {
  if (!Object.hasOwn(ROLE_TEMPLATES, code)) return [];
  const seen = new Set<string>();
  const entries: RoleEntry[] = [];
  for (const entry of ROLE_TEMPLATES[code as RoleTemplateCode]) {
    const key = `${entry.permission}|${entry.scope}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      permission: entry.permission,
      scope: entry.scope,
      ...(entry.humansOnly ? { humansOnly: true } : {}),
    });
  }
  return entries;
}

const ALLOWED: PermissionDecision = { allowed: true };

export interface RoleEditRequest {
  actor: Holder;
  roleFixed: boolean;
  /** The permission added to or removed from the role. */
  permission: string;
  units: readonly UnitNode[];
}

/**
 * Adding or removing an entry of a role: `role.manage` for the whole company,
 * and the permission itself held fully for the whole company (a role acts on
 * actors everywhere, also on future ones). The CEO role and "Ohne Rolle" are fixed.
 */
export function checkRoleEdit(request: RoleEditRequest): PermissionDecision {
  const { actor, units } = request;
  if (request.roleFixed) return { allowed: false, reason: 'role_fixed' };
  const own = checkPermission(actor, 'role.manage', [{ type: 'tenant' }], units);
  if (!own.allowed) return own;
  return holdsAtLeast(actor, { permission: request.permission, scope: { type: 'tenant' } }, units)
    ? ALLOWED
    : { allowed: false, reason: 'exceeds_own_permissions' };
}

export interface RoleAssignmentRequest {
  actor: Holder;
  target: { id: string; location: Scope; isTop: boolean };
  /** Resolved grants of the old and of the new role at the target's place. */
  before: readonly Grant[];
  after: readonly Grant[];
  units: readonly UnitNode[];
}

/**
 * Assigning a role is giving and taking at once: `permission.grant` and
 * `permission.revoke` at the target, and every right of the old and the new
 * role held by the assigner himself. Never oneself, never the top.
 */
export function checkRoleAssignment(request: RoleAssignmentRequest): PermissionDecision {
  const { actor, target, units } = request;
  if (!actor.active) return { allowed: false, reason: 'inactive_actor' };
  if (target.id === actor.id) return { allowed: false, reason: 'own_permissions' };
  if (target.isTop) return { allowed: false, reason: 'top_fixed' };
  for (const needed of ['permission.grant', 'permission.revoke']) {
    const own = checkPermission(actor, needed, [target.location], units);
    if (!own.allowed) return own;
  }
  const all = withoutBaseChat([...request.before, ...request.after]);
  return all.every((grant) => holdsAtLeast(actor, grant, units))
    ? ALLOWED
    : { allowed: false, reason: 'exceeds_own_permissions' };
}

export interface MigrationInput {
  isTop: boolean;
  template: string | null;
  kind: 'human' | 'agent';
  orgUnitId: string | null;
  rows: readonly Grant[];
}

/**
 * Migration of an existing actor (research, section 6): the top gets the CEO
 * role; an actor holding every right its template gives today gets that role
 * and keeps the rest as special rights; everybody else gets "Ohne Rolle" and
 * keeps all rows. Rights never change, except for the top.
 */
export function migrateActorGrants(input: MigrationInput): { role: string; keep: Grant[] } {
  if (input.isTop) return { role: CEO_ROLE_CODE, keep: [] };
  const code = input.template;
  if (!code || !Object.hasOwn(ROLE_TEMPLATES, code) || code === CEO_ROLE_CODE) {
    return { role: NO_ROLE_CODE, keep: [...input.rows] };
  }
  const given = resolveRole(
    { isCeo: false, entries: roleEntriesOfTemplate(code) },
    { kind: input.kind, orgUnitId: input.orgUnitId },
  );
  const covered = given.every((grant) => roleGives(input.rows, grant));
  if (!covered) return { role: NO_ROLE_CODE, keep: [...input.rows] };
  return {
    role: code,
    keep: input.rows.filter((row) => !roleGives(given, row) || (row.level ?? 'full') !== 'full'),
  };
}
