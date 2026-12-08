import { and, eq } from 'drizzle-orm';
import {
  checkDelegation,
  checkPermission,
  hasGrant,
  isUnitWithin,
  PERMISSIONS,
  type ActorPermissionsView,
  type OwnPermissionsView,
  type Scope,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors } from '../db/schema.ts';
import type { EventVisibility } from '../events/event-repository.ts';
import { findActorPlace, listGrants, listUnitNodes, loadHolder } from './permission-repository.ts';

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
    .select({ roleTemplate: actors.roleTemplate })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, target.id)));
  const grants = await listGrants(scope, target.id);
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
    grants: grants.map((grant) => ({
      permission: grant.permission,
      scope: grant.scope,
      grantedBy: grant.grantedBy
        ? { id: grant.grantedBy, displayName: names.get(grant.grantedBy) ?? '' }
        : null,
      grantedAt: grant.grantedAt.toISOString(),
      revocable:
        target.active &&
        checkDelegation({ mode: 'revoke', actor: viewer, target, grant, units }).allowed,
    })),
    grantable,
  };
}
