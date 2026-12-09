import { documentTaskInputSchema } from '@industryfour/core';
import { defineAction } from '../../actions/catalog.ts';
import {
  assigneePlace,
  lockTask,
  nextState,
  recordStep,
  requireAssignee,
  writeTask,
} from './task-transitions.ts';

/**
 * Action "Aufgabe dokumentieren": what was done and with which result. Without
 * it a task cannot be completed; the text becomes company knowledge.
 */
export const documentTaskAction = defineAction({
  name: 'task.document',
  description:
    "Records the documentation of a task of one's own in progress: what was done and with " +
    'which result. Required before the task can be completed.',
  input: documentTaskInputSchema,
  permission: 'task.work',
  events: ['task.documented'],
  effect: 'write',
  external: false,
  approval: 'none',
  locate: (scope, input) => assigneePlace(scope, input.taskId),
  async handler(ctx, input) {
    const task = await lockTask(ctx, input.taskId);
    requireAssignee(ctx.actor, task);
    const to = nextState(task, 'task.document');
    await writeTask(ctx, task, { state: to, documentation: input.documentation });
    await recordStep(ctx, task, to, { details: { documentation: input.documentation } });
    return { taskId: task.id, state: to };
  },
});
