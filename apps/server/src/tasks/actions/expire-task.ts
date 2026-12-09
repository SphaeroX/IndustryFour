import { taskRefInputSchema } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { recipientFor } from '../task-repository.ts';
import { lockTask, nextState, recordStep, writeTask } from './task-transitions.ts';

/**
 * Action "Annahmefrist abgelaufen", run only by the system (deadline run): an
 * assigned task nobody decided on in time counts as rejected and goes on to the
 * next recipient. When nobody is left, it stays with the assignee without a
 * deadline. Running it again for the same deadline changes nothing (422).
 */
export const expireTaskAction = defineAction({
  name: 'task.expire',
  description:
    'Passes on an assigned task whose time to accept has run out, as if it were rejected. ' +
    'Run by the system only.',
  input: taskRefInputSchema,
  permission: 'task.dispatch',
  events: ['task.expired'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const task = await lockTask(ctx, input.taskId);
    const to = nextState(task, 'task.expire');
    if (!task.acceptDeadline || task.acceptDeadline > ctx.clock.now()) {
      throw new InvalidInputError({ taskId: 'not_allowed' });
    }
    const next = await recipientFor(ctx.scope, task);
    if (!next) {
      await writeTask(ctx, task, { acceptDeadline: null });
      await recordStep(ctx, task, task.state, { payload: { passedOn: false } });
      return { taskId: task.id, passedOn: false };
    }
    await writeTask(ctx, task, { state: to, acceptDeadline: null });
    await recordStep(ctx, task, to, { payload: { passedOn: true } });
    ctx.followUp('task.assign', { taskId: task.id });
    return { taskId: task.id, passedOn: true };
  },
});
