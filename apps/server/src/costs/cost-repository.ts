import { and, desc, eq, isNull, lte, sql } from 'drizzle-orm';
import {
  BUDGET_WARNING_PERCENT,
  checkPermission,
  DEFAULT_MODEL_PRICES,
  defaultPriceOf,
  percentOf,
  periodOf,
  reached,
  type BudgetStateView,
  type Clock,
  type CostCallView,
  type CostTotalsView,
  type ModelConnectorKind,
  type ModelPriceRates,
  type ModelPriceView,
  type Scope,
} from '@industryfour/core';
import { findHelper } from '../agents/helper-repository.ts';
import { companyNow } from '../simulation/company-time.ts';
import type { TenantScope } from '../db/database.ts';
import { actors, budgetPeriods, modelPrices, operatingBudgets, tenants } from '../db/schema.ts';
import { findActorPlace, listUnitNodes, loadHolder } from '../permissions/permission-repository.ts';

/** Reads of Task_11: prices, budgets, periods and the overview. Writes live in ./actions. */

export async function tenantTimeZone(scope: TenantScope): Promise<string> {
  const [row] = await scope.tx
    .select({ timeZone: tenants.timeZone })
    .from(tenants)
    .where(eq(tenants.id, scope.tenantId));
  return row?.timeZone ?? 'Europe/Berlin';
}

/** The budget month of the company; a simulated company counts on its own clock (Task_17). */
export async function currentPeriod(scope: TenantScope, clock: Clock): Promise<string> {
  return periodOf(await companyNow(scope, clock), await tenantTimeZone(scope));
}

export type PriceFound =
  | { source: 'company'; id: string; rates: ModelPriceRates }
  | { source: 'default'; id: null; rates: ModelPriceRates };

const RATE_COLUMNS = {
  inputMicrosPerMTok: modelPrices.inputMicrosPerMTok,
  outputMicrosPerMTok: modelPrices.outputMicrosPerMTok,
  cacheWrite5mMicrosPerMTok: modelPrices.cacheWrite5mMicrosPerMTok,
  cacheWrite1hMicrosPerMTok: modelPrices.cacheWrite1hMicrosPerMTok,
  cacheReadMicrosPerMTok: modelPrices.cacheReadMicrosPerMTok,
};

function ratesOf(row: ModelPriceRates): ModelPriceRates {
  return {
    inputMicrosPerMTok: row.inputMicrosPerMTok,
    outputMicrosPerMTok: row.outputMicrosPerMTok,
    cacheWrite5mMicrosPerMTok: row.cacheWrite5mMicrosPerMTok,
    cacheWrite1hMicrosPerMTok: row.cacheWrite1hMicrosPerMTok,
    cacheReadMicrosPerMTok: row.cacheReadMicrosPerMTok,
  };
}

/**
 * The price of a model at a moment: the company entry with the latest
 * `valid_from` not after it, else the shipped start value, else none.
 */
export async function findPrice(
  scope: TenantScope,
  connector: ModelConnectorKind,
  model: string,
  at: Date,
): Promise<PriceFound | null> {
  const [row] = await scope.tx
    .select({ id: modelPrices.id, ...RATE_COLUMNS })
    .from(modelPrices)
    .where(
      and(
        eq(modelPrices.tenantId, scope.tenantId),
        eq(modelPrices.connector, connector),
        eq(modelPrices.model, model),
        lte(modelPrices.validFrom, at),
      ),
    )
    .orderBy(desc(modelPrices.validFrom), desc(modelPrices.createdAt))
    .limit(1);
  if (row) return { source: 'company', id: row.id, rates: ratesOf(row) };
  const fallback = defaultPriceOf(connector, model);
  return fallback ? { source: 'default', id: null, rates: ratesOf(fallback) } : null;
}

export interface BudgetRow {
  id: string;
  actorId: string | null;
  limitMicros: number;
}

/** Budgets that apply to a call: the owner's (an agent) and the company cap, ordered by id. */
export async function applicableBudgets(
  scope: TenantScope,
  ownerId: string | null,
): Promise<{ own: BudgetRow | null; cap: BudgetRow | null }> {
  const rows = await scope.tx
    .select({
      id: operatingBudgets.id,
      actorId: operatingBudgets.actorId,
      limitMicros: operatingBudgets.limitMicros,
    })
    .from(operatingBudgets)
    .where(
      and(
        eq(operatingBudgets.tenantId, scope.tenantId),
        ownerId === null
          ? isNull(operatingBudgets.actorId)
          : sql`(${operatingBudgets.actorId} is null or ${operatingBudgets.actorId} = ${ownerId})`,
      ),
    );
  return {
    own: rows.find((row) => row.actorId !== null) ?? null,
    cap: rows.find((row) => row.actorId === null) ?? null,
  };
}

/**
 * Whose budget a call counts against: an agent's own; a time-limited helper's
 * calls count against its creator (Task_15: helpers have no budget of their own).
 */
export async function budgetOwnerOf(
  scope: TenantScope,
  caller: { kind: string; id?: string },
): Promise<string | null> {
  if (caller.kind !== 'agent' || !caller.id) return null;
  const helper = await findHelper(scope, caller.id);
  return helper ? helper.creatorId : caller.id;
}

export function budgetState(
  budget: BudgetRow,
  period: { spentMicros: number; reservedMicros: number; exhaustedAt: Date | null } | undefined,
): BudgetStateView {
  const spentMicros = period?.spentMicros ?? 0;
  return {
    budgetId: budget.id,
    limitMicros: budget.limitMicros,
    spentMicros,
    reservedMicros: period?.reservedMicros ?? 0,
    currency: 'USD',
    percent: percentOf(spentMicros, budget.limitMicros),
    warning: reached(spentMicros, budget.limitMicros, BUDGET_WARNING_PERCENT),
    exhausted:
      (period?.exhaustedAt ?? null) !== null || reached(spentMicros, budget.limitMicros, 100),
  };
}

/** What the viewer may see of costs: everything, or the actors at its places. */
export interface CostVisibility {
  companyWide: boolean;
  sees(actorId: string | null): boolean;
}

export async function costVisibility(
  scope: TenantScope,
  viewerId: string,
): Promise<CostVisibility> {
  const holder = await loadHolder(scope, { kind: 'human', id: viewerId });
  const units = await listUnitNodes(scope);
  const allowedAt = (location: Scope) =>
    holder !== null && checkPermission(holder, 'cost.read', [location], units).allowed;
  const companyWide = allowedAt({ type: 'tenant' });
  const places = new Map<string, boolean>();
  const rows = await scope.tx
    .select({ id: actors.id, orgUnitId: actors.orgUnitId })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));
  for (const row of rows) {
    places.set(
      row.id,
      companyWide ||
        allowedAt(row.orgUnitId ? { type: 'org_unit', id: row.orgUnitId } : { type: 'tenant' }),
    );
  }
  return {
    companyWide,
    sees: (actorId) => (actorId === null ? companyWide : (places.get(actorId) ?? false)),
  };
}

/** Whether an actor id belongs to this company (for input checks). */
export async function actorKindOf(
  scope: TenantScope,
  actorId: string,
): Promise<'human' | 'agent' | null> {
  return (await findActorPlace(scope, actorId))?.kind ?? null;
}

export interface CostBookingRow {
  callId: string;
  bookedAt: Date;
  actorId: string | null;
  actorName: string | null;
  actorKind: 'human' | 'agent' | null;
  taskId: string | null;
  taskTitle: string | null;
  /** Task_16: the project the call was booked on. */
  projectId: string | null;
  projectName: string | null;
  connector: ModelConnectorKind;
  model: string;
  flag: CostCallView['flag'];
  amountMicros: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  priceSource: CostCallView['priceSource'];
  /** Task_14: the decision AI (system calls only). */
  systemRole: 'decision_ai' | null;
}

export async function bookingsOf(scope: TenantScope, period: string): Promise<CostBookingRow[]> {
  const result = await scope.tx.execute<{
    call_id: string;
    booked_at: Date | string;
    actor_id: string | null;
    actor_name: string | null;
    actor_kind: 'human' | 'agent' | null;
    task_id: string | null;
    task_title: string | null;
    project_id: string | null;
    project_name: string | null;
    connector: ModelConnectorKind;
    model: string;
    flag: CostCallView['flag'];
    amount_micros: string | null;
    input_tokens: number | null;
    output_tokens: number | null;
    price_source: CostCallView['priceSource'];
    system_role: 'decision_ai' | null;
  }>(sql`
    select c.call_id, c.booked_at, c.actor_id, a.display_name as actor_name,
           a.kind as actor_kind, c.task_id, t.title as task_title, c.project_id,
           p.name as project_name, c.connector, c.model,
           c.flag, c.amount_micros, c.input_tokens, c.output_tokens, c.price_source,
           c.system_role
    from model_costs c
    left join actors a on a.tenant_id = c.tenant_id and a.id = c.actor_id
    left join tasks t on t.tenant_id = c.tenant_id and t.id = c.task_id
    left join projects p on p.tenant_id = c.tenant_id and p.id = c.project_id
    where c.tenant_id = ${scope.tenantId} and c.period = ${period}
    order by c.booked_at desc, c.created_seq desc`);
  return result.rows.map((row) => ({
    callId: row.call_id,
    bookedAt: new Date(row.booked_at),
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorKind: row.actor_kind,
    taskId: row.task_id,
    taskTitle: row.task_title,
    projectId: row.project_id,
    projectName: row.project_name,
    connector: row.connector,
    model: row.model,
    flag: row.flag,
    amountMicros: row.amount_micros === null ? null : Number(row.amount_micros),
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    priceSource: row.price_source,
    systemRole: row.system_role,
  }));
}

export function emptyTotals(): CostTotalsView {
  return { measuredMicros: 0, estimatedMicros: 0, unknownCalls: 0, calls: 0 };
}

export function addBooking(totals: CostTotalsView, row: CostBookingRow): void {
  totals.calls += 1;
  if (row.flag === 'unknown') totals.unknownCalls += 1;
  else if (row.flag === 'measured') totals.measuredMicros += row.amountMicros ?? 0;
  else totals.estimatedMicros += row.amountMicros ?? 0;
}

export async function budgetsWithPeriod(scope: TenantScope, period: string) {
  return scope.tx
    .select({
      id: operatingBudgets.id,
      actorId: operatingBudgets.actorId,
      limitMicros: operatingBudgets.limitMicros,
      spentMicros: budgetPeriods.spentMicros,
      reservedMicros: budgetPeriods.reservedMicros,
      exhaustedAt: budgetPeriods.exhaustedAt,
    })
    .from(operatingBudgets)
    .leftJoin(
      budgetPeriods,
      and(eq(budgetPeriods.budgetId, operatingBudgets.id), eq(budgetPeriods.period, period)),
    )
    .where(eq(operatingBudgets.tenantId, scope.tenantId));
}

/** Periods with bookings or budget movements, newest first. */
export async function knownPeriods(scope: TenantScope): Promise<string[]> {
  const result = await scope.tx.execute<{ period: string }>(sql`
    select period from model_costs where tenant_id = ${scope.tenantId}
    union select period from budget_periods where tenant_id = ${scope.tenantId}
    order by period desc`);
  return result.rows.map((row) => row.period);
}

/** The price list as shown: company entries (newest first) and start values. */
export async function priceList(scope: TenantScope, now: Date): Promise<ModelPriceView[]> {
  const rows = await scope.tx
    .select()
    .from(modelPrices)
    .where(eq(modelPrices.tenantId, scope.tenantId))
    .orderBy(desc(modelPrices.validFrom), desc(modelPrices.createdAt));
  const active = new Set<string>();
  const views: ModelPriceView[] = [];
  for (const row of rows) {
    const key = `${row.connector} ${row.model}`;
    const isActive = row.validFrom <= now && !active.has(key);
    if (isActive) active.add(key);
    views.push({
      id: row.id,
      source: 'company',
      connector: row.connector,
      model: row.model,
      validFrom: row.validFrom.toISOString(),
      currency: row.currency,
      ...ratesOf(row),
      checkedOn: row.checkedOn,
      note: row.note,
      active: isActive,
    });
  }
  for (const price of DEFAULT_MODEL_PRICES) {
    const key = `${price.connector} ${price.model}`;
    views.push({
      id: null,
      source: 'default',
      connector: price.connector,
      model: price.model,
      validFrom: null,
      currency: price.currency,
      ...ratesOf(price),
      checkedOn: price.checkedOn,
      note: price.note,
      active: !active.has(key),
    });
  }
  return views;
}
