import { periodOf, type JsonObject, type Scenario } from '@industryfour/core';
import { productionModule } from '../production/production-module.ts';
import { marketModule } from '../market/market-module.ts';
import { salesModule } from '../sales/sales-module.ts';
import { suppliersModule } from '../purchasing/suppliers-module.ts';
import type { SimulationModule } from '../simulation/simulation-service.ts';

/**
 * The bank in the step of the simulation (Task_18, phase `bank`, the last of the
 * outside world; docs/research/Task_18-hauptbuch-bank.md, section 5). Every step:
 * open the account with the start capital (first step), book the salaries of a
 * new month and pay what is open, charge the account fee once a month, collect
 * the agent costs so far. Everything runs through actions of the catalog; an
 * action that has nothing to do refuses (`nothing_due`, `already_…`), which is
 * how a repeated step books nothing twice.
 */

/** Monthly salaries of the scenario: the top and every human position (cent). */
export function payrollOf(scenario: Pick<Scenario, 'ceo' | 'staff'>): {
  amountMinor: number;
  positions: number;
} {
  const humans = scenario.staff.filter((position) => position.kind === 'human');
  return {
    amountMinor: humans.reduce(
      (sum, position) => sum + position.salaryMinor,
      scenario.ceo.salaryMinor,
    ),
    positions: humans.length + 1,
  };
}

export const bankModule: SimulationModule = {
  subsystem: 'bank',
  phase: 'bank',
  async run(ctx) {
    const { scenario } = ctx;
    const summary: JsonObject = {};
    const done = (outcome: { status: string }) => outcome.status === 'done';

    if (
      done(
        await ctx.act('bank.open', {
          capitalMinor: scenario.capital.amountMinor,
          currency: scenario.capital.currency,
          transferFeeMinor: scenario.bank.transferFeeMinor,
        }),
      )
    ) {
      summary.opened = true;
    }
    const period = periodOf(ctx.now, scenario.start.timeZone);
    const payroll = payrollOf(scenario);
    if (payroll.amountMinor > 0 && done(await ctx.act('payroll.book', { period, ...payroll }))) {
      summary.payrollBooked = period;
    }
    const paid = await ctx.act('payroll.pay', {});
    if (paid.status === 'done') summary.payroll = (paid.result as { status: string }).status;
    if (scenario.bank.accountFeeMinor > 0) {
      const fee = await ctx.act('bank.charge_fee', {
        period,
        amountMinor: scenario.bank.accountFeeMinor,
      });
      if (fee.status === 'done') summary.accountFee = (fee.result as { status: string }).status;
    }
    const costs = await ctx.act('agent_costs.collect', { usdRatePpm: scenario.bank.usdRatePpm });
    if (costs.status === 'done') summary.agentCosts = (costs.result as { status: string }).status;
    return summary;
  },
};

/**
 * Modules of the outside world a server runs without own ones (Task_18 bank,
 * Task_19 suppliers, Task_20 market); the step sorts them by phase.
 */
export const DEFAULT_SIMULATION_MODULES: readonly SimulationModule[] = [
  suppliersModule,
  productionModule,
  marketModule,
  // Task_26: after the market (orders of the day), before the bank.
  salesModule,
  bankModule,
];
