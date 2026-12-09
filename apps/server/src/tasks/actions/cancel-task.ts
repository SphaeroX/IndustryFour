import { cancelTaskInputSchema } from '@industryfour/core';
import { defineAction } from '../../actions/catalog.ts';
import { findTaskRow, taskLocation } from '../task-repository.ts';
import { lockTask, nextState, recordStep, writeTask } from './task-transitions.ts';

/** Action "Aufgabe abbrechen": an open task is no longer needed; the reason stays in its history. */
export const cancelTaskAction = defineAction({
  name: 'task.cancel',
  description: 'Cancels an open task that is no longer needed, with a reason.',
  input: cancelTaskInputSchema,
  permission: 'task.cancel',
  events: ['task.cancelled'],
  effect: 'write',
  external: false,
  approval: 'none',
  async locate(scope, input) {
    return [taskLocation(await findTaskRow(scope, input.taskId))];
  },
  async handler(ctx, input) {
    const task = await lockTask(ctx, input.taskId);
    const to = nextState(task, 'task.cancel');
    await writeTask(ctx, task, { state: to, acceptDeadline: null });
    await recordStep(ctx, task, to, { details: { reason: input.reason } });
    return { taskId: task.id, state: to };
  },
});
