import { randomUUID } from 'node:crypto';
import { createGoalInputSchema } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { goals } from '../../db/schema.ts';
import { findGoalRow, listGoalRows } from '../goal-repository.ts';

/**
 * Action "Unternehmensziel anlegen": a goal tasks refer to (no work without
 * purpose). Task_37: optionally below another goal, with a description.
 */
export const createGoalAction = defineAction({
  name: 'goal.create',
  description:
    'Creates a company goal that tasks can refer to, optionally as a sub-goal of another goal.',
  input: createGoalInputSchema,
  permission: 'goal.create',
  events: ['goal.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const title = input.title.toLowerCase();
    if ((await listGoalRows(ctx.scope)).some((goal) => goal.title.toLowerCase() === title)) {
      throw new InvalidInputError({ title: 'taken' });
    }
    if (input.parentId && !(await findGoalRow(ctx.scope, input.parentId))) {
      throw new InvalidInputError({ parentId: 'not_found' });
    }
    const id = randomUUID();
    await ctx.scope.tx.insert(goals).values({
      id,
      tenantId: ctx.scope.tenantId,
      title: input.title,
      parentId: input.parentId ?? null,
      description: input.description ?? null,
      createdBy: ctx.actor.kind === 'system' ? null : ctx.actor.id,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'goal', id },
      dataClass: 'internal',
      ...(input.parentId ? { payload: { parentId: input.parentId } } : {}),
      details: { title: input.title },
    });
    return { goalId: id };
  },
});
