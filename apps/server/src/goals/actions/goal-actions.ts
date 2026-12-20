import { and, eq } from 'drizzle-orm';
import {
  checkGoalMove,
  goalOwnerInputSchema,
  moveGoalInputSchema,
  setGoalStateInputSchema,
  type GoalState,
} from '@industryfour/core';
import { defineAction, InvalidInputError, type ActionDefinition } from '../../actions/catalog.ts';
import { goalOwners, goals } from '../../db/schema.ts';
import { actorLocation, findActorPlace } from '../../permissions/permission-repository.ts';
import { findGoalRow, goalNodes, isGoalOwner, listGoalRows } from '../goal-repository.ts';

/**
 * Task_37: the goal tree (docs/research/Task_37-ziele.md). Moving and closing
 * goals needs `goal.create` (company-wide, like creating them); linking a
 * responsible position needs `goal.assign` at the place of that position.
 */

export const moveGoalAction = defineAction({
  name: 'goal.move',
  description:
    'Hangs a goal below another goal, or makes it a top goal. Never below one of its own sub-goals.',
  input: moveGoalInputSchema,
  permission: 'goal.create',
  events: ['goal.moved'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const rows = await listGoalRows(ctx.scope);
    const parentId = input.parentId ?? null;
    const problem = checkGoalMove(rows, input.goalId, parentId);
    if (problem === 'not_found') {
      const missing = rows.some((goal) => goal.id === input.goalId) ? 'parentId' : 'goalId';
      throw new InvalidInputError({ [missing]: 'not_found' });
    }
    if (problem) throw new InvalidInputError({ parentId: problem });
    const before = rows.find((goal) => goal.id === input.goalId)!.parentId;
    if (before === parentId) return { goalId: input.goalId };
    await ctx.scope.tx
      .update(goals)
      .set({ parentId })
      .where(and(eq(goals.tenantId, ctx.scope.tenantId), eq(goals.id, input.goalId)));
    await ctx.record({
      subject: { type: 'goal', id: input.goalId },
      dataClass: 'internal',
      payload: { from: before, to: parentId },
    });
    return { goalId: input.goalId };
  },
});

export const setGoalStateAction = defineAction({
  name: 'goal.set_state',
  description:
    'Marks a goal as achieved or dropped, or opens it again. Dropping a goal that still has ' +
    'open sub-goals or tasks needs confirm: true.',
  input: setGoalStateInputSchema,
  permission: 'goal.create',
  events: ['goal.state_changed'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const goal = (await goalNodes(ctx.scope)).get(input.goalId);
    if (!goal) throw new InvalidInputError({ goalId: 'not_found' });
    const state = input.state as GoalState;
    if (goal.state === state) throw new InvalidInputError({ state: 'not_allowed' });
    const open = goal.dependents.openGoals + goal.dependents.openTasks;
    if (state === 'dropped' && open > 0 && input.confirm !== true) {
      throw new InvalidInputError({ confirm: 'has_dependents' });
    }
    await ctx.scope.tx
      .update(goals)
      .set({ state })
      .where(and(eq(goals.tenantId, ctx.scope.tenantId), eq(goals.id, input.goalId)));
    await ctx.record({
      subject: { type: 'goal', id: input.goalId },
      dataClass: 'internal',
      payload: { from: goal.state, to: state },
    });
    return { goalId: input.goalId };
  },
});

export const assignGoalOwnerAction = defineAction({
  name: 'goal.assign_owner',
  description: 'Links a position as responsible for a goal (a goal may have several).',
  input: goalOwnerInputSchema,
  permission: 'goal.assign',
  events: ['goal.owner_assigned'],
  effect: 'write',
  external: false,
  approval: 'none',
  async locate(scope, input) {
    return [await actorLocation(scope, input.actorId)];
  },
  async handler(ctx, input) {
    if (!(await findGoalRow(ctx.scope, input.goalId))) {
      throw new InvalidInputError({ goalId: 'not_found' });
    }
    const place = await findActorPlace(ctx.scope, input.actorId);
    if (!place) throw new InvalidInputError({ actorId: 'not_found' });
    if (!place.active) throw new InvalidInputError({ actorId: 'inactive' });
    if (await isGoalOwner(ctx.scope, input.goalId, input.actorId)) {
      throw new InvalidInputError({ actorId: 'taken' });
    }
    await ctx.scope.tx.insert(goalOwners).values({
      tenantId: ctx.scope.tenantId,
      goalId: input.goalId,
      actorId: input.actorId,
      assignedBy: ctx.actor.kind === 'system' ? null : ctx.actor.id,
      assignedAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'goal', id: input.goalId },
      dataClass: 'internal',
      payload: { actorId: input.actorId },
    });
    return { goalId: input.goalId };
  },
});

export const unassignGoalOwnerAction = defineAction({
  name: 'goal.unassign_owner',
  description: 'Releases a position from a goal it was responsible for.',
  input: goalOwnerInputSchema,
  permission: 'goal.assign',
  events: ['goal.owner_removed'],
  effect: 'write',
  external: false,
  approval: 'none',
  async locate(scope, input) {
    return [await actorLocation(scope, input.actorId)];
  },
  async handler(ctx, input) {
    if (!(await isGoalOwner(ctx.scope, input.goalId, input.actorId))) {
      throw new InvalidInputError({ actorId: 'not_found' });
    }
    await ctx.scope.tx
      .delete(goalOwners)
      .where(
        and(
          eq(goalOwners.tenantId, ctx.scope.tenantId),
          eq(goalOwners.goalId, input.goalId),
          eq(goalOwners.actorId, input.actorId),
        ),
      );
    await ctx.record({
      subject: { type: 'goal', id: input.goalId },
      dataClass: 'internal',
      payload: { actorId: input.actorId },
    });
    return { goalId: input.goalId };
  },
});

export const GOAL_ACTIONS: ActionDefinition[] = [
  moveGoalAction,
  setGoalStateAction,
  assignGoalOwnerAction,
  unassignGoalOwnerAction,
];
