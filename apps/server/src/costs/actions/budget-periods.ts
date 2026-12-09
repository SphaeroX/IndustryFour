import { sql } from 'drizzle-orm';
import { BUDGET_WARNING_PERCENT, reached } from '@industryfour/core';
import type { ActionContext } from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';

/**
 * The period row of a budget, the one place where money of a budget moves
 * (Task_11). Shared by the actions of ./ (writes are allowed only here).
 */
export interface LockedPeriod {
  budgetId: string;
  actorId: string | null;
  limitMicros: number;
  spentMicros: number;
  reservedMicros: number;
  warnedAt: Date | null;
  exhaustedAt: Date | null;
}

/**
 * Creates the row of the period if needed and locks it until the end of the
 * transaction (`for update`): reservations and settlements of the same budget
 * wait for each other. Callers lock several budgets in the order of their ids.
 */
export async function lockPeriod(
  scope: TenantScope,
  budgetId: string,
  period: string,
): Promise<LockedPeriod> {
  await scope.tx.execute(sql`
    insert into budget_periods (tenant_id, budget_id, period)
    values (${scope.tenantId}, ${budgetId}, ${period})
    on conflict (budget_id, period) do nothing`);
  const result = await scope.tx.execute<{
    budget_id: string;
    actor_id: string | null;
    limit_micros: string;
    spent_micros: string;
    reserved_micros: string;
    warned_at: Date | string | null;
    exhausted_at: Date | string | null;
  }>(sql`
    select p.budget_id, b.actor_id, b.limit_micros, p.spent_micros, p.reserved_micros,
           p.warned_at, p.exhausted_at
    from budget_periods p
    join operating_budgets b on b.id = p.budget_id
    where p.budget_id = ${budgetId} and p.period = ${period}
    for update of p`);
  const row = result.rows[0];
  if (!row) throw new Error('budget period not found');
  return {
    budgetId: row.budget_id,
    actorId: row.actor_id,
    limitMicros: Number(row.limit_micros),
    spentMicros: Number(row.spent_micros),
    reservedMicros: Number(row.reserved_micros),
    warnedAt: row.warned_at === null ? null : new Date(row.warned_at),
    exhaustedAt: row.exhausted_at === null ? null : new Date(row.exhausted_at),
  };
}

/**
 * Releases a reservation and adds the booked amount; records the warning at
 * 80 % and the exhaustion at 100 % once per period.
 */
export async function settlePeriod(
  ctx: ActionContext,
  budgetId: string,
  period: string,
  release: number,
  spend: number,
  callId: string,
): Promise<void> {
  const row = await lockPeriod(ctx.scope, budgetId, period);
  const spent = row.spentMicros + spend;
  const reserved = Math.max(0, row.reservedMicros - release);
  const now = ctx.clock.now().toISOString();
  const warn = row.warnedAt === null && reached(spent, row.limitMicros, BUDGET_WARNING_PERCENT);
  const exhaust = row.exhaustedAt === null && reached(spent, row.limitMicros, 100);
  await ctx.scope.tx.execute(sql`
    update budget_periods
    set spent_micros = ${spent}, reserved_micros = ${reserved},
        warned_at = case when ${warn}::boolean then ${now}::timestamptz else warned_at end,
        exhausted_at = case when ${exhaust}::boolean then ${now}::timestamptz else exhausted_at end
    where budget_id = ${budgetId} and period = ${period}`);
  const payload = {
    budgetId,
    actorId: row.actorId,
    period,
    limitMicros: row.limitMicros,
    spentMicros: spent,
    callId,
  };
  if (warn) {
    await ctx.record({
      name: 'operating_budget.warning_reached',
      subject: { type: 'operating_budget', id: budgetId },
      payload,
    });
  }
  if (exhaust) {
    await ctx.record({
      name: 'operating_budget.exhausted',
      subject: { type: 'operating_budget', id: budgetId },
      payload,
    });
  }
}
