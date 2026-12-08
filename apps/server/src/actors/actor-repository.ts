import { and, asc, eq } from 'drizzle-orm';
import type { ActorView } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors } from '../db/schema.ts';

const actorColumns = {
  id: actors.id,
  kind: actors.kind,
  displayName: actors.displayName,
  email: actors.email,
  roleTitle: actors.roleTitle,
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listActors(scope: TenantScope): Promise<ActorView[]> {
  return scope.tx
    .select(actorColumns)
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId))
    .orderBy(asc(actors.createdAt), asc(actors.id));
}

export async function findActor(scope: TenantScope, actorId: string): Promise<ActorView | null> {
  if (!UUID_PATTERN.test(actorId)) return null;
  const rows = await scope.tx
    .select(actorColumns)
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, actorId)));
  return rows[0] ?? null;
}
