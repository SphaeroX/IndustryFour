import { and, eq } from 'drizzle-orm';
import {
  checkDelegation,
  checkPermission,
  checkRoleAssignment,
  hasGrant,
  holdsAtLeast,
  isUnitWithin,
  NO_ROLE_CODE,
  PERMISSIONS,
  resolveRole,
  type ActorPermissionsView,
  type OwnPermissionsView,
  type RolesView,
  unitLocation,
  type Grant,
  type Scope,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actorPermissions, actors } from '../db/schema.ts';
import type { EventVisibility } from '../events/event-repository.ts';
import {
  findActorPlace,
  listGrants,
  listRoles,
  listUnitNodes,
  loadHolder,
  roleGrantsOf,
} from './permission-repository.ts';

/** Which events the actor may read: by the scopes of its `audit.read` (lists are filtered). */
export async function auditVisibility(
  scope: TenantScope,
  actorId: string,
): Promise<EventVisibility> {
  const grants = (await listGrants(scope, actorId)).filter(
    (grant) => grant.permission === 'audit.read',
  );
  if (grants.some((grant) => grant.scope.type === 'tenant')) return { all: true };
  const units = await listUnitNodes(scope);
  const roots = grants.flatMap((grant) =>
    grant.scope.type === 'org_unit' ? [grant.scope.id] : [],
  );
  return {
    unitIds: units
      .filter((unit) => roots.some((root) => isUnitWithin(units, root, unit.id)))
      .map((unit) => unit.id),
  };
}

export async function ownPermissionsView(
  scope: TenantScope,
  actorId: string,
): Promise<OwnPermissionsView> {
  const grants = await listGrants(scope, actorId);
  return {
    grants: grants.map(({ permission, scope: grantScope }) => ({ permission, scope: grantScope })),
  };
}

/**
 * Permissions of an actor for the rights view. Everybody sees his own; the
 * permissions of others need `permission.read` covering their place. Null for an
 * unknown actor.
 */
export async function actorPermissionsView(
  scope: TenantScope,
  viewerId: string,
  targetId: string,
): Promise<ActorPermissionsView | 'forbidden' | null> {
  const viewer = await loadHolder(scope, { kind: 'human', id: viewerId });
  if (!viewer) return 'forbidden';
  const target = await findActorPlace(scope, targetId);
  const units = await listUnitNodes(scope);
  const location = target?.location ?? { type: 'tenant' };
  if (
    target?.id !== viewer.id &&
    !checkPermission(viewer, 'permission.read', [location], units).allowed
  ) {
    return 'forbidden';
  }
  if (!target) return null;

  const [row] = await scope.tx
    .select({ roleTemplate: actors.roleTemplate, orgUnitId: actors.orgUnitId })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, target.id)));
  const grants = await listGrants(scope, target.id);
  const { role, grants: roleGrants } = await roleGrantsOf(scope, target.id);
  // Task_33: roles the viewer could give instead (giving and taking at once).
  const assignableRoleIds = target.active
    ? (await listRoles(scope))
        .filter((candidate) => !candidate.isCeo && candidate.id !== role?.id)
        .filter(
          (candidate) =>
            checkRoleAssignment({
              actor: viewer,
              target,
              before: roleGrants,
              after: resolveRole(candidate, {
                kind: target.kind,
                orgUnitId: row?.orgUnitId ?? null,
              }),
              units,
            }).allowed,
        )
        .map((candidate) => candidate.id)
    : [];
  const names = new Map(
    (
      await scope.tx
        .select({ id: actors.id, displayName: actors.displayName })
        .from(actors)
        .where(eq(actors.tenantId, scope.tenantId))
    ).map((actor) => [actor.id, actor.displayName]),
  );
  const candidates: Scope[] = [
    { type: 'tenant' },
    ...units.map((unit) => ({ type: 'org_unit' as const, id: unit.id })),
  ];
  const grantable = target.active
    ? PERMISSIONS.map((permission) => ({
        permission,
        scopes: candidates.filter(
          (candidate) =>
            !hasGrant(grants, { permission, scope: candidate }) &&
            checkDelegation({
              mode: 'grant',
              actor: viewer,
              target,
              grant: { permission, scope: candidate },
              units,
            }).allowed,
        ),
      })).filter((entry) => entry.scopes.length > 0)
    : [];

  return {
    actorId: target.id,
    roleTemplate: row?.roleTemplate ?? null,
    role: role ? { id: role.id, code: role.code, name: role.name, isCeo: role.isCeo } : null,
    assignableRoleIds,
    grants: grants.map((grant) => ({
      permission: grant.permission,
      scope: grant.scope,
      // Task_34: "Bearbeiten mit Freigabe" keeps its stage in the view.
      ...(grant.level === 'with_approval' ? { level: grant.level } : {}),
      origin: grant.origin,
      grantedBy: grant.grantedBy
        ? { id: grant.grantedBy, displayName: names.get(grant.grantedBy) ?? '' }
        : null,
      grantedAt: grant.grantedAt.toISOString(),
      reason: grant.reason,
      revocable:
        grant.origin === 'special' &&
        target.active &&
        checkDelegation({ mode: 'revoke', actor: viewer, target, grant, units }).allowed,
    })),
    grantable,
  };
}

/**
 * Task_33: the roles of the company with their entries and members (everybody
 * sees the structure, like the org chart), and what the viewer may change.
 */
export async function rolesView(scope: TenantScope, viewerId: string): Promise<RolesView> {
  const viewer = await loadHolder(scope, { kind: 'human', id: viewerId });
  const units = await listUnitNodes(scope);
  const people = await scope.tx
    .select({
      id: actors.id,
      roleId: actors.roleId,
      status: actors.status,
      orgUnitId: actors.orgUnitId,
    })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));
  const rows = await scope.tx
    .select({
      actorId: actorPermissions.actorId,
      permission: actorPermissions.permission,
      scopeType: actorPermissions.scopeType,
      scopeId: actorPermissions.scopeId,
      level: actorPermissions.level,
    })
    .from(actorPermissions)
    .where(eq(actorPermissions.tenantId, scope.tenantId));
  const specials: Record<string, number> = {};
  const specialGrants: Record<string, Grant[]> = {};
  for (const person of people) {
    const own = rows.filter((row) => row.actorId === person.id);
    if (own.length === 0 || person.status !== 'active' || !viewer) continue;
    const visible =
      person.id === viewer.id ||
      checkPermission(viewer, 'permission.read', [unitLocation(person.orgUnitId)], units).allowed;
    if (!visible) continue;
    specials[person.id] = own.length;
    // Task_34: the special rights themselves, for the lines to the modules.
    specialGrants[person.id] = own.map((row) => ({
      permission: row.permission,
      scope: (row.scopeType === 'tenant' || !row.scopeId
        ? { type: 'tenant' }
        : { type: row.scopeType, id: row.scopeId }) as Scope,
      ...(row.level === 'with_approval' ? { level: 'with_approval' as const } : {}),
    }));
  }
  const mayManage =
    !!viewer && checkPermission(viewer, 'role.manage', [{ type: 'tenant' }], units).allowed;
  return {
    roles: (await listRoles(scope)).map((role) => ({
      id: role.id,
      code: role.code,
      name: role.name,
      isCeo: role.isCeo,
      fixed: role.isCeo || role.code === NO_ROLE_CODE,
      entries: role.entries,
      memberIds: people
        .filter((person) => person.roleId === role.id && person.status === 'active')
        .map((person) => person.id),
    })),
    mayManage,
    addable:
      mayManage && viewer
        ? PERMISSIONS.filter((permission) =>
            holdsAtLeast(viewer, { permission, scope: { type: 'tenant' } }, units),
          )
        : [],
    specials,
    specialGrants,
  };
}
