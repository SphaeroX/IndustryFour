import { acceptDeadline, canHandOver, s, taskRefInputSchema } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import type { ToolContent } from '../../messages/actions/messages.ts';
import { findActor } from '../../actors/actor-repository.ts';
import { findTaskType } from '../task-repository.ts';
import { messagesOfTask } from '../../inbox/inbox-repository.ts';
import {
  assigneePlace,
  lockTask,
  recordStep,
  requireAssignee,
  writeTask,
} from './task-transitions.ts';

/**
 * Task actions added for agents (Task_12): reading one's own task as a tool, and
 * handing a task to the supervisor of its assignee when an agent run hits a limit.
 */

export const viewTaskAction = defineAction({
  name: 'task.view',
  description:
    'Shows a task of your own: title, description, state, due date and its documentation so far.',
  input: taskRefInputSchema,
  permission: 'task.work',
  locate: (scope, input) => assigneePlace(scope, input.taskId),
  events: ['task.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx, input): Promise<ToolContent<Record<string, unknown>>> {
    const task = await lockTask(ctx, input.taskId);
    requireAssignee(ctx.actor, task);
    return {
      origin: 'internal',
      dataClass: 'internal',
      data: {
        taskId: task.id,
        title: task.title,
        description: task.description,
        state: task.state,
        dueOn: task.dueOn,
        documentation: task.documentation,
        // Task_14: messages attached to the task (e.g. the original of a classified
        // message), only as references: their text is read with message.read.
        attachedMessages: (await messagesOfTask(ctx.scope, task.id)).map((message) => ({
          messageId: message.id,
          origin: message.origin,
        })),
      },
    };
  },
});

export const handOverTaskAction = defineAction({
  name: 'task.hand_over',
  description:
    'Gives a task to the supervisor of its assignee with the reason (an agent run reached ' +
    'its step or run limit). Run by the system only.',
  input: s.object({
    taskId: s.uuid(),
    reason: s.string({ oneOf: ['step_limit', 'run_limit'] as const }),
  }),
  permission: 'task.dispatch',
  events: ['task.handed_over'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const task = await lockTask(ctx, input.taskId);
    if (!canHandOver(task.state)) throw new InvalidInputError({ taskId: 'not_allowed' });
    const to = 'assigned' as const;
    const assignee = task.assigneeId ? await findActor(ctx.scope, task.assigneeId) : null;
    const supervisorId = assignee?.supervisorId ?? null;
    if (!supervisorId) throw new InvalidInputError({ taskId: 'no_candidate' });
    const type = await findTaskType(ctx.scope, task.typeCode);
    const deadline = acceptDeadline(ctx.clock.now(), type?.acceptHours ?? null);
    await writeTask(ctx, task, {
      state: to,
      assigneeId: supervisorId,
      askedIds: [...task.askedIds, supervisorId],
      acceptDeadline: deadline,
    });
    await recordStep(ctx, task, to, {
      name: 'task.handed_over',
      payload: {
        assigneeId: supervisorId,
        previousAssigneeId: task.assigneeId,
        reason: input.reason,
      },
    });
    const supervisor = await findActor(ctx.scope, supervisorId);
    if (supervisor?.kind === 'agent') {
      ctx.followUp('agent.wake', {
        agentId: supervisorId,
        reason: 'task_assigned',
        taskId: task.id,
      });
    }
    return { taskId: task.id, assigneeId: supervisorId };
  },
});
