import { and, asc, eq } from 'drizzle-orm';
import type { TenantView } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, tenants } from '../db/schema.ts';

export async function findTenantView(scope: TenantScope): Promise<TenantView | null> {
  const [tenant] = await scope.tx.select().from(tenants).where(eq(tenants.id, scope.tenantId));
  if (!tenant) return null;
  // Interim until the event stream (Task_04): the first human actor created the tenant.
  const [founder] = await scope.tx
    .select({ id: actors.id, displayName: actors.displayName })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.kind, 'human')))
    .orderBy(asc(actors.createdAt), asc(actors.id))
    .limit(1);
  return {
    id: tenant.id,
    name: tenant.name,
    mailDomain: tenant.mailDomain,
    operatingMode: tenant.operatingMode,
    createdAt: tenant.createdAt.toISOString(),
    founder: founder ?? null,
  };
}
