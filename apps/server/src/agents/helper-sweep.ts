import { and, desc, eq, isNull } from 'drizzle-orm';
import { isOpenTaskState, type HelperEndReason, type TaskState } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, agentRuns, agentWakeups, approvals } from '../db/schema.ts';
import { findTaskRow } from '../tasks/task-repository.ts';
import { isAgentStopped } from './agent-repository.ts';
import { activeHelpers, type HelperRow } from './helper-repository.ts';

/**
 * Which active helpers end now and why (Task_15). Read by the wake tick, which
 * ends them through the action `helper.end`: the creator is gone, the task is
 * closed, the lifetime on the company clock is over, a stop covers it, or its
 * work is done (its last run ended and nothing waits for it).
 */
export async function helpersToEnd(
  scope: TenantScope,
  now: Date,
): Promise<{ helperId: string; reason: HelperEndReason }[]> {
  const result: { helperId: string; reason: HelperEndReason }[] = [];
  for (const helper of await activeHelpers(scope)) {
    const reason = await endReasonOf(scope, helper, now);
    if (reason) result.push({ helperId: helper.helperId, reason });
  }
  return result;
}

async function endReasonOf(
  scope: TenantScope,
  helper: HelperRow,
  now: Date,
): Promise<HelperEndReason | null> {
  const [creator] = await scope.tx
    .select({ status: actors.status })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, helper.creatorId)));
  if (creator?.status !== 'active') return 'creator_ended';
  const task = await findTaskRow(scope, helper.taskId);
  if (!task || task.assigneeId !== helper.creatorId || !isOpenTaskState(task.state as TaskState)) {
    return 'task_closed';
  }
  if (helper.expiresAt.getTime() <= now.getTime()) return 'expired';
  if (await isAgentStopped(scope, helper.helperId)) return 'stopped';

  const [last] = await scope.tx
    .select({ state: agentRuns.state, endReason: agentRuns.endReason })
    .from(agentRuns)
    .where(and(eq(agentRuns.tenantId, scope.tenantId), eq(agentRuns.agentId, helper.helperId)))
    .orderBy(desc(agentRuns.createdSeq))
    .limit(1);
  if (!last || last.state !== 'ended' || last.endReason === 'waiting_approval') return null;
  const [waiting] = await scope.tx
    .select({ id: agentWakeups.id })
    .from(agentWakeups)
    .where(
      and(
        eq(agentWakeups.tenantId, scope.tenantId),
        eq(agentWakeups.agentId, helper.helperId),
        isNull(agentWakeups.runId),
      ),
    )
    .limit(1);
  if (waiting) return null;
  const [pending] = await scope.tx
    .select({ id: approvals.id })
    .from(approvals)
    .where(
      and(
        eq(approvals.tenantId, scope.tenantId),
        eq(approvals.requesterId, helper.helperId),
        eq(approvals.state, 'pending'),
      ),
    )
    .limit(1);
  if (pending) return null;
  if (last.endReason === 'completed' || last.endReason === 'nothing_to_do') return 'done';
  if (last.endReason === 'budget') return 'budget';
  if (last.endReason === 'stopped') return 'stopped';
  return 'run_ended';
}
