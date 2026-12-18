import {
  isShiftHour,
  localHourOf,
  machineHour,
  materialLimit,
  materialUse,
  pickFaultMode,
  repairHours,
  type JsonObject,
} from '@industryfour/core';
import type { ActionOutcome } from '../actions/catalog.ts';
import type { SimulationModule } from '../simulation/simulation-service.ts';
import type { ProductionDue, RecordHourInput } from './actions/production-actions.ts';

/**
 * Task_21: the simulated machines (docs/research/Task_21-produktion-kennzahlen.md).
 * Each step is the hour before the time of the step. First repairs and
 * maintenance move on by the state of their tasks (`production.settle`), then
 * every machine runs its hour through `machineHour` with the random stream of
 * the step, in the order of the machines; the result goes to
 * `production.record_hour` (machine data, orders, material, faults). Shifts,
 * rules of material and kinds of faults come from the scenario.
 */
export const productionModule: SimulationModule = {
  subsystem: 'production',
  phase: 'production',
  async run(ctx) {
    const { scenario } = ctx;
    const factory = scenario.factory;
    const summary: JsonObject = {};
    if (!factory || scenario.machines.length === 0) return summary;

    const settled = (await ctx.act('production.settle', { tick: ctx.tick })) as ActionOutcome<{
      changes: number;
    }>;
    if (settled.status === 'done') summary.settled = settled.result.changes;

    const due = (await ctx.act('production.due', {})) as ActionOutcome<ProductionDue | null>;
    if (due.status !== 'done' || !due.result) return summary;
    const world = due.result;

    const hourStart = new Date(ctx.now.getTime() - 3_600_000);
    const inShift = isShiftHour(
      localHourOf(hourStart, scenario.start.timeZone),
      scenario.production,
    );
    const stock = { ...world.stock };
    const entries: RecordHourInput['machines'] = [];
    let produced = 0;
    let faults = 0;
    for (const machine of world.machines) {
      const order = machine.order;
      const bill = order ? (world.bills[order.productKind] ?? []) : [];
      const limit = order
        ? Math.min(
            Infinity,
            ...bill.map((material) =>
              materialLimit(
                order.produced,
                stock[material.item] ?? 0,
                material.quantity,
                material.per,
              ),
            ),
          )
        : Infinity;
      let supplierFactor = 1000;
      for (const material of bill) {
        const supplier = world.lastSupplier[material.item];
        const rule = factory.materialEffects.find(
          (effect) => effect.item === material.item && effect.supplier === supplier,
        );
        if (rule) supplierFactor = (supplierFactor * rule.scrapFactorPermille) / 1000;
      }
      const result = machineHour({
        rules: machine.rules,
        ageHours: machine.ageHours,
        inShift,
        stop: machine.stop,
        goodNeeded: order ? order.quantity - order.good : null,
        materialLimit: limit,
        supplierFactorPermille: supplierFactor,
        random: ctx.random,
      });
      if (order && result.produced > 0) {
        for (const material of bill) {
          stock[material.item] =
            (stock[material.item] ?? 0) -
            (materialUse(order.produced + result.produced, material.quantity, material.per) -
              materialUse(order.produced, material.quantity, material.per));
        }
      }
      let fault: RecordHourInput['machines'][number]['fault'] = null;
      if (result.failed) {
        const mode = pickFaultMode(
          factory.faultModes.filter((item) => item.machineKind === machine.kind),
          ctx.random.next(),
        );
        fault = {
          modeKey: mode?.key ?? null,
          modeName: mode?.name ?? 'Störung',
          repairHours: repairHours(machine.rules.mttrHours, ctx.random.next()),
        };
        faults += 1;
      }
      produced += result.produced;
      entries.push({ machineId: machine.id, orderId: order?.id ?? null, result, fault });
    }
    const recorded = await ctx.act('production.record_hour', {
      tick: ctx.tick,
      hourStart: hourStart.toISOString(),
      machines: entries,
    });
    if (recorded.status === 'done') {
      if (produced > 0) summary.produced = produced;
      if (faults > 0) summary.faults = faults;
    } else if (recorded.status !== 'denied') {
      summary.problem = recorded.status;
    }
    return summary;
  },
};
