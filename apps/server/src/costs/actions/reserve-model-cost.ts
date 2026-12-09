import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { EventActor, ModelConnectorKind, ModelPriceRates } from '@industryfour/core';
import { ActionDeniedError, defineAction, type InputSchema } from '../../actions/catalog.ts';
import { costReservations } from '../../db/schema.ts';
import { currentPeriod } from '../cost-repository.ts';
import { lockPeriod } from './budget-periods.ts';

/** Built by the budget guard of the server, never by a request. */
export interface ReserveModelCostInput {
  callId: string;
  /** Budgets that apply (agent's own, company cap). */
  budgetIds: string[];
  /** Upper bound of the call in micro units (research 3.3). */
  amountMicros: number;
  /** What the booking needs should the server stop before it settles. */
  call: {
    actorId: string | null;
    caller: EventActor;
    taskId: string | null;
    connector: ModelConnectorKind;
    model: string;
    price: { source: 'company' | 'default'; id: string | null; rates: ModelPriceRates };
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const reserveSchema: InputSchema<ReserveModelCostInput> = {
  parse(raw) {
    const value = raw as ReserveModelCostInput;
    const ok =
      typeof raw === 'object' &&
      raw !== null &&
      UUID.test(value.callId) &&
      Array.isArray(value.budgetIds) &&
      value.budgetIds.length > 0 &&
      value.budgetIds.every((id) => UUID.test(id)) &&
      Number.isSafeInteger(value.amountMicros) &&
      value.amountMicros >= 0 &&
      typeof value.call === 'object' &&
      value.call !== null;
    return ok ? { ok: true, value } : { ok: false, errors: { callId: 'invalid_format' } };
  },
  toJsonSchema: () => ({
    type: 'object',
    description: 'Built by the budget guard; not for agents.',
  }),
  sensitiveFields: () => [],
};

/**
 * Action "KI-Kosten reservieren" (Task_11), run only by the budget guard before
 * a model call: locks the period row of every budget that applies (in a fixed
 * order) and reserves the upper bound of the call, or refuses when it does not
 * fit. So spent plus reserved never exceeds a budget, however many calls run
 * at once. The first refusal of a period records that the budget is exhausted;
 * later ones are refused without an event of their own (the model call records
 * its refusal).
 */
export const reserveModelCostAction = defineAction({
  name: 'model_cost.reserve',
  description: 'Reserves the upper bound of a model call against the budgets (model layer only).',
  input: reserveSchema,
  permission: 'model_cost.reserve',
  events: ['model_cost.reserved', 'operating_budget.exhausted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(
    ctx,
    input,
  ): Promise<{ ok: true; reservationId: string } | { ok: false; code: 'budget_exhausted' }> {
    const period = await currentPeriod(ctx.scope, ctx.clock);
    const ids = [...new Set(input.budgetIds)].sort();
    const rows = [];
    for (const id of ids) rows.push(await lockPeriod(ctx.scope, id, period));
    const full = rows.find(
      (row) => row.spentMicros + row.reservedMicros + input.amountMicros > row.limitMicros,
    );
    if (full) {
      if (full.exhaustedAt !== null) throw new ActionDeniedError('budget_exhausted');
      await ctx.scope.tx.execute(sql`
        update budget_periods set exhausted_at = ${ctx.clock.now().toISOString()}::timestamptz
        where budget_id = ${full.budgetId} and period = ${period}`);
      await ctx.record({
        name: 'operating_budget.exhausted',
        subject: { type: 'operating_budget', id: full.budgetId },
        payload: {
          budgetId: full.budgetId,
          actorId: full.actorId,
          period,
          limitMicros: full.limitMicros,
          spentMicros: full.spentMicros,
          reservedMicros: full.reservedMicros,
          callId: input.callId,
        },
      });
      return { ok: false, code: 'budget_exhausted' };
    }
    for (const row of rows) {
      await ctx.scope.tx.execute(sql`
        update budget_periods set reserved_micros = reserved_micros + ${input.amountMicros}
        where budget_id = ${row.budgetId} and period = ${period}`);
    }
    const reservationId = randomUUID();
    await ctx.scope.tx.insert(costReservations).values({
      tenantId: ctx.scope.tenantId,
      id: reservationId,
      callId: input.callId,
      budgetIds: ids,
      period,
      amountMicros: input.amountMicros,
      actorId: input.call.actorId,
      callerKind: input.call.caller.kind,
      callerId: input.call.caller.kind === 'system' ? null : input.call.caller.id,
      taskId: input.call.taskId,
      connector: input.call.connector,
      model: input.call.model,
      priceId: input.call.price.id,
      priceSource: input.call.price.source,
      rates: input.call.price.rates,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'model_call', id: input.callId },
      payload: {
        callId: input.callId,
        reservationId,
        budgetIds: ids,
        period,
        amountMicros: input.amountMicros,
        currency: 'USD',
      },
    });
    return { ok: true, reservationId };
  },
});
