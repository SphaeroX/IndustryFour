import { eq } from 'drizzle-orm';
import {
  PERIOD_PATTERN,
  type ActorCostView,
  type Clock,
  type CostOverviewView,
  type ProjectCostView,
  type SystemCostView,
  type TaskCostView,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors } from '../db/schema.ts';
import {
  addBooking,
  bookingsOf,
  budgetState,
  budgetsWithPeriod,
  costVisibility,
  currentPeriod,
  emptyTotals,
  knownPeriods,
  tenantTimeZone,
} from './cost-repository.ts';

/** How many single calls the overview lists. */
const RECENT_CALLS = 20;

export function isPeriod(value: unknown): value is string {
  return typeof value === 'string' && PERIOD_PATTERN.test(value);
}

/**
 * Costs and budgets of one period as the viewer may see them (`cost.read` at
 * the place of each actor; company totals and the cap only company-wide).
 */
export async function costOverviewView(
  scope: TenantScope,
  clock: Clock,
  viewerId: string,
  requested: string | undefined,
  permissions: CostOverviewView['permissions'],
): Promise<CostOverviewView> {
  const now = await currentPeriod(scope, clock);
  const period = requested ?? now;
  const visibility = await costVisibility(scope, viewerId);
  const rows = (await bookingsOf(scope, period)).filter((row) => visibility.sees(row.actorId));
  const budgets = await budgetsWithPeriod(scope, period);
  const people = await scope.tx
    .select({
      id: actors.id,
      displayName: actors.displayName,
      kind: actors.kind,
      status: actors.status,
    })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));

  const lines = new Map<string, ActorCostView>();
  for (const person of people) {
    if (!visibility.sees(person.id)) continue;
    const budget = budgets.find((row) => row.actorId === person.id);
    // Agents always appear (their budget bar); people only with costs.
    if (person.kind !== 'agent' && !rows.some((row) => row.actorId === person.id)) continue;
    lines.set(person.id, {
      actorId: person.id,
      displayName: person.displayName,
      kind: person.kind,
      budget: budget ? budgetState(budget, periodOf(budget)) : null,
      ...emptyTotals(),
    });
  }
  const totals = emptyTotals();
  const tasks = new Map<string, TaskCostView>();
  const systems = new Map<string, SystemCostView>();
  const projectLines = new Map<string, ProjectCostView>();
  for (const row of rows) {
    if (row.projectId !== null) {
      let line = projectLines.get(row.projectId);
      if (!line) {
        line = { projectId: row.projectId, name: row.projectName ?? '', ...emptyTotals() };
        projectLines.set(row.projectId, line);
      }
      addBooking(line, row);
    }
    addBooking(totals, row);
    if (row.systemRole !== null) {
      let line = systems.get(row.systemRole);
      if (!line) {
        line = { role: row.systemRole, ...emptyTotals() };
        systems.set(row.systemRole, line);
      }
      addBooking(line, row);
    }
    if (row.actorId !== null) {
      const line = lines.get(row.actorId);
      if (line) addBooking(line, row);
    }
    if (row.taskId !== null) {
      let task = tasks.get(row.taskId);
      if (!task) {
        task = { taskId: row.taskId, title: row.taskTitle, ...emptyTotals() };
        tasks.set(row.taskId, task);
      }
      addBooking(task, row);
    }
  }
  const cap = budgets.find((row) => row.actorId === null);
  const periods = [...new Set([now, ...(await knownPeriods(scope))])].sort().reverse();
  return {
    period,
    periods,
    timeZone: await tenantTimeZone(scope),
    currency: 'USD',
    company: cap && visibility.companyWide ? budgetState(cap, periodOf(cap)) : null,
    totals,
    actors: [...lines.values()].sort(
      (a, b) =>
        Number(b.kind === 'agent') - Number(a.kind === 'agent') ||
        a.displayName.localeCompare(b.displayName, 'de'),
    ),
    systems: [...systems.values()],
    tasks: [...tasks.values()].sort(
      (a, b) => b.measuredMicros + b.estimatedMicros - (a.measuredMicros + a.estimatedMicros),
    ),
    projects: [...projectLines.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')),
    recent: rows.slice(0, RECENT_CALLS).map((row) => ({
      callId: row.callId,
      bookedAt: row.bookedAt.toISOString(),
      actorId: row.actorId,
      actorName: row.actorName,
      taskId: row.taskId,
      connector: row.connector,
      model: row.model,
      flag: row.flag,
      amountMicros: row.amountMicros,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      priceSource: row.priceSource,
    })),
    permissions,
  };
}

function periodOf(row: {
  spentMicros: number | null;
  reservedMicros: number | null;
  exhaustedAt: Date | null;
}) {
  return row.spentMicros === null
    ? undefined
    : {
        spentMicros: row.spentMicros,
        reservedMicros: row.reservedMicros ?? 0,
        exhaustedAt: row.exhaustedAt,
      };
}
