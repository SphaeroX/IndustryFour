import { randomUUID } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  BUDGET_WARNING_PERCENT,
  centsToMicros,
  operatingBudgetInputSchema,
} from '@industryfour/core';
import { ActionDeniedError, defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { operatingBudgets } from '../../db/schema.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import { actorKindOf, currentPeriod } from '../cost-repository.ts';

/**
 * Action "Betriebsbudget festlegen" (Task_11): the monthly budget of an agent,
 * or without an agent the cap of the whole company. A money decision: below
 * the top it is filed as an approval request (class money), agents always ask,
 * and an agent never changes its own budget (refused, also as a request). No
 * standing approval covers it (no `spending`). The new budget applies at once,
 * in the running period too; raising it lifts a stop of this period.
 */
export const setOperatingBudgetAction = defineAction({
  name: 'operating_budget.set',
  description:
    'Sets the monthly operating budget (AI costs) of an agent in cent, or the cap of the ' +
    'whole company when no agent is given. Needs an approval below the top; never for oneself.',
  input: operatingBudgetInputSchema,
  permission: 'operating_budget.set',
  // The budget of an agent is decided at its place; the cap on the company level.
  async locate(scope, input) {
    return [await actorLocation(scope, input.actorId)];
  },
  events: ['operating_budget.changed'],
  effect: 'write',
  external: false,
  approval: 'possible',
  approvalClass: 'money',
  async handler(ctx, input) {
    if (ctx.actor.kind === 'agent' && input.actorId === ctx.actor.id) {
      throw new ActionDeniedError('own_budget');
    }
    if (input.actorId !== undefined) {
      const kind = await actorKindOf(ctx.scope, input.actorId);
      if (kind === null) throw new InvalidInputError({ actorId: 'not_found' });
      if (kind !== 'agent') throw new InvalidInputError({ actorId: 'not_allowed' });
    }
    const actorId = input.actorId ?? null;
    const limitMicros = centsToMicros(input.amountMinor);
    const [existing] = await ctx.scope.tx
      .select()
      .from(operatingBudgets)
      .where(
        and(
          eq(operatingBudgets.tenantId, ctx.scope.tenantId),
          actorId === null
            ? isNull(operatingBudgets.actorId)
            : eq(operatingBudgets.actorId, actorId),
        ),
      )
      .for('update');
    const budgetId = existing?.id ?? randomUUID();
    const updatedBy = ctx.actor.kind === 'system' ? null : ctx.actor.id;
    if (existing) {
      await ctx.scope.tx
        .update(operatingBudgets)
        .set({ limitMicros, currency: input.currency, updatedBy, updatedAt: ctx.clock.now() })
        .where(eq(operatingBudgets.id, budgetId));
    } else {
      await ctx.scope.tx.insert(operatingBudgets).values({
        tenantId: ctx.scope.tenantId,
        id: budgetId,
        actorId,
        limitMicros,
        currency: input.currency,
        updatedBy,
        updatedAt: ctx.clock.now(),
      });
    }
    // A stop or a warning of this period no longer holds once the budget is above it.
    const period = await currentPeriod(ctx.scope, ctx.clock);
    await ctx.scope.tx.execute(sql`
      update budget_periods
      set exhausted_at = case when spent_micros < ${limitMicros}::bigint then null else exhausted_at end,
          warned_at = case when spent_micros * 100 < ${limitMicros}::bigint * ${BUDGET_WARNING_PERCENT}::bigint
                           then null else warned_at end
      where budget_id = ${budgetId} and period = ${period}`);
    await ctx.record({
      subject: { type: 'operating_budget', id: budgetId },
      payload: {
        budgetId,
        actorId,
        period,
        limitMicros,
        previousLimitMicros: existing?.limitMicros ?? null,
        currency: input.currency,
      },
    });
    return { budgetId };
  },
});
