import { eq } from 'drizzle-orm';
import type { Clock } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { simulationRuns } from '../db/schema.ts';

/**
 * The clock of the company (Task_17): its simulation time while it has a run,
 * otherwise null (the company lives on real time). Read inside the transaction
 * of the caller; time stands still inside a step.
 */
export async function simulationTimeOf(scope: TenantScope): Promise<Date | null> {
  const [run] = await scope.tx
    .select({ simTime: simulationRuns.simTime })
    .from(simulationRuns)
    .where(eq(simulationRuns.tenantId, scope.tenantId));
  return run?.simTime ?? null;
}

/** "Now" for the company: simulation time in a simulated company, else the given clock. */
export async function companyNow(scope: TenantScope, clock: Clock): Promise<Date> {
  return (await simulationTimeOf(scope)) ?? clock.now();
}
