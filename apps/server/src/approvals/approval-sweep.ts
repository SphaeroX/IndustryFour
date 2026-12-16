import { and, eq, lte, ne, or, sql } from 'drizzle-orm';
import type { Clock } from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import { withTenant, type Database } from '../db/database.ts';
import { actors, approvals } from '../db/schema.ts';

/**
 * The deadline run of approvals (Task_08, pattern of `tasks/deadline-sweep.ts`):
 * every pending request whose time to decide ran out, or whose decider was
 * deactivated, goes one level up through the system action `approval.escalate`,
 * one request per transaction. The clock decides what "now" is. Running it twice
 * for the same moment changes nothing. Returns the number of requests passed on.
 */
export async function sweepApprovalDeadlines(
  db: Database,
  catalog: ActionCatalog,
  clock: Clock,
  /**
   * Task_17: only this company, on the time of its simulation clock (the
   * search over all companies leaves simulated ones out).
   */
  onlyTenant?: string,
): Promise<number> {
  const now = clock.now();
  const tenants = onlyTenant
    ? [onlyTenant]
    : (
        await db.execute<{ tenant_id: string }>(
          sql`select approvals_overdue_tenants as tenant_id from approvals_overdue_tenants(${now.toISOString()}::timestamptz)`,
        )
      ).rows.map((row) => row.tenant_id);
  let count = 0;
  for (const tenantId of tenants) {
    const due = await withTenant(db, tenantId, (scope) =>
      scope.tx
        .select({ id: approvals.id })
        .from(approvals)
        .innerJoin(
          actors,
          and(eq(actors.tenantId, approvals.tenantId), eq(actors.id, approvals.deciderId)),
        )
        .where(
          and(
            eq(approvals.tenantId, tenantId),
            eq(approvals.state, 'pending'),
            or(lte(approvals.deadline, now), ne(actors.status, 'active')),
          ),
        ),
    );
    for (const { id } of due) {
      const outcome = await catalog.run(
        db,
        tenantId,
        { actor: { kind: 'system' } },
        'approval.escalate',
        { approvalId: id },
      );
      if (outcome.status === 'done') count++;
    }
  }
  return count;
}
