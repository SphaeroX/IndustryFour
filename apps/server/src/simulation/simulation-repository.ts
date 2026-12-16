import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { TenantScope } from '../db/database.ts';
import { actors, agentStops, simulationRuns } from '../db/schema.ts';
import { budgetsWithPeriod, currentPeriod } from '../costs/cost-repository.ts';
import { fixedClock } from '@industryfour/core';

export type SimulationRunRow = typeof simulationRuns.$inferSelect;

/** The simulation run of the company, if it was started from a scenario (Task_17). */
export async function findRun(scope: TenantScope): Promise<SimulationRunRow | null> {
  const [run] = await scope.tx
    .select()
    .from(simulationRuns)
    .where(eq(simulationRuns.tenantId, scope.tenantId));
  return run ?? null;
}

export { simulationTimeOf } from './company-time.ts';

/** The active emergency stop of the whole company with who and when, if any (Task_12). */
export async function companyStop(
  scope: TenantScope,
): Promise<{ stoppedAt: Date; byName: string | null } | null> {
  const [stop] = await scope.tx
    .select({ stoppedAt: agentStops.stoppedAt, byName: actors.displayName })
    .from(agentStops)
    .leftJoin(
      actors,
      and(eq(actors.tenantId, agentStops.tenantId), eq(actors.id, agentStops.stoppedBy)),
    )
    .where(
      and(
        eq(agentStops.tenantId, scope.tenantId),
        eq(agentStops.targetType, 'tenant'),
        isNull(agentStops.resumedAt),
      ),
    )
    .orderBy(desc(agentStops.stoppedAt))
    .limit(1);
  return stop ?? null;
}

/** Whether an emergency stop for the whole company is active (Task_12). */
export async function companyStopped(scope: TenantScope): Promise<boolean> {
  const [stop] = await scope.tx
    .select({ id: agentStops.id })
    .from(agentStops)
    .where(
      and(
        eq(agentStops.tenantId, scope.tenantId),
        eq(agentStops.targetType, 'tenant'),
        isNull(agentStops.resumedAt),
      ),
    )
    .limit(1);
  return stop !== undefined;
}

export interface CompanyCap {
  limitMicros: number;
  spentMicros: number;
  exhausted: boolean;
}

/** The company's upper limit of model costs in the current month of its clock (Task_11). */
export async function companyCap(scope: TenantScope, now: Date): Promise<CompanyCap | null> {
  const period = await currentPeriod(scope, fixedClock(now));
  const cap = (await budgetsWithPeriod(scope, period)).find((row) => row.actorId === null);
  if (!cap) return null;
  const spentMicros = cap.spentMicros ?? 0;
  return {
    limitMicros: cap.limitMicros,
    spentMicros,
    exhausted:
      spentMicros + (cap.reservedMicros ?? 0) >= cap.limitMicros || cap.exhaustedAt !== null,
  };
}

/** Real model costs of the run (every booking of the company), today on the company's clock. */
export interface RunCosts {
  measuredMicros: number;
  estimatedMicros: number;
  todayMicros: number;
  calls: number;
}

export async function runCosts(scope: TenantScope, now: Date, timeZone: string): Promise<RunCosts> {
  const result = await scope.tx.execute<{
    measured: string;
    estimated: string;
    today: string;
    calls: string;
  }>(sql`
    select coalesce(sum(amount_micros) filter (where flag = 'measured'), 0) as measured,
           coalesce(sum(amount_micros) filter (where flag <> 'measured'), 0) as estimated,
           coalesce(sum(amount_micros) filter (
             where (booked_at at time zone ${timeZone})::date
                 = (${now.toISOString()}::timestamptz at time zone ${timeZone})::date), 0) as today,
           count(*) as calls
    from model_costs where tenant_id = ${scope.tenantId}`);
  const row = result.rows[0]!;
  return {
    measuredMicros: Number(row.measured),
    estimatedMicros: Number(row.estimated),
    todayMicros: Number(row.today),
    calls: Number(row.calls),
  };
}
