import { acceptDeadline, taskRefInputSchema } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { findActorPlace } from '../../permissions/permission-repository.ts';
import { findTaskType, recipientFor } from '../task-repository.ts';
import { lockTask, nextState, recordStep, writeTask } from './task-transitions.ts';

/**
 * Action "Aufgabe zuweisen", run only by the system (`task.dispatch`): after the
 * creation, a rejection or an expired deadline it gives the task to the next
 * recipient by the rule of its type and starts the time to accept.
 */
export const assignTaskAction = defineAction({
  name: 'task.assign',
  description:
    'Assigns a new or rejected task to the next recipient by its assignment rule, then up ' +
    'the line of supervisors; nobody is asked twice. Run by the system only.',
  input: taskRefInputSchema,
  permission: 'task.dispatch',
  events: ['task.assigned'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const task = await lockTask(ctx, input.taskId);
    const to = nextState(task, 'task.assign');
    const recipient = await recipientFor(ctx.scope, task);
    if (!recipient) throw new InvalidInputError({ taskId: 'no_candidate' });
    const type = await findTaskType(ctx.scope, task.typeCode);
    const deadline = acceptDeadline(ctx.clock.now(), type?.acceptHours ?? null);
    await writeTask(ctx, task, {
      state: to,
      assigneeId: recipient.id,
      askedIds: [...task.askedIds, recipient.id],
      acceptDeadline: deadline,
    });
    await recordStep(ctx, task, to, {
      payload: {
        assigneeId: recipient.id,
        via: recipient.via,
        acceptDeadline: deadline.toISOString(),
      },
    });
    // Task_12: an agent wakes up for its new task.
    if ((await findActorPlace(ctx.scope, recipient.id))?.kind === 'agent') {
      ctx.followUp('agent.wake', {
        agentId: recipient.id,
        reason: 'task_assigned',
        taskId: task.id,
        // Task_36: the run continues the chain of the task (loop guard).
        ...(task.chainDepth > 0 ? { chainDepth: task.chainDepth } : {}),
      });
    }
    return { taskId: task.id, assigneeId: recipient.id };
  },
});
