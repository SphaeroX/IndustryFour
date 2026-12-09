import { randomUUID } from 'node:crypto';
import {
  createTaskInputSchema,
  GENERAL_TASK_TYPE,
  nextRecipient,
  type FieldErrorCode,
} from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { listOrgUnits } from '../../actors/actor-repository.ts';
import { tasks } from '../../db/schema.ts';
import { unitReference } from '../../permissions/permission-repository.ts';
import { chainMembers, findTaskType, listGoals, orderedCandidates } from '../task-repository.ts';

/**
 * Action "Aufgabe anlegen": a task with title, goal and type at a place of the
 * company. The rule of the type orders the candidates once; the system then
 * assigns the task in the same step (follow-up `task.assign`).
 */
export const createTaskAction = defineAction({
  name: 'task.create',
  description:
    'Creates a task with a title, the company goal it serves and its type, at an org unit ' +
    '(or the company level). The system assigns it right away by the rule of its type ' +
    '(human first by default), or to the actor given as assignee.',
  input: createTaskInputSchema,
  permission: 'task.create',
  events: ['task.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async locate(scope, input) {
    return [await unitReference(scope, input.orgUnitId)];
  },
  async handler(ctx, input) {
    const errors: Record<string, FieldErrorCode> = {};
    const typeCode = input.typeCode ?? GENERAL_TASK_TYPE;
    const type = await findTaskType(ctx.scope, typeCode);
    if (!type) errors.typeCode = 'not_found';
    if (!(await listGoals(ctx.scope)).some((goal) => goal.id === input.goalId)) {
      errors.goalId = 'not_found';
    }
    if (
      input.orgUnitId !== undefined &&
      !(await listOrgUnits(ctx.scope)).some((unit) => unit.id === input.orgUnitId)
    ) {
      errors.orgUnitId = 'not_found';
    }
    const members = await chainMembers(ctx.scope);
    if (input.assigneeId !== undefined) {
      const assignee = members.find((member) => member.id === input.assigneeId);
      if (!assignee) errors.assigneeId = 'not_found';
      else if (!assignee.active) errors.assigneeId = 'inactive';
      else if (!assignee.canWork) errors.assigneeId = 'not_selectable';
    }
    if (!type || Object.keys(errors).length > 0) throw new InvalidInputError(errors);

    const creatorId = ctx.actor.kind === 'system' ? null : ctx.actor.id;
    const orgUnitId = input.orgUnitId ?? null;
    const candidateIds =
      input.assigneeId !== undefined
        ? [input.assigneeId]
        : await orderedCandidates(
            ctx.scope,
            {
              rule: type.rule,
              orgUnitId: type.orgUnitId ?? orgUnitId,
              roleTitle: type.roleTitle,
            },
            creatorId,
          );
    // Nobody at all who could take it: refuse instead of leaving an orphan.
    if (!nextRecipient({ candidateIds, askedIds: [], creatorId, members })) {
      throw new InvalidInputError({ assigneeId: 'no_candidate' });
    }

    const id = randomUUID();
    const now = ctx.clock.now();
    await ctx.scope.tx.insert(tasks).values({
      id,
      tenantId: ctx.scope.tenantId,
      typeCode,
      title: input.title,
      description: input.description ?? null,
      goalId: input.goalId,
      orgUnitId,
      creatorId,
      assigneeId: null,
      state: 'created',
      rule: type.rule,
      candidateIds,
      askedIds: [],
      acceptDeadline: null,
      dueOn: input.dueOn ?? null,
      documentation: null,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.record({
      subject: { type: 'task', id },
      dataClass: 'internal',
      payload: {
        typeCode,
        rule: type.rule,
        goalId: input.goalId,
        orgUnitId,
        direct: input.assigneeId !== undefined,
        dueOn: input.dueOn ?? null,
      },
      details: {
        title: input.title,
        ...(input.description ? { description: input.description } : {}),
      },
    });
    ctx.followUp('task.assign', { taskId: id });
    return { taskId: id };
  },
});
