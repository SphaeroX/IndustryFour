import { randomUUID } from 'node:crypto';
import { testPurchaseInputSchema } from '@industryfour/core';
import { ActionDeniedError, defineAction } from '../../actions/catalog.ts';
import { testPurchases } from '../../db/schema.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';

/**
 * Action "Testkauf" (Task_08): the stand-in for spending money until the ledger
 * (Task_18) and purchasing (Task_19) bring real actions. Class `money`: every
 * run needs a single approval unless a standing approval covers it.
 */
export const placeTestPurchaseAction = defineAction({
  name: 'test_purchase.place',
  description:
    'Places a test purchase (stand-in for spending money): amount in cent, currency, ' +
    'counterparty and purpose. Needs an approval unless a standing approval covers it.',
  input: testPurchaseInputSchema,
  permission: 'test_purchase.place',
  // Spending is done at the place of whoever spends.
  async locate(scope, _input, actor) {
    return [await actorLocation(scope, actor.kind === 'system' ? undefined : actor.id)];
  },
  events: ['test_purchase.placed'],
  effect: 'write',
  // Task_12: money leaves the company (rule of two).
  external: true,
  approval: 'possible',
  approvalClass: 'money',
  spending: (input) => ({
    amountMinor: input.amountMinor,
    currency: input.currency,
    counterparty: input.counterparty,
    purpose: input.purpose,
  }),
  async handler(ctx, input) {
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('humans_or_agents_only');
    const id = randomUUID();
    await ctx.scope.tx.insert(testPurchases).values({
      id,
      tenantId: ctx.scope.tenantId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      counterparty: input.counterparty,
      purpose: input.purpose,
      placedBy: ctx.actor.id,
      placedAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'test_purchase', id },
      payload: { purchaseId: id, amountMinor: input.amountMinor, currency: input.currency },
      details: { counterparty: input.counterparty, purpose: input.purpose },
    });
    return { purchaseId: id };
  },
});
