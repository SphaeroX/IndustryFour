import { and, eq, sql } from 'drizzle-orm';
import type { FigureMetric } from '@industryfour/core';
import { approvalSummaryView } from '../approvals/approval-views.ts';
import type { TenantScope } from '../db/database.ts';
import { actors } from '../db/schema.ts';
import { countOpenAssigned, listVisibleTasks } from '../tasks/task-repository.ts';

/** Label of a figure under the answer (the source "Systemwert"). */
export const FIGURE_LABELS: Record<FigureMetric, string> = {
  my_open_tasks: 'Open tasks assigned to you',
  visible_open_tasks: 'Open tasks you may see',
  active_humans: 'Active people',
  active_agents: 'Active AI agents',
  approvals_to_decide: 'Requests waiting for your decision',
};

async function activeActors(scope: TenantScope, kind: 'human' | 'agent'): Promise<number> {
  const [row] = await scope.tx
    .select({ count: sql<number>`count(*)::int` })
    .from(actors)
    .where(
      and(eq(actors.tenantId, scope.tenantId), eq(actors.kind, kind), eq(actors.status, 'active')),
    );
  return row?.count ?? 0;
}

/**
 * Figures the system reads from the data (Task_13): the model never counts or
 * computes, it only writes the sentence around the value. Each figure is read
 * through the normal read path with the rights of the asker.
 */
export async function readFigure(
  scope: TenantScope,
  actorId: string,
  metric: FigureMetric,
): Promise<number> {
  switch (metric) {
    case 'my_open_tasks':
      return countOpenAssigned(scope, actorId);
    case 'visible_open_tasks':
      return (await listVisibleTasks(scope, actorId)).length;
    case 'active_humans':
      return activeActors(scope, 'human');
    case 'active_agents':
      return activeActors(scope, 'agent');
    case 'approvals_to_decide':
      return (await approvalSummaryView(scope, actorId)).open;
  }
}
