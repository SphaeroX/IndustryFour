import { and, eq, isNull } from 'drizzle-orm';
import {
  costOfCall,
  type CostFlag,
  type EventActor,
  type ModelConnectorKind,
  type ModelError,
  type ModelPriceRates,
  type PriceSource,
  type TokenUsage,
} from '@industryfour/core';
import { ActionDeniedError, defineAction, type InputSchema } from '../../actions/catalog.ts';
import { costReservations, modelCosts } from '../../db/schema.ts';
import { projectOfTask } from '../../projects/project-repository.ts';
import { currentPeriod } from '../cost-repository.ts';
import { settlePeriod } from './budget-periods.ts';

/** Denial of a second booking of the same call (nothing changes). */
export const ALREADY_BOOKED = 'already_booked';

/** Built by the budget guard of the server after a call, never by a request. */
export interface BookModelCostInput {
  callId: string;
  reservationId: string | null;
  /** Whose budget the call counts against; for people and the system: who called. */
  actorId: string | null;
  caller: EventActor;
  taskId: string | null;
  connector: ModelConnectorKind;
  model: string;
  usage: TokenUsage;
  /** Why the call failed; null when it completed. */
  error: ModelError | null;
  attempts: number;
  price: { source: Exclude<PriceSource, 'none'>; id: string | null; rates: ModelPriceRates } | null;
  /** Upper bound per attempt in tokens, for counts the provider did not report. */
  bound: { inputTokens: number; outputTokens: number } | null;
  /** Fixed estimate when nothing is known but the reservation (orphan after a crash). */
  estimateMicros?: number;
  /** Task_14: the part of the system that called (a system caller only). */
  systemRole?: 'decision_ai' | null;
}

/**
 * Failures where the provider refused before doing any work: without reported
 * tokens they cost nothing (estimated 0). Timeouts, aborts and broken answers
 * may have been billed: they are estimated with the bound.
 */
const NOT_BILLED: readonly ModelError[] = [
  'auth_failed',
  'bad_request',
  'not_found',
  'too_large',
  'rate_limited',
  'overloaded',
  'unavailable',
  'quota_exceeded',
];

/** Flag and amount of a call (research, section 3.2). */
export function priceCall(input: BookModelCostInput): {
  flag: CostFlag;
  amountMicros: number | null;
} {
  if (input.price === null) return { flag: 'unknown', amountMicros: null };
  const { inputTokens, outputTokens } = input.usage;
  if (inputTokens !== null && outputTokens !== null) {
    return {
      flag: 'measured',
      amountMicros: costOfCall(input.price.rates, { inputTokens, outputTokens }),
    };
  }
  if (
    inputTokens === null &&
    outputTokens === null &&
    input.error !== null &&
    NOT_BILLED.includes(input.error)
  ) {
    return { flag: 'estimated', amountMicros: 0 };
  }
  if (input.estimateMicros !== undefined) {
    return { flag: 'estimated', amountMicros: input.estimateMicros };
  }
  const attempts = Math.max(1, input.attempts);
  const bound = input.bound ?? { inputTokens: 0, outputTokens: 0 };
  return {
    flag: 'estimated',
    amountMicros: costOfCall(input.price.rates, {
      inputTokens: inputTokens ?? bound.inputTokens * attempts,
      outputTokens: outputTokens ?? bound.outputTokens * attempts,
    }),
  };
}

const bookSchema: InputSchema<BookModelCostInput> = {
  parse(raw) {
    const value = raw as BookModelCostInput;
    const ok =
      typeof raw === 'object' &&
      raw !== null &&
      typeof value.callId === 'string' &&
      typeof value.connector === 'string' &&
      typeof value.model === 'string' &&
      typeof value.usage === 'object';
    return ok ? { ok: true, value } : { ok: false, errors: { callId: 'invalid_format' } };
  },
  toJsonSchema: () => ({
    type: 'object',
    description: 'Built by the budget guard; not for agents.',
  }),
  sensitiveFields: () => [],
};

/**
 * Action "KI-Kosten buchen" (Task_11), run only by the budget guard after a
 * call: books its cost with the flag measured, estimated or unknown, with the
 * rates it used (never revalued), and settles its reservation: the reserved
 * bound is released and the booked amount counts against the budgets of the
 * period in which the call was reserved.
 */
export const bookModelCostAction = defineAction({
  name: 'model_cost.book',
  description: 'Books the cost of a model call and settles its reservation (model layer only).',
  input: bookSchema,
  permission: 'model_cost.book',
  events: ['model_cost.booked', 'operating_budget.warning_reached', 'operating_budget.exhausted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    let period = await currentPeriod(ctx.scope, ctx.clock);
    if (input.reservationId !== null) {
      // Lock the reservation first: a second booking of the same call waits here.
      await ctx.scope.tx
        .select({ id: costReservations.id })
        .from(costReservations)
        .where(eq(costReservations.id, input.reservationId))
        .for('update');
    }
    // A call is booked once (rule 12): the orphan settlement may have booked a
    // call that was still running elsewhere; its own late booking adds nothing.
    const [booked] = await ctx.scope.tx
      .select({ flag: modelCosts.flag, amountMicros: modelCosts.amountMicros })
      .from(modelCosts)
      .where(eq(modelCosts.callId, input.callId));
    if (booked) throw new ActionDeniedError(ALREADY_BOOKED);
    const { flag, amountMicros } = priceCall(input);
    if (input.reservationId !== null) {
      const [reservation] = await ctx.scope.tx
        .select()
        .from(costReservations)
        .where(
          and(eq(costReservations.id, input.reservationId), isNull(costReservations.settledAt)),
        )
        .for('update');
      if (reservation) {
        period = reservation.period;
        for (const budgetId of [...reservation.budgetIds].sort()) {
          await settlePeriod(
            ctx,
            budgetId,
            period,
            reservation.amountMicros,
            amountMicros ?? 0,
            input.callId,
          );
        }
        await ctx.scope.tx
          .update(costReservations)
          .set({ settledAt: ctx.clock.now() })
          .where(eq(costReservations.id, reservation.id));
      }
    }
    await ctx.scope.tx.insert(modelCosts).values({
      tenantId: ctx.scope.tenantId,
      callId: input.callId,
      reservationId: input.reservationId,
      actorId: input.actorId,
      callerKind: input.caller.kind,
      callerId: input.caller.kind === 'system' ? null : input.caller.id,
      taskId: input.taskId,
      // Task_16: a call for a task of a project counts on the project (older bookings stay).
      projectId: input.taskId ? await projectOfTask(ctx.scope, input.taskId) : null,
      connector: input.connector,
      model: input.model,
      period,
      flag,
      amountMicros,
      currency: 'USD',
      inputTokens: input.usage.inputTokens,
      outputTokens: input.usage.outputTokens,
      priceId: input.price?.id ?? null,
      priceSource: input.price?.source ?? 'none',
      rates: input.price?.rates ?? null,
      bookedAt: ctx.clock.now(),
      systemRole: input.caller.kind === 'system' ? (input.systemRole ?? null) : null,
    });
    await ctx.record({
      subject: { type: 'model_call', id: input.callId },
      payload: {
        callId: input.callId,
        reservationId: input.reservationId,
        actorId: input.actorId,
        taskId: input.taskId,
        projectId: null,
        connector: input.connector,
        period,
        flag,
        amountMicros,
        currency: 'USD',
        usage: { input: input.usage.inputTokens, output: input.usage.outputTokens },
        priceSource: input.price?.source ?? 'none',
        priceId: input.price?.id ?? null,
      },
      // Model names may contain `/`, which the payload does not allow.
      details: { model: input.model },
    });
    return { flag, amountMicros };
  },
});
