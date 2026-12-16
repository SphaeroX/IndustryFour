import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  RESERVATION_INPUT_ALLOWANCE,
  reservationBound,
  utf8Length,
  type Clock,
  type EventActor,
  type ModelRequest,
} from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import { withTenant, type Database } from '../db/database.ts';
import { costReservations } from '../db/schema.ts';
import type { ModelGuard } from '../models/model-layer.ts';
import { ALREADY_BOOKED, type BookModelCostInput } from './actions/book-model-cost.ts';
import { applicableBudgets, budgetOwnerOf, findPrice, type PriceFound } from './cost-repository.ts';
import { companyNow } from '../simulation/company-time.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Who a booking is shown for: the budget owner, else whoever called. */
/** Task_14: calls of the decision AI (system, reason `decision.*`) are shown on their own line. */
function systemRoleOf(request: { caller: EventActor; reason: { code: string } }) {
  return request.caller.kind === 'system' && request.reason.code.startsWith('decision.')
    ? ('decision_ai' as const)
    : null;
}

function actorOf(caller: EventActor): string | null {
  // Task_15: a helper's call is booked as its own (audit trail, cost list); the
  // budget it counts against is its creator's (the reservation names it).
  return caller.kind === 'system' ? null : caller.id;
}

function taskOf(request: ModelRequest): string | null {
  const taskId = request.reason.taskId;
  return taskId !== undefined && UUID.test(taskId) ? taskId : null;
}

interface Pending {
  price: PriceFound | null;
  bound: { inputTokens: number; outputTokens: number } | null;
  ownerId: string | null;
}

/**
 * The budget guard (Task_11) on the model layer. Before a call: finds the price
 * and the budgets that apply, refuses an agent without a budget and a cloud
 * model without a price while a budget applies, and reserves an upper bound of
 * the cost through `model_cost.reserve` (refused there when it does not fit).
 * After the call: books the cost through `model_cost.book`, which settles the
 * reservation. Both run as the system in short transactions of their own, so
 * no lock is held while the provider answers.
 */
export function createBudgetGuard(options: {
  db: Database;
  catalog: ActionCatalog;
  clock: Clock;
}): ModelGuard {
  const pending = new Map<string, Pending>();

  return {
    async before(info, size) {
      const { ownerId, price, budgets } = await withTenant(
        options.db,
        info.tenantId,
        async (scope) => {
          const owner = await budgetOwnerOf(scope, info.request.caller);
          return {
            ownerId: owner,
            // A simulated company counts prices on its own clock (Task_17).
            price: await findPrice(
              scope,
              info.connector,
              info.model,
              await companyNow(scope, options.clock),
            ),
            budgets: await applicableBudgets(scope, owner),
          };
        },
      );
      const inputBytes = utf8Length(
        size.system + JSON.stringify(size.messages) + JSON.stringify(size.tools),
      );
      const bound = {
        inputTokens: inputBytes + RESERVATION_INPUT_ALLOWANCE,
        outputTokens: size.maxOutputTokens,
      };
      pending.set(info.callId, { price, bound, ownerId });
      const forget = <T>(answer: T) => {
        pending.delete(info.callId);
        return answer;
      };

      if (ownerId !== null && budgets.own === null) return forget({ ok: false, code: 'no_budget' });
      const budgetIds = [budgets.own, budgets.cap].flatMap((b) => (b ? [b.id] : []));
      if (budgetIds.length === 0) return { ok: true };
      if (price === null) {
        // A local model without a price runs (booked "unknown"); a cloud model never silently.
        return info.connector === 'local'
          ? { ok: true }
          : forget({ ok: false, code: 'price_missing' });
      }
      const amountMicros = reservationBound(price.rates, {
        inputBytes,
        maxOutputTokens: size.maxOutputTokens,
        maxAttempts: size.maxAttempts,
      });
      const outcome = await options.catalog.run(
        options.db,
        info.tenantId,
        { actor: { kind: 'system' } },
        'model_cost.reserve',
        {
          callId: info.callId,
          budgetIds,
          amountMicros,
          call: {
            actorId: actorOf(info.request.caller),
            caller: info.request.caller,
            taskId: taskOf(info.request),
            connector: info.connector,
            model: info.model,
            price,
          },
        },
      );
      if (outcome.status === 'denied') return forget({ ok: false, code: outcome.reason });
      if (outcome.status !== 'done') throw new Error(`reservation failed: ${outcome.status}`);
      const result = outcome.result as
        { ok: true; reservationId: string } | { ok: false; code: string };
      if (!result.ok) return forget({ ok: false, code: result.code });
      return { ok: true, reservation: result.reservationId };
    },

    async after(info) {
      const known = pending.get(info.callId);
      pending.delete(info.callId);
      const caller = info.request.caller;
      const input: BookModelCostInput = {
        callId: info.callId,
        reservationId: info.reservation ?? null,
        actorId: actorOf(caller),
        caller,
        taskId: taskOf(info.request),
        connector: info.connector,
        model: info.model,
        usage: info.usage,
        error: info.error ?? null,
        attempts: info.attempts,
        price: known?.price ?? null,
        bound: known?.bound ?? null,
        systemRole: systemRoleOf(info.request),
      };
      const outcome = await options.catalog.run(
        options.db,
        info.tenantId,
        { actor: { kind: 'system' } },
        'model_cost.book',
        input,
      );
      const settledElsewhere = outcome.status === 'denied' && outcome.reason === ALREADY_BOOKED;
      if (outcome.status !== 'done' && !settledElsewhere) {
        throw new Error(`cost not booked: ${outcome.status}`);
      }
    },
  };
}

/**
 * Settles reservations left open by a crash between reserving and settling
 * (server start; version 1 runs one server process). They are booked like an
 * abort without reported tokens: estimated with the reserved bound. Returns the
 * number of settled reservations. With `tenantId` only that company (tests
 * share one database and must not settle the running calls of others). A call
 * that books itself afterwards books nothing twice (`model_cost.book`).
 */
export async function settleOrphanedReservations(
  db: Database,
  catalog: ActionCatalog,
  options: { tenantId?: string } = {},
): Promise<number> {
  const tenants = await db.execute<{ tenant_id: string }>(
    sql`select cost_reservations_open_tenants as tenant_id from cost_reservations_open_tenants()`,
  );
  let count = 0;
  for (const { tenant_id: tenantId } of tenants.rows) {
    if (options.tenantId !== undefined && tenantId !== options.tenantId) continue;
    const open = await withTenant(db, tenantId, (scope) =>
      scope.tx
        .select()
        .from(costReservations)
        .where(and(eq(costReservations.tenantId, tenantId), isNull(costReservations.settledAt))),
    );
    for (const reservation of open) {
      const input: BookModelCostInput = {
        callId: reservation.callId,
        reservationId: reservation.id,
        actorId: reservation.actorId,
        caller:
          reservation.callerKind === 'system' || reservation.callerId === null
            ? { kind: 'system' }
            : { kind: reservation.callerKind, id: reservation.callerId },
        taskId: reservation.taskId,
        connector: reservation.connector,
        model: reservation.model,
        usage: { inputTokens: null, outputTokens: null },
        error: 'cancelled',
        attempts: 1,
        price: {
          source: reservation.priceSource,
          id: reservation.priceId,
          rates: reservation.rates,
        },
        bound: null,
        estimateMicros: reservation.amountMicros,
      };
      const outcome = await catalog.run(
        db,
        tenantId,
        { actor: { kind: 'system' } },
        'model_cost.book',
        input,
      );
      if (outcome.status === 'done') count += 1;
    }
  }
  return count;
}
