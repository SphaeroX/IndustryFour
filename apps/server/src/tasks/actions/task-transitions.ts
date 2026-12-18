import { and, eq } from 'drizzle-orm';
import {
  taskRefInputSchema,
  taskTransition,
  type EventActor,
  type JsonObject,
  type TaskAction,
  type TaskState,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
} from '../../actions/catalog.ts';
import { tasks } from '../../db/schema.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import type { TenantScope } from '../../db/database.ts';
import { findTaskRow, type TaskRow } from '../task-repository.ts';
import { awaitsLead } from '../../ventures/venture-repository.ts';

/**
 * Shared steps of the task actions (Task_07). Every transition locks the row
 * (`for update`), so two simultaneous decisions on one task run one after the
 * other and the second meets the new state; the pure state machine of
 * packages/core decides whether the step is allowed from there.
 */

/** The task, locked until the end of the transaction; 422 `not_found` otherwise. */
export async function lockTask(ctx: ActionContext, taskId: string): Promise<TaskRow> {
  const task = await findTaskRow(ctx.scope, taskId, { lock: true });
  if (!task) throw new InvalidInputError({ taskId: 'not_found' });
  return task;
}

/** The new state of the step; 422 `not_allowed` if the state machine forbids it. */
export function nextState(task: TaskRow, action: TaskAction): TaskState {
  const to = taskTransition(task.state, action);
  if (to === null) throw new InvalidInputError({ taskId: 'not_allowed' });
  return to;
}

/** Only the current assignee works on a task, whoever else holds `task.work`. */
export function requireAssignee(actor: EventActor, task: TaskRow): void {
  if (actor.kind === 'system' || task.assigneeId !== actor.id) {
    throw new ActionDeniedError('not_assignee');
  }
}

/** Writes the changed columns of a task and stamps the time of the change. */
export async function writeTask(
  ctx: ActionContext,
  task: TaskRow,
  change: Partial<Omit<TaskRow, 'id' | 'tenantId' | 'createdSeq' | 'createdAt'>>,
): Promise<void> {
  await ctx.scope.tx
    .update(tasks)
    .set({ ...change, updatedAt: ctx.clock.now() })
    .where(and(eq(tasks.tenantId, ctx.scope.tenantId), eq(tasks.id, task.id)));
}

/** Records the event of a step with the task as subject and both states. */
export async function recordStep(
  ctx: ActionContext,
  task: TaskRow,
  to: TaskState,
  options: { name?: string; payload?: JsonObject; details?: JsonObject } = {},
): Promise<void> {
  await ctx.record({
    name: options.name,
    subject: { type: 'task', id: task.id },
    dataClass: 'internal',
    payload: { from: task.state, to, ...options.payload },
    details: options.details,
  });
}

/** Place of the work: the place of the assignee (the actor's own `task.work` must cover it). */
export async function assigneePlace(scope: TenantScope, taskId: string) {
  const task = await findTaskRow(scope, taskId);
  return [await actorLocation(scope, task?.assigneeId ?? undefined)];
}

/** A step of the assignee without further input: accept, start, complete. */
function assigneeStep(options: {
  action: 'task.accept' | 'task.start' | 'task.complete';
  event: string;
  description: string;
}) {
  return defineAction({
    name: options.action,
    description: options.description,
    input: taskRefInputSchema,
    permission: 'task.work',
    events: [options.event],
    effect: 'write',
    external: false,
    approval: 'none',
    locate: (scope, input) => assigneePlace(scope, input.taskId),
    async handler(ctx, input) {
      const task = await lockTask(ctx, input.taskId);
      requireAssignee(ctx.actor, task);
      const to = nextState(task, options.action);
      await writeTask(ctx, task, { state: to, acceptDeadline: null });
      await recordStep(ctx, task, to);
      // Task_22: accepting the lead of a venture's project starts the project.
      if (options.action === 'task.accept' && (await awaitsLead(ctx.scope, task.id))) {
        ctx.followUp('venture.start_project', { taskId: task.id });
      }
      return { taskId: task.id, state: to };
    },
  });
}

export const acceptTaskAction = assigneeStep({
  action: 'task.accept',
  event: 'task.accepted',
  description:
    "Accepts a task assigned to oneself. From then on the task is one's own until it is " +
    'documented and completed.',
});

export const startTaskAction = assigneeStep({
  action: 'task.start',
  event: 'task.started',
  description: "Starts work on an accepted task of one's own.",
});

export const completeTaskAction = assigneeStep({
  action: 'task.complete',
  event: 'task.completed',
  description: "Completes a task of one's own. Only possible after its documentation was recorded.",
});
