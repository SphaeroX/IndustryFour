import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  COMMISSION_PERMISSION,
  commissionMessageInputSchema,
  commissionTaskInputSchema,
  createCommissionPathInputSchema,
  deleteCommissionPathInputSchema,
  DEFAULT_ASSIGNMENT_RULE,
} from '@industryfour/core';
import {
  defineAction,
  InvalidInputError,
  type ActionContext,
  type ActionDefinition,
} from '../../actions/catalog.ts';
import { commissionPaths } from '../../db/schema.ts';
import { deliverMessage } from '../../messages/actions/messages.ts';
import { findActorPlace, findRole } from '../../permissions/permission-repository.ts';
import { listCommissionPaths, roleOfActor } from '../commission-repository.ts';
import { chainMembers, orderedCandidates } from '../task-repository.ts';
import { insertTask } from './task-creation.ts';

/**
 * Task_36: commission paths between roles (docs/research/Task_36-beauftragungswege.md).
 * Paths are linked like rights of a role (`role.manage`, company-wide); giving
 * a task or writing along a path is checked in the central permission check
 * (`rightsAuthorizer`, permission `commission.give`), for humans and agents
 * alike. Whatever the task then needs (money, personnel) still needs its approval.
 */

const pathRecord = (path: {
  id: string;
  fromRoleId: string | null;
  fromActorId: string | null;
  toRoleId: string;
}) => ({
  pathId: path.id,
  fromRoleId: path.fromRoleId,
  fromActorId: path.fromActorId,
  toRoleId: path.toRoleId,
});

export const createCommissionPathAction = defineAction({
  name: 'commission_path.create',
  description:
    'Links a commission path: every holder of a role (or one person, a special path) may give ' +
    'tasks to another role and write to it. A path into the own role lets holders commission ' +
    'each other.',
  input: createCommissionPathInputSchema,
  permission: 'role.manage',
  events: ['commission_path.created'],
  effect: 'write',
  external: false,
  approval: 'for_agents',
  approvalClass: 'permissions',
  async locate() {
    return [{ type: 'tenant' }];
  },
  async handler(ctx, input) {
    const errors: Record<string, 'not_found' | 'taken'> = {};
    if (!(await findRole(ctx.scope, input.toRoleId))) errors.toRoleId = 'not_found';
    if (input.fromRoleId !== undefined && !(await findRole(ctx.scope, input.fromRoleId)))
      errors.fromRoleId = 'not_found';
    if (input.fromActorId !== undefined) {
      const person = await findActorPlace(ctx.scope, input.fromActorId);
      if (!person || !person.active) errors.fromActorId = 'not_found';
    }
    if (Object.keys(errors).length > 0) throw new InvalidInputError(errors);
    const fromRoleId = input.fromRoleId ?? null;
    const fromActorId = input.fromActorId ?? null;
    const taken = (await listCommissionPaths(ctx.scope)).some(
      (path) =>
        path.toRoleId === input.toRoleId &&
        path.fromRoleId === fromRoleId &&
        path.fromActorId === fromActorId,
    );
    if (taken) throw new InvalidInputError({ toRoleId: 'taken' });
    const path = { id: randomUUID(), fromRoleId, fromActorId, toRoleId: input.toRoleId };
    await ctx.scope.tx.insert(commissionPaths).values({
      ...path,
      tenantId: ctx.scope.tenantId,
      createdBy: ctx.actor.kind === 'system' ? null : ctx.actor.id,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'commission_path', id: path.id },
      dataClass: 'internal',
      payload: pathRecord(path),
    });
    return { pathId: path.id };
  },
});

export const deleteCommissionPathAction = defineAction({
  name: 'commission_path.delete',
  description: 'Removes a commission path; tasks already given stay.',
  input: deleteCommissionPathInputSchema,
  permission: 'role.manage',
  events: ['commission_path.deleted'],
  effect: 'write',
  external: false,
  approval: 'for_agents',
  approvalClass: 'permissions',
  async locate() {
    return [{ type: 'tenant' }];
  },
  async handler(ctx, input) {
    const path = (await listCommissionPaths(ctx.scope)).find((row) => row.id === input.pathId);
    if (!path) throw new InvalidInputError({ pathId: 'not_found' });
    await ctx.scope.tx
      .delete(commissionPaths)
      .where(
        and(eq(commissionPaths.tenantId, ctx.scope.tenantId), eq(commissionPaths.id, path.id)),
      );
    await ctx.record({
      subject: { type: 'commission_path', id: path.id },
      dataClass: 'internal',
      payload: pathRecord(path),
    });
    return { pathId: path.id };
  },
});

/** A position of the target role given by the caller: active and of that role. */
async function checkPosition(
  ctx: ActionContext,
  toRoleId: string,
  actorId: string,
  field: 'assigneeId' | 'recipientId',
) {
  const place = await findActorPlace(ctx.scope, actorId);
  if (!place || !place.active || (await roleOfActor(ctx.scope, actorId)) !== toRoleId) {
    throw new InvalidInputError({ [field]: 'not_selectable' });
  }
}

export const commissionTaskAction = defineAction({
  name: 'task.commission',
  description:
    'Gives a task to another role along a commission path of your role (or your own special ' +
    'path). A position of that role gets it: humans first, then by workload; it accepts or ' +
    'rejects as usual. Without a path the task is refused. Approvals of the work stay.',
  input: commissionTaskInputSchema,
  permission: COMMISSION_PERMISSION,
  events: ['task.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (!(await findRole(ctx.scope, input.toRoleId)))
      throw new InvalidInputError({ toRoleId: 'not_found' });
    if (input.assigneeId !== undefined) {
      await checkPosition(ctx, input.toRoleId, input.assigneeId, 'assigneeId');
    }
    const taskId = await insertTask(
      ctx,
      {
        title: input.title,
        goalId: input.goalId,
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
        ...(input.dueOn !== undefined ? { dueOn: input.dueOn } : {}),
      },
      { toRoleId: input.toRoleId },
    );
    return { taskId };
  },
});

export const commissionMessageAction = defineAction({
  name: 'message.commission',
  description:
    'Writes an internal message to another role along a commission path of your role (or your ' +
    'own special path): to the position given, or one position of the role (humans first, ' +
    'then by workload). Without a path the message is refused. Never leaves the company.',
  input: commissionMessageInputSchema,
  permission: COMMISSION_PERMISSION,
  events: ['message.sent'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (!(await findRole(ctx.scope, input.toRoleId)))
      throw new InvalidInputError({ toRoleId: 'not_found' });
    const senderId = ctx.actor.kind === 'system' ? null : ctx.actor.id;
    let recipientId = input.recipientId;
    if (recipientId !== undefined) {
      await checkPosition(ctx, input.toRoleId, recipientId, 'recipientId');
    } else {
      const ordered = await orderedCandidates(
        ctx.scope,
        {
          rule: DEFAULT_ASSIGNMENT_RULE,
          orgUnitId: null,
          roleTitle: null,
          roleId: input.toRoleId,
        },
        senderId,
      );
      // Somebody of the role who cannot take tasks can still read a message.
      const members = (await chainMembers(ctx.scope)).filter((member) => member.active);
      const fallback = [];
      for (const member of members) {
        if (member.id !== senderId && (await roleOfActor(ctx.scope, member.id)) === input.toRoleId)
          fallback.push(member.id);
      }
      recipientId = ordered[0] ?? fallback[0];
      if (!recipientId) throw new InvalidInputError({ toRoleId: 'no_candidate' });
    }
    const sent = await deliverMessage(
      ctx,
      {
        recipientId,
        body: input.body,
        ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
      },
      { toRoleId: input.toRoleId },
    );
    return { ...sent, recipientId };
  },
});

export const COMMISSION_ACTIONS: ActionDefinition[] = [
  createCommissionPathAction,
  deleteCommissionPathAction,
  commissionTaskAction,
  commissionMessageAction,
];
