import { and, asc, eq } from 'drizzle-orm';
import type { TenantView } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, events, tenants } from '../db/schema.ts';

export async function findTenantView(scope: TenantScope): Promise<TenantView | null> {
  const [tenant] = await scope.tx.select().from(tenants).where(eq(tenants.id, scope.tenantId));
  if (!tenant) return null;
  // Who created the tenant and when: from the event log (event `tenant.created`).
  const [created] = await scope.tx
    .select({
      occurredAt: events.occurredAt,
      actorId: events.actorId,
      displayName: actors.displayName,
    })
    .from(events)
    .leftJoin(actors, and(eq(actors.tenantId, events.tenantId), eq(actors.id, events.actorId)))
    .where(and(eq(events.tenantId, scope.tenantId), eq(events.name, 'tenant.created')))
    .orderBy(asc(events.seq))
    .limit(1);
  return {
    id: tenant.id,
    name: tenant.name,
    mailDomain: tenant.mailDomain,
    operatingMode: tenant.operatingMode,
    createdAt: (created?.occurredAt ?? tenant.createdAt).toISOString(),
    founder:
      created?.actorId && created.displayName
        ? { id: created.actorId, displayName: created.displayName }
        : null,
  };
}

/** The master user of the tenant; until Task_06 the only actor who reads the audit trail. */
export async function isMasterUser(scope: TenantScope, actorId: string): Promise<boolean> {
  const [tenant] = await scope.tx
    .select({ masterActorId: tenants.masterActorId })
    .from(tenants)
    .where(eq(tenants.id, scope.tenantId));
  return tenant?.masterActorId === actorId;
}
