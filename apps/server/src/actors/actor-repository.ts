import { and, asc, eq, sql } from 'drizzle-orm';
import type { ActorView, OrgUnitView } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, mailGroups, orgUnits } from '../db/schema.ts';

const actorColumns = {
  id: actors.id,
  kind: actors.kind,
  displayName: actors.displayName,
  email: actors.email,
  roleTitle: actors.roleTitle,
  status: actors.status,
  supervisorId: actors.supervisorId,
  orgUnitId: actors.orgUnitId,
  // Task_33: the role of the actor (the role lane of the org chart).
  roleId: actors.roleId,
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/** All actors of the tenant, deactivated ones included, in the order they were created. */
export async function listActors(scope: TenantScope): Promise<ActorView[]> {
  return scope.tx
    .select(actorColumns)
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId))
    .orderBy(asc(actors.createdSeq));
}

export async function findActor(scope: TenantScope, actorId: string): Promise<ActorView | null> {
  if (!isUuid(actorId)) return null;
  const rows = await scope.tx
    .select(actorColumns)
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, actorId)));
  return rows[0] ?? null;
}

/**
 * Every address ever given in the tenant (actors are never deleted, so none is
 * given twice), collective addresses included (Task_14: one namespace).
 */
export async function addressesInUse(scope: TenantScope): Promise<Set<string>> {
  const rows = await scope.tx
    .select({ email: actors.email })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));
  const groups = await scope.tx
    .select({ email: mailGroups.email })
    .from(mailGroups)
    .where(eq(mailGroups.tenantId, scope.tenantId));
  return new Set([...rows, ...groups].map((row) => row.email));
}

/** Org units of the tenant by name. */
export async function listOrgUnits(scope: TenantScope): Promise<OrgUnitView[]> {
  return scope.tx
    .select({ id: orgUnits.id, name: orgUnits.name, parentId: orgUnits.parentId })
    .from(orgUnits)
    .where(eq(orgUnits.tenantId, scope.tenantId))
    .orderBy(asc(sql`lower(${orgUnits.name})`), asc(orgUnits.id));
}
