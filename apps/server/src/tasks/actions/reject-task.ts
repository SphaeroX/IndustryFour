import { rejectTaskInputSchema } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { recipientFor } from '../task-repository.ts';
import {
  assigneePlace,
  lockTask,
  nextState,
  recordStep,
  requireAssignee,
  writeTask,
} from './task-transitions.ts';

/**
 * Action "Aufgabe ablehnen": the assignee gives the task back with a reason; the
 * system passes it on to the next recipient in the same step. Refused when
 * nobody is left to take it (the top of the company keeps its tasks).
 */
export const rejectTaskAction = defineAction({
  name: 'task.reject',
  description:
    'Rejects a task assigned to oneself, with a reason the next recipient sees. The task ' +
    'goes to the next candidate of its rule, after the last one up the line of supervisors.',
  input: rejectTaskInputSchema,
  permission: 'task.work',
  events: ['task.rejected'],
  effect: 'write',
  external: false,
  approval: 'none',
  locate: (scope, input) => assigneePlace(scope, input.taskId),
  async handler(ctx, input) {
    const task = await lockTask(ctx, input.taskId);
    requireAssignee(ctx.actor, task);
    const to = nextState(task, 'task.reject');
    const next = await recipientFor(ctx.scope, task);
    if (!next) throw new InvalidInputError({ reason: 'no_candidate' });
    await writeTask(ctx, task, { state: to, acceptDeadline: null });
    await recordStep(ctx, task, to, { details: { reason: input.reason } });
    ctx.followUp('task.assign', { taskId: task.id });
    return { taskId: task.id, nextAssigneeId: next.id };
  },
});
