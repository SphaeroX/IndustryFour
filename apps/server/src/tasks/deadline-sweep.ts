import { and, asc, eq, lte } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import type { Clock } from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import { sweepApprovalDeadlines } from '../approvals/approval-sweep.ts';
import { withTenant, type Database } from '../db/database.ts';
import { tasks } from '../db/schema.ts';

/** How often the server looks for expired deadlines (the deadline is a day by default). */
export const DEADLINE_SWEEP_INTERVAL_MS = 60_000;

/**
 * The deadline run (Task_07): every assigned task whose time to accept has run
 * out is passed on by the system action `task.expire`, one task per
 * transaction. The clock decides what "now" is (simulation, tests). Running it
 * twice for the same moment changes nothing the second time: the action itself
 * refuses a task that is no longer due. Returns the number of tasks passed on.
 */
export async function sweepTaskDeadlines(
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
          sql`select tasks_expired_tenants as tenant_id from tasks_expired_tenants(${now.toISOString()}::timestamptz)`,
        )
      ).rows.map((row) => row.tenant_id);
  let count = 0;
  for (const tenantId of tenants) {
    const due = await withTenant(db, tenantId, (scope) =>
      scope.tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(
          and(
            eq(tasks.tenantId, tenantId),
            eq(tasks.state, 'assigned'),
            lte(tasks.acceptDeadline, now),
          ),
        )
        // A fixed order (Task_29): the same seed passes tasks on the same way.
        .orderBy(asc(tasks.acceptDeadline), asc(tasks.createdSeq)),
    );
    for (const { id } of due) {
      const outcome = await catalog.run(
        db,
        tenantId,
        { actor: { kind: 'system' } },
        'task.expire',
        {
          taskId: id,
        },
      );
      if (outcome.status === 'done') count++;
    }
  }
  return count;
}

/** Starts the deadline run in the background; returns the function that stops it. */
export function startDeadlineSweep(
  db: Database,
  catalog: ActionCatalog,
  clock: Clock,
  onError: (error: unknown) => void,
): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    // Task_08: the same run passes overdue approval requests up the line.
    sweepTaskDeadlines(db, catalog, clock)
      .then(() => sweepApprovalDeadlines(db, catalog, clock))
      .catch(onError)
      .finally(() => {
        running = false;
      });
  }, DEADLINE_SWEEP_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
