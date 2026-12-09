import { and, asc, eq } from 'drizzle-orm';
import {
  checkPermission,
  taskTransition,
  type ActorRefView,
  type TaskAction,
  type TaskDetailView,
  type TaskHistoryEntryView,
  type TaskListView,
  type TaskSetupView,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { events } from '../db/schema.ts';
import { listUnitNodes, loadHolder } from '../permissions/permission-repository.ts';
import {
  actorRefs,
  findVisibleTask,
  listGoals,
  listItem,
  listTaskTypes,
  listVisibleTasks,
  recipientFor,
  taskLocation,
  type TaskRow,
} from './task-repository.ts';

/** Views of the inbox (Task_07). Reads only; every change runs through the task actions. */

export async function taskListView(scope: TenantScope, actorId: string): Promise<TaskListView> {
  const rows = await listVisibleTasks(scope, actorId);
  const refs = await actorRefs(scope);
  const types = await listTaskTypes(scope);
  const item = (task: TaskRow) => listItem(task, refs, types);
  return {
    mine: rows.filter((task) => task.assigneeId === actorId).map(item),
    others: rows.filter((task) => task.assigneeId !== actorId).map(item),
  };
}

async function history(
  scope: TenantScope,
  taskId: string,
  refs: ReadonlyMap<string, ActorRefView>,
): Promise<TaskHistoryEntryView[]> {
  const rows = await scope.tx
    .select()
    .from(events)
    .where(
      and(
        eq(events.tenantId, scope.tenantId),
        eq(events.subjectType, 'task'),
        eq(events.subjectId, taskId),
      ),
    )
    .orderBy(asc(events.seq));
  return rows.map((row) => {
    const assigneeId = typeof row.payload.assigneeId === 'string' ? row.payload.assigneeId : null;
    const via =
      typeof row.payload.via === 'string'
        ? row.payload.via
        : row.name === 'task.expired'
          ? 'deadline'
          : null;
    const reason = typeof row.details.reason === 'string' ? row.details.reason : null;
    return {
      id: row.id,
      name: row.name,
      occurredAt: row.occurredAt.toISOString(),
      actor: {
        kind: row.actorKind,
        id: row.actorId,
        displayName: row.actorId ? (refs.get(row.actorId)?.displayName ?? null) : null,
      },
      assignee: assigneeId ? (refs.get(assigneeId) ?? null) : null,
      via,
      reason,
    };
  });
}

/** The task as the inbox shows it; null if the actor may not see it (404). */
export async function taskDetailView(
  scope: TenantScope,
  actorId: string,
  taskId: string,
): Promise<TaskDetailView | null> {
  const task = await findVisibleTask(scope, actorId, taskId);
  if (!task) return null;
  const refs = await actorRefs(scope);
  const types = await listTaskTypes(scope);
  const goal = (await listGoals(scope)).find((entry) => entry.id === task.goalId)!;
  const holder = await loadHolder(scope, { kind: 'human', id: actorId });
  const units = await listUnitNodes(scope);
  const isAssignee = task.assigneeId === actorId;
  const may = (action: TaskAction) => taskTransition(task.state, action) !== null;
  const works =
    holder !== null && isAssignee && checkPermission(holder, 'task.work', [], units).allowed;
  const next = task.state === 'assigned' ? await recipientFor(scope, task) : null;
  return {
    ...listItem(task, refs, types),
    description: task.description,
    documentation: task.documentation,
    goal,
    orgUnitId: task.orgUnitId,
    nextRecipient: next ? (refs.get(next.id) ?? null) : null,
    actions: {
      accept: works && may('task.accept'),
      reject: works && may('task.reject') && next !== null,
      start: works && may('task.start'),
      document: works && may('task.document'),
      complete: works && may('task.complete'),
      cancel:
        holder !== null &&
        may('task.cancel') &&
        checkPermission(holder, 'task.cancel', [taskLocation(task)], units).allowed,
    },
    history: await history(scope, task.id, refs),
  };
}

/** What the form "Aufgabe anlegen" offers, and whether the actor may use it. */
export async function taskSetupView(scope: TenantScope, actorId: string): Promise<TaskSetupView> {
  const holder = await loadHolder(scope, { kind: 'human', id: actorId });
  const holds = (permission: string) =>
    holder !== null && checkPermission(holder, permission, [], []).allowed;
  return {
    goals: await listGoals(scope),
    types: await listTaskTypes(scope),
    permissions: { createTask: holds('task.create'), createGoal: holds('goal.create') },
  };
}
