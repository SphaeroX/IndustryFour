import { and, asc, eq, isNull } from 'drizzle-orm';
import type { HelperView } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { agentHelpers } from '../db/schema.ts';

/**
 * Reads of time-limited helpers (Task_15). Kept apart from the agent repository,
 * because the permission check needs them (the rights of a helper are the
 * intersection with its creator's) and must not depend on the runtime.
 */

export type HelperRow = typeof agentHelpers.$inferSelect;

export async function findHelper(scope: TenantScope, agentId: string): Promise<HelperRow | null> {
  const [row] = await scope.tx
    .select()
    .from(agentHelpers)
    .where(and(eq(agentHelpers.tenantId, scope.tenantId), eq(agentHelpers.helperId, agentId)));
  return row ?? null;
}

/** All helpers of the company (active and ended), oldest first. */
export async function listHelpers(scope: TenantScope): Promise<HelperRow[]> {
  return scope.tx
    .select()
    .from(agentHelpers)
    .where(eq(agentHelpers.tenantId, scope.tenantId))
    .orderBy(asc(agentHelpers.createdAt));
}

export async function activeHelpers(scope: TenantScope, creatorId?: string): Promise<HelperRow[]> {
  return scope.tx
    .select()
    .from(agentHelpers)
    .where(
      and(
        eq(agentHelpers.tenantId, scope.tenantId),
        isNull(agentHelpers.endedAt),
        ...(creatorId ? [eq(agentHelpers.creatorId, creatorId)] : []),
      ),
    )
    .orderBy(asc(agentHelpers.createdAt));
}

export function helperView(row: HelperRow): HelperView {
  return {
    creatorId: row.creatorId,
    taskId: row.taskId,
    expiresAt: row.expiresAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    endReason: row.endReason ?? null,
  };
}
