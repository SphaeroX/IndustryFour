import { randomUUID } from 'node:crypto';
import {
  chainTooDeep,
  commissionChainDepth,
  GENERAL_TASK_TYPE,
  nextRecipient,
  type CreateTaskInput,
  type FieldErrorCode,
} from '@industryfour/core';
import { ActionDeniedError, InvalidInputError, type ActionContext } from '../../actions/catalog.ts';
import { listOrgUnits } from '../../actors/actor-repository.ts';
import { tasks } from '../../db/schema.ts';
import { findProject } from '../../projects/project-repository.ts';
import { chainMembers, findTaskType, listGoals, orderedCandidates } from '../task-repository.ts';

/**
 * Creating a task (Task_07), shared by the action `task.create` and the system
 * action `message.route` (Task_14) that turns a message to a collective address
 * into a task. Both run the same checks: type, goal, place and somebody who can
 * take it. The calling action records `task.created` and asks for `task.assign`.
 */
export async function insertTask(
  ctx: ActionContext,
  input: CreateTaskInput,
  /** Task_36: a task along a commission path goes to the holders of the role. */
  commission?: { toRoleId: string },
): Promise<string> {
  // Task_36: a task an agent gives during a run is one link longer than the
  // chain that woke the run; agents that keep commissioning each other end here.
  const chainDepth = commissionChainDepth(ctx.actor.kind, ctx.run);
  if (chainTooDeep(chainDepth)) throw new ActionDeniedError('chain_too_deep');
  const errors: Record<string, FieldErrorCode> = {};
  const typeCode = input.typeCode ?? GENERAL_TASK_TYPE;
  const type = await findTaskType(ctx.scope, typeCode);
  if (!type) errors.typeCode = 'not_found';
  if (
    input.goalId !== undefined &&
    !(await listGoals(ctx.scope)).some((goal) => goal.id === input.goalId)
  ) {
    errors.goalId = 'not_found';
  }
  // Task_16: a task of a project lies on its board (and in the unit of the project).
  const project = input.projectId ? await findProject(ctx.scope, input.projectId) : null;
  if (input.projectId !== undefined && !project) errors.projectId = 'not_found';
  else if (project && project.state !== 'active') errors.projectId = 'closed';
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
  const orgUnitId = input.orgUnitId ?? project?.orgUnitId ?? null;
  const candidateIds =
    input.assigneeId !== undefined
      ? [input.assigneeId]
      : await orderedCandidates(
          ctx.scope,
          {
            rule: type.rule,
            orgUnitId: commission ? null : (type.orgUnitId ?? orgUnitId),
            roleTitle: commission ? null : type.roleTitle,
            ...(commission ? { roleId: commission.toRoleId } : {}),
          },
          creatorId,
        );
  // Task_36: nobody of the role can take it: refuse instead of going up the line.
  if (commission && candidateIds.length === 0) {
    throw new InvalidInputError({ toRoleId: 'no_candidate' });
  }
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
    goalId: input.goalId ?? null,
    projectId: project?.id ?? null,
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
    commissionRoleId: commission?.toRoleId ?? null,
    chainDepth,
  });
  await ctx.record({
    name: 'task.created',
    subject: { type: 'task', id },
    dataClass: 'internal',
    payload: {
      typeCode,
      rule: type.rule,
      goalId: input.goalId ?? null,
      ...(project ? { projectId: project.id } : {}),
      orgUnitId,
      direct: input.assigneeId !== undefined,
      dueOn: input.dueOn ?? null,
      ...(commission ? { commissionRoleId: commission.toRoleId } : {}),
      ...(chainDepth > 0 ? { chainDepth } : {}),
    },
    details: {
      title: input.title,
      ...(input.description ? { description: input.description } : {}),
    },
  });
  ctx.followUp('task.assign', { taskId: id });
  return id;
}
