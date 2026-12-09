import { randomUUID } from 'node:crypto';
import { createGoalInputSchema } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { goals } from '../../db/schema.ts';
import { listGoals } from '../../tasks/task-repository.ts';

/** Action "Unternehmensziel anlegen": a goal tasks refer to (no work without purpose). */
export const createGoalAction = defineAction({
  name: 'goal.create',
  description: 'Creates a company goal that tasks can refer to.',
  input: createGoalInputSchema,
  permission: 'goal.create',
  events: ['goal.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const title = input.title.toLowerCase();
    if ((await listGoals(ctx.scope)).some((goal) => goal.title.toLowerCase() === title)) {
      throw new InvalidInputError({ title: 'taken' });
    }
    const id = randomUUID();
    await ctx.scope.tx.insert(goals).values({
      id,
      tenantId: ctx.scope.tenantId,
      title: input.title,
      createdBy: ctx.actor.kind === 'system' ? null : ctx.actor.id,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'goal', id },
      dataClass: 'internal',
      details: { title: input.title },
    });
    return { goalId: id };
  },
});
