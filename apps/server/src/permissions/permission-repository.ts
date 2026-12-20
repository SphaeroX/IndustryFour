import { and, asc, eq } from 'drizzle-orm';
import {
  NO_ROLE_CODE,
  resolveRole,
  ROLE_TEMPLATE_CODES,
  unitLocation,
  type EventActor,
  type Grant,
  type GrantOrigin,
  type Holder,
  type RoleDefinition,
  type RoleEntry,
  type Scope,
  type UnitNode,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actorPermissions, actors, orgUnits, rolePermissions, roles } from '../db/schema.ts';

/**
 * A grant of an actor with its origin (Task_33): from its role (resolved at its
 * place, never stored) or a special right (stored, with giver, time and reason).
 */
export interface StoredGrant extends Grant {
  origin: GrantOrigin;
  grantedBy: string | null;
  grantedAt: Date;
  reason: string | null;
}

export interface RoleRecord extends RoleDefinition {
  id: string;
  code: string | null;
  name: string | null;
  createdAt: Date;
  entries: RoleEntry[];
}

/** The roles of the company with their entries, start roles first. */
export async function listRoles(scope: TenantScope): Promise<RoleRecord[]> {
  const rows = await scope.tx
    .select()
    .from(roles)
    .where(eq(roles.tenantId, scope.tenantId))
    .orderBy(asc(roles.createdAt), asc(roles.code), asc(roles.name));
  const entries = await scope.tx
    .select()
    .from(rolePermissions)
    .where(eq(rolePermissions.tenantId, scope.tenantId))
    .orderBy(asc(rolePermissions.permission), asc(rolePermissions.scopeMode));
  // CEO first, then the start roles in the order of the templates, own roles, "Ohne Rolle" last.
  const rank = (code: string | null) =>
    code === 'ceo'
      ? -1
      : code === NO_ROLE_CODE
        ? 1000
        : code
          ? ROLE_TEMPLATE_CODES.indexOf(code as never)
          : 500;
  rows.sort((a, b) => rank(a.code) - rank(b.code));
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    isCeo: row.isCeo,
    createdAt: row.createdAt,
    entries: entries
      .filter((entry) => entry.roleId === row.id)
      .map((entry) => ({
        permission: entry.permission,
        scope: entry.scopeMode,
        ...(entry.level === 'with_approval' ? { level: entry.level } : {}),
        ...(entry.humansOnly ? { humansOnly: true } : {}),
      })),
  }));
}

/** One role of the company (null: unknown id or another company's). */
export async function findRole(scope: TenantScope, id: string): Promise<RoleRecord | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await listRoles(scope)).find((role) => role.id === id.toLowerCase()) ?? null;
}

/** A start role by its code ('ceo', 'none' or a template code). */
export async function findRoleByCode(scope: TenantScope, code: string): Promise<RoleRecord | null> {
  return (await listRoles(scope)).find((role) => role.code === code) ?? null;
}

const EMPTY_ROLE: RoleDefinition = { isCeo: false, entries: [] };

/** The special rights of an actor (stored rows), ordered by permission and time. */
export async function listSpecialGrants(
  scope: TenantScope,
  actorId: string,
): Promise<StoredGrant[]> {
  const rows = await scope.tx
    .select({
      permission: actorPermissions.permission,
      scopeType: actorPermissions.scopeType,
      scopeId: actorPermissions.scopeId,
      grantedBy: actorPermissions.grantedBy,
      grantedAt: actorPermissions.grantedAt,
      level: actorPermissions.level,
      reason: actorPermissions.reason,
    })
    .from(actorPermissions)
    .where(
      and(eq(actorPermissions.tenantId, scope.tenantId), eq(actorPermissions.actorId, actorId)),
    )
    .orderBy(asc(actorPermissions.permission), asc(actorPermissions.grantedAt));
  return rows.map((row) => ({
    permission: row.permission,
    scope: scopeOfRow(row),
    origin: 'special' as const,
    grantedBy: row.grantedBy,
    grantedAt: row.grantedAt,
    reason: row.reason,
    // Task_08: only marked when restricted, a full permission carries no level.
    ...(row.level === 'with_approval' ? { level: row.level } : {}),
  }));
}

/** Role of an actor and the grants it gives at the actor's current place. */
export async function roleGrantsOf(
  scope: TenantScope,
  actorId: string,
): Promise<{ role: RoleRecord | null; grants: Grant[] }> {
  const [row] = await scope.tx
    .select({ kind: actors.kind, orgUnitId: actors.orgUnitId, roleId: actors.roleId })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, actorId)));
  if (!row) return { role: null, grants: [] };
  const role = row.roleId ? await findRole(scope, row.roleId) : null;
  return {
    role,
    grants: resolveRole(role ?? EMPTY_ROLE, { kind: row.kind, orgUnitId: row.orgUnitId }),
  };
}

export function scopeOfRow(row: { scopeType: Scope['type']; scopeId: string | null }): Scope {
  return row.scopeType === 'tenant' || !row.scopeId
    ? { type: 'tenant' }
    : { type: row.scopeType, id: row.scopeId };
}

/**
 * All rights of an actor (Task_33): the rights of its role, resolved at its
 * current place, then its special rights. The single source of grants for every
 * check (no role check anywhere else).
 */
export async function listGrants(scope: TenantScope, actorId: string): Promise<StoredGrant[]> {
  const { role, grants } = await roleGrantsOf(scope, actorId);
  const fromRole: StoredGrant[] = grants.map((grant) => ({
    ...grant,
    origin: 'role',
    grantedBy: null,
    grantedAt: role?.createdAt ?? new Date(0),
    reason: null,
  }));
  return [...fromRole, ...(await listSpecialGrants(scope, actorId))];
}

/**
 * The grants of one permission for every actor of the company (lists of who
 * may decide, work, clarify): role and special rights together.
 */
export async function listTenantGrants(
  scope: TenantScope,
  permission: string,
): Promise<Map<string, Grant[]>> {
  const people = await scope.tx
    .select({
      id: actors.id,
      kind: actors.kind,
      orgUnitId: actors.orgUnitId,
      roleId: actors.roleId,
    })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));
  const allRoles = new Map((await listRoles(scope)).map((role) => [role.id, role]));
  const special = await scope.tx
    .select()
    .from(actorPermissions)
    .where(
      and(
        eq(actorPermissions.tenantId, scope.tenantId),
        eq(actorPermissions.permission, permission),
      ),
    );
  const result = new Map<string, Grant[]>();
  for (const person of people) {
    const role = (person.roleId && allRoles.get(person.roleId)) || EMPTY_ROLE;
    const grants: Grant[] = resolveRole(role, person).filter(
      (grant) => grant.permission === permission,
    );
    for (const row of special) {
      if (row.actorId !== person.id) continue;
      grants.push({
        permission: row.permission,
        scope: scopeOfRow(row),
        ...(row.level === 'with_approval' ? { level: row.level } : {}),
      });
    }
    if (grants.length > 0) result.set(person.id, grants);
  }
  return result;
}

/** The org unit tree of the tenant, always fresh (scopes follow moved units). */
export async function listUnitNodes(scope: TenantScope): Promise<UnitNode[]> {
  return scope.tx
    .select({ id: orgUnits.id, parentId: orgUnits.parentId })
    .from(orgUnits)
    .where(eq(orgUnits.tenantId, scope.tenantId));
}

export interface ActorPlace {
  id: string;
  kind: 'human' | 'agent';
  active: boolean;
  location: Scope;
  /** The top of the org chart (the master user) has no supervisor. */
  isTop: boolean;
}

/** Where an actor sits; null for an unknown id. */
export async function findActorPlace(scope: TenantScope, id: string): Promise<ActorPlace | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await scope.tx
    .select({
      id: actors.id,
      kind: actors.kind,
      status: actors.status,
      orgUnitId: actors.orgUnitId,
      supervisorId: actors.supervisorId,
    })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, id.toLowerCase())));
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind,
    active: row.status === 'active',
    location: unitLocation(row.orgUnitId),
    isTop: row.supervisorId === null,
  };
}

/** Location of an actor for the permission check; unknown ids lie on the company level. */
export async function actorLocation(scope: TenantScope, id: string | undefined): Promise<Scope> {
  const place = id ? await findActorPlace(scope, id) : null;
  return place?.location ?? { type: 'tenant' };
}

/** Location of an org unit reference; none or an unknown id is the company level. */
export async function unitReference(scope: TenantScope, id: string | undefined): Promise<Scope> {
  if (!id) return { type: 'tenant' };
  const units = await listUnitNodes(scope);
  return units.some((unit) => unit.id === id) ? { type: 'org_unit', id } : { type: 'tenant' };
}

/**
 * The actor as the permission check sees it. Null for system actors, unknown
 * ids and a kind that does not match (an agent can never pass as a human).
 */
export async function loadHolder(scope: TenantScope, actor: EventActor): Promise<Holder | null> {
  if (actor.kind === 'system') return null;
  const place = await findActorPlace(scope, actor.id);
  if (!place || place.kind !== actor.kind) return null;
  return { id: place.id, active: place.active, grants: await listGrants(scope, place.id) };
}
