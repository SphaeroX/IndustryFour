import { and, asc, eq } from 'drizzle-orm';
import {
  unitLocation,
  type EventActor,
  type Grant,
  type Holder,
  type Scope,
  type UnitNode,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actorPermissions, actors, orgUnits } from '../db/schema.ts';

/** A stored grant with its origin. */
export interface StoredGrant extends Grant {
  grantedBy: string | null;
  grantedAt: Date;
}

export function scopeOfRow(row: { scopeType: Scope['type']; scopeId: string | null }): Scope {
  return row.scopeType === 'tenant' || !row.scopeId
    ? { type: 'tenant' }
    : { type: row.scopeType, id: row.scopeId };
}

/** The grants of an actor, ordered by permission and time. */
export async function listGrants(scope: TenantScope, actorId: string): Promise<StoredGrant[]> {
  const rows = await scope.tx
    .select({
      permission: actorPermissions.permission,
      scopeType: actorPermissions.scopeType,
      scopeId: actorPermissions.scopeId,
      grantedBy: actorPermissions.grantedBy,
      grantedAt: actorPermissions.grantedAt,
      level: actorPermissions.level,
    })
    .from(actorPermissions)
    .where(
      and(eq(actorPermissions.tenantId, scope.tenantId), eq(actorPermissions.actorId, actorId)),
    )
    .orderBy(asc(actorPermissions.permission), asc(actorPermissions.grantedAt));
  return rows.map((row) => ({
    permission: row.permission,
    scope: scopeOfRow(row),
    grantedBy: row.grantedBy,
    grantedAt: row.grantedAt,
    // Task_08: only marked when restricted, a full permission carries no level.
    ...(row.level === 'with_approval' ? { level: row.level } : {}),
  }));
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
