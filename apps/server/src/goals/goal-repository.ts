import { and, asc, eq } from 'drizzle-orm';
import {
  checkPermission,
  goalDependents,
  goalOrder,
  goalProgress,
  type GoalDetailView,
  type GoalNodeView,
  type GoalsView,
  type GoalState,
  type TaskState,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { goalOwners, goals, tasks } from '../db/schema.ts';
import { listUnitNodes, loadHolder } from '../permissions/permission-repository.ts';
import { actorRefs, listVisibleGoalTasks } from '../tasks/task-repository.ts';

/**
 * Task_37: the goal tree of a company with its responsible positions and the
 * progress of each goal (achieved sub-goals and completed tasks).
 */

export interface GoalRow {
  id: string;
  title: string;
  description: string | null;
  parentId: string | null;
  state: GoalState;
}

export async function listGoalRows(scope: TenantScope): Promise<GoalRow[]> {
  return scope.tx
    .select({
      id: goals.id,
      title: goals.title,
      description: goals.description,
      parentId: goals.parentId,
      state: goals.state,
    })
    .from(goals)
    .where(eq(goals.tenantId, scope.tenantId))
    .orderBy(asc(goals.createdSeq));
}

export async function findGoalRow(scope: TenantScope, goalId: string): Promise<GoalRow | null> {
  return (await listGoalRows(scope)).find((goal) => goal.id === goalId) ?? null;
}

export async function listGoalOwners(
  scope: TenantScope,
): Promise<{ goalId: string; actorId: string }[]> {
  return scope.tx
    .select({ goalId: goalOwners.goalId, actorId: goalOwners.actorId })
    .from(goalOwners)
    .where(eq(goalOwners.tenantId, scope.tenantId))
    .orderBy(asc(goalOwners.assignedAt));
}

export async function isGoalOwner(
  scope: TenantScope,
  goalId: string,
  actorId: string,
): Promise<boolean> {
  const rows = await scope.tx
    .select({ goalId: goalOwners.goalId })
    .from(goalOwners)
    .where(
      and(
        eq(goalOwners.tenantId, scope.tenantId),
        eq(goalOwners.goalId, goalId),
        eq(goalOwners.actorId, actorId),
      ),
    );
  return rows.length > 0;
}

/** Every goal as a node: owners, progress and what still hangs on it. */
export async function goalNodes(scope: TenantScope): Promise<Map<string, GoalNodeView>> {
  const rows = await listGoalRows(scope);
  const owners = await listGoalOwners(scope);
  const taskRows = await scope.tx
    .select({ goalId: tasks.goalId, state: tasks.state })
    .from(tasks)
    .where(eq(tasks.tenantId, scope.tenantId));
  const nodes = new Map<string, GoalNodeView>();
  for (const row of rows) {
    const parts = {
      children: rows.filter((child) => child.parentId === row.id),
      tasks: taskRows.filter((task) => task.goalId === row.id) as { state: TaskState }[],
    };
    nodes.set(row.id, {
      ...row,
      ownerIds: owners.filter((owner) => owner.goalId === row.id).map((owner) => owner.actorId),
      progress: goalProgress(parts),
      dependents: goalDependents(parts),
    });
  }
  return nodes;
}

export async function goalsView(scope: TenantScope, viewerId: string): Promise<GoalsView> {
  const nodes = await goalNodes(scope);
  const order = goalOrder([...nodes.values()]);
  const viewer = await loadHolder(scope, { kind: 'human', id: viewerId });
  const units = await listUnitNodes(scope);
  return {
    goals: order.map(({ id, depth }) => ({ ...nodes.get(id)!, depth })),
    mayCreate:
      !!viewer && checkPermission(viewer, 'goal.create', [{ type: 'tenant' }], units).allowed,
    mayAssign: !!viewer && checkPermission(viewer, 'goal.assign', [], units).allowed,
  };
}

/** One goal with the tasks the viewer may see; null if there is no such goal. */
export async function goalDetailView(
  scope: TenantScope,
  viewerId: string,
  goalId: string,
): Promise<GoalDetailView | null> {
  const goal = (await goalNodes(scope)).get(goalId);
  if (!goal) return null;
  const refs = await actorRefs(scope);
  const visible = await listVisibleGoalTasks(scope, viewerId, goalId);
  return {
    goal,
    tasks: visible.map((task) => ({
      id: task.id,
      title: task.title,
      state: task.state,
      assignee: task.assigneeId ? (refs.get(task.assigneeId) ?? null) : null,
    })),
  };
}

/** The open goals a position is responsible for (shown to an agent in each run). */
export async function openGoalsOf(
  scope: TenantScope,
  actorId: string,
): Promise<{ title: string; description: string | null }[]> {
  return scope.tx
    .select({ title: goals.title, description: goals.description })
    .from(goalOwners)
    .innerJoin(goals, and(eq(goals.tenantId, goalOwners.tenantId), eq(goals.id, goalOwners.goalId)))
    .where(
      and(
        eq(goalOwners.tenantId, scope.tenantId),
        eq(goalOwners.actorId, actorId),
        eq(goals.state, 'open'),
      ),
    )
    .orderBy(asc(goals.createdSeq));
}
