import { describe, expect, it } from 'vitest';
import {
  covers,
  effectiveRate,
  expectedFailures,
  failureProbability,
  isShiftHour,
  machineHour,
  materialLimit,
  materialUse,
  oeeOf,
  pickFaultMode,
  repairHours,
  scrapCount,
  scrapRate,
  splitMix64,
  totalsOf,
  weibullScaleHours,
  withMachines,
  type MachineRules,
  type Random,
} from '@industryfour/core';
import {
  MATERIAL,
  OEE_MAINTENANCE,
  OEE_MATERIAL,
  OEE_SHIFT,
  OEE_SUMS,
  REPAIR,
  SCRAP,
  SPEED,
  WEAR,
} from '../../fixtures/production/oracle.ts';

// Task_21: the rules of the machines and the OEE without a database
// (docs/research/Task_21-produktion-kennzahlen.md).

/** A random stream that returns the given numbers in order. */
function scripted(values: number[]): Random {
  let index = 0;
  const next = () => {
    if (index >= values.length) throw new Error('script exhausted');
    return values[index++]!;
  };
  return { next, nextBigInt: () => 0n, int: (min) => min };
}

const RULES: MachineRules = {
  capacityPerHour: 1800,
  mtbfHours: WEAR.mtbfHours,
  mttrHours: REPAIR.mttrHours,
  scrapRatePermille: 0,
  speedLossPermille: 0,
  wearScrapPermille: 0,
  maintenanceHours: 4,
};

describe('overall equipment effectiveness (ISO 22400-2)', () => {
  it('gives the hand-calculated factors of one shift (P-1)', () => {
    const figure = oeeOf(OEE_SHIFT.totals, OEE_SHIFT.capacityPerHour);
    expect(figure.availability).toBeCloseTo(OEE_SHIFT.availability, 12);
    expect(figure.performance).toBeCloseTo(OEE_SHIFT.performance, 12);
    expect(figure.quality).toBeCloseTo(OEE_SHIFT.quality, 12);
    expect(figure.oee).toBeCloseTo(OEE_SHIFT.oee, 12);
  });

  it('does not count planned maintenance against the figure (P-2)', () => {
    expect(oeeOf(OEE_MAINTENANCE.totals, OEE_MAINTENANCE.capacityPerHour).oee).toBeCloseTo(
      OEE_MAINTENANCE.oee,
      12,
    );
  });

  it('gives no figure without planned busy time, production or pieces (P-3)', () => {
    expect(
      oeeOf({ plannedBusyMinutes: 0, productionMinutes: 0, produced: 0, good: 0 }, 1800),
    ).toEqual({ availability: null, performance: null, quality: null, oee: null });
    const stopped = oeeOf(
      { plannedBusyMinutes: 60, productionMinutes: 0, produced: 0, good: 0 },
      1800,
    );
    expect(stopped.availability).toBe(0);
    expect(stopped.performance).toBeNull();
    expect(stopped.quality).toBeNull();
    expect(stopped.oee).toBe(0);
  });

  it('counts a lack of material as unplanned downtime (P-4)', () => {
    const hours = [];
    for (let hour = 0; hour < 8; hour++) {
      const limit = hour === 0 ? 0 : hour === 1 ? 900 : Infinity;
      hours.push(
        machineHour({
          rules: RULES,
          ageHours: 0,
          inShift: true,
          stop: null,
          goodNeeded: 1_000_000,
          materialLimit: limit,
          supplierFactorPermille: 1000,
          random: scripted([0.5, 0.99]),
        }),
      );
    }
    expect(hours[0]!.state).toBe('no_material');
    const totals = totalsOf(hours);
    expect(totals.plannedBusyMinutes).toBe(OEE_MATERIAL.plannedBusyMinutes);
    expect(totals.productionMinutes).toBe(OEE_MATERIAL.productionMinutes);
    expect(totals.produced).toBe(OEE_MATERIAL.produced);
    const figure = oeeOf(totals, OEE_MATERIAL.capacityPerHour);
    expect(figure.availability).toBeCloseTo(OEE_MATERIAL.availability, 12);
    expect(figure.oee).toBeCloseTo(OEE_MATERIAL.oee, 12);
  });

  it('takes the figure of a period from sums, not from the mean of hours (P-5)', () => {
    const totals = OEE_SUMS.hours.reduce(
      (sum, hour) => ({
        plannedBusyMinutes: sum.plannedBusyMinutes + hour.plannedBusyMinutes,
        productionMinutes: sum.productionMinutes + hour.productionMinutes,
        produced: sum.produced + hour.produced,
        good: sum.good + hour.good,
      }),
      { plannedBusyMinutes: 0, productionMinutes: 0, produced: 0, good: 0 },
    );
    expect(oeeOf(totals, OEE_SUMS.capacityPerHour).oee).toBeCloseTo(OEE_SUMS.oee, 12);
    const mean =
      OEE_SUMS.hours
        .map((hour) => oeeOf(hour, OEE_SUMS.capacityPerHour).oee!)
        .reduce((a, b) => a + b, 0) / OEE_SUMS.hours.length;
    expect(mean).toBeCloseTo(OEE_SUMS.meanOfHours, 12);
  });

  it('leaves hours without an order or outside the shifts out of the planned time', () => {
    const base = {
      rules: RULES,
      ageHours: 0,
      stop: null,
      materialLimit: Infinity,
      supplierFactorPermille: 1000,
    };
    const noOrder = machineHour({
      ...base,
      inShift: true,
      goodNeeded: null,
      random: scripted([]),
    });
    const night = machineHour({ ...base, inShift: false, goodNeeded: 500, random: scripted([]) });
    for (const hour of [noOrder, night]) {
      expect(hour.state).toBe('idle');
      expect(hour.plannedMinutes).toBe(0);
      expect(hour.produced).toBe(0);
    }
    const maintenance = machineHour({
      ...base,
      inShift: true,
      stop: 'maintenance',
      goodNeeded: 500,
      random: scripted([]),
    });
    expect(maintenance).toMatchObject({ plannedMinutes: 60, plannedDownMinutes: 60, produced: 0 });
    const fault = machineHour({
      ...base,
      inShift: true,
      stop: 'fault',
      goodNeeded: 500,
      random: scripted([]),
    });
    expect(fault).toMatchObject({ plannedMinutes: 60, unplannedDownMinutes: 60, produced: 0 });
  });

  it('ends an order inside the hour without counting the rest as a loss', () => {
    const hour = machineHour({
      rules: RULES,
      ageHours: 0,
      inShift: true,
      stop: null,
      goodNeeded: 900,
      materialLimit: Infinity,
      supplierFactorPermille: 1000,
      random: scripted([0.5, 0.99]),
    });
    expect(hour).toMatchObject({
      state: 'running',
      produced: 900,
      productionMinutes: 30,
      plannedMinutes: 30,
      unplannedDownMinutes: 0,
    });
  });
});

describe('wear and failures (Weibull, shape 2)', () => {
  it('takes the scale from the MTBF (W-1)', () => {
    expect(weibullScaleHours(WEAR.mtbfHours)).toBeCloseTo(WEAR.scaleHours, 9);
  });

  it('gives the failure probability of one hour by age (W-2, W-3, W-6)', () => {
    expect(failureProbability(0, 1, WEAR.mtbfHours)).toBeCloseTo(WEAR.probabilityNew, 15);
    expect(failureProbability(160, 1, WEAR.mtbfHours)).toBeCloseTo(WEAR.probabilityAt160, 12);
    expect(failureProbability(160, 1, WEAR.mtbfHours)).toBeGreaterThan(
      failureProbability(0, 1, WEAR.mtbfHours),
    );
    expect(failureProbability(80, 0, WEAR.mtbfHours)).toBe(0);
  });

  it('gives the expected failures with and without maintenance (W-4, W-5)', () => {
    expect(expectedFailures(WEAR.operatingHours, WEAR.mtbfHours, null)).toBeCloseTo(
      WEAR.expectedWithout,
      9,
    );
    expect(expectedFailures(WEAR.operatingHours, WEAR.mtbfHours, 160)).toBeCloseTo(
      WEAR.expectedEvery160,
      9,
    );
    expect(expectedFailures(WEAR.operatingHours, WEAR.mtbfHours, 80)).toBeCloseTo(
      WEAR.expectedEvery80,
      9,
    );
  });

  /** One machine alone, always loaded, over `operatingHours` hours of production. */
  function failuresOf(seed: bigint, maintenanceEvery: number | null): number {
    const random = splitMix64(seed);
    let age = 0;
    let operating = 0;
    let sinceMaintenance = 0;
    let failures = 0;
    let repair = 0;
    let maintenance = 0;
    while (operating < WEAR.operatingHours) {
      if (repair > 0) {
        repair--;
        continue;
      }
      if (maintenance > 0) {
        maintenance--;
        if (maintenance === 0) age = 0;
        continue;
      }
      if (maintenanceEvery !== null && sinceMaintenance >= maintenanceEvery) {
        maintenance = RULES.maintenanceHours;
        sinceMaintenance = 0;
        continue;
      }
      const hour = machineHour({
        rules: RULES,
        ageHours: age,
        inShift: true,
        stop: null,
        goodNeeded: 1_000_000_000,
        materialLimit: Infinity,
        supplierFactorPermille: 1000,
        random,
      });
      age = hour.ageHours;
      operating += hour.productionMinutes / 60;
      sinceMaintenance += hour.productionMinutes / 60;
      if (hour.failed) {
        failures++;
        repair = repairHours(RULES.mttrHours, random.next());
      }
    }
    return failures;
  }

  it('lets a maintained machine fail less often than a neglected one with the same seed', () => {
    for (const seed of [4711n, 1n, 2n]) {
      expect(failuresOf(seed, 160)).toBeLessThan(failuresOf(seed, null));
    }
  });

  it('matches the expected failures of hourly steps over many seeds (W-7)', () => {
    const seeds = 200;
    let without = 0;
    let every160 = 0;
    for (let seed = 1; seed <= seeds; seed++) {
      without += failuresOf(BigInt(seed), null);
      every160 += failuresOf(BigInt(seed) + 10_000n, 160);
    }
    // Sums of Bernoulli draws: at most three standard errors (Poisson bound) of the mean.
    expect(Math.abs(without / seeds - WEAR.hourlyWithout)).toBeLessThan(
      3 * Math.sqrt(WEAR.hourlyWithout / seeds),
    );
    expect(Math.abs(every160 / seeds - WEAR.hourlyEvery160)).toBeLessThan(
      3 * Math.sqrt(WEAR.hourlyEvery160 / seeds),
    );
  });

  it('gives the same failures and scrap for the same seed', () => {
    const run = (seed: bigint) => {
      const random = splitMix64(seed);
      const rules = { ...RULES, scrapRatePermille: 15, wearScrapPermille: 500 };
      const out: unknown[] = [];
      let age = 0;
      for (let hour = 0; hour < 400; hour++) {
        const result = machineHour({
          rules,
          ageHours: age,
          inShift: true,
          stop: null,
          goodNeeded: 1_000_000,
          materialLimit: Infinity,
          supplierFactorPermille: 1000,
          random,
        });
        age = result.failed ? age : result.ageHours;
        out.push([result.scrap, result.failed]);
      }
      return out;
    };
    expect(run(99n)).toEqual(run(99n));
    expect(run(99n)).not.toEqual(run(100n));
  });

  it('draws the repair time from the MTTR (R-1)', () => {
    expect(repairHours(REPAIR.mttrHours, 0)).toBe(REPAIR.atZero);
    expect(repairHours(REPAIR.mttrHours, 0.5)).toBe(REPAIR.atHalf);
  });

  it('picks the kind of a fault by weight', () => {
    const modes = [
      { key: 'werkzeugbruch', name: 'Werkzeugbruch', weightPermille: 600 },
      { key: 'hydraulik', name: 'Hydraulik', weightPermille: 400 },
    ];
    expect(pickFaultMode(modes, 0)?.key).toBe('werkzeugbruch');
    expect(pickFaultMode(modes, 0.59)?.key).toBe('werkzeugbruch');
    expect(pickFaultMode(modes, 0.6)?.key).toBe('hydraulik');
    expect(pickFaultMode([], 0.3)).toBeNull();
  });
});

describe('scrap, speed and material', () => {
  const scale = weibullScaleHours(WEAR.mtbfHours);
  const machine = {
    scrapRatePermille: SCRAP.scrapRatePermille,
    wearScrapPermille: SCRAP.wearScrapPermille,
  };

  it('raises scrap with wear and with the supplier of the material (S-1, S-2)', () => {
    expect(scrapRate(machine, SCRAP.supplierPermille, scale / 2, WEAR.mtbfHours)).toBeCloseTo(
      SCRAP.halfLifeRate,
      12,
    );
    expect(scrapRate(machine, 1000, 0, WEAR.mtbfHours)).toBeCloseTo(SCRAP.newRateOwnSupplier, 12);
    expect(scrapRate(machine, SCRAP.supplierPermille, 0, WEAR.mtbfHours)).toBeCloseTo(
      SCRAP.newRateOtherSupplier,
      12,
    );
    expect(scrapRate({ scrapRatePermille: 900, wearScrapPermille: 0 }, 3000, 0, 160)).toBe(1);
  });

  it('rounds scrap stochastically and never above the pieces (S-3)', () => {
    expect(scrapCount(1000, 0.027, 0)).toBe(27);
    expect(scrapCount(1000, 0.027, 0.999)).toBe(27);
    expect(scrapCount(1000, 0.0275, 0.4)).toBe(27);
    expect(scrapCount(1000, 0.0275, 0.6)).toBe(28);
    expect(scrapCount(10, 1, 0.999)).toBe(10);
  });

  it('lowers the speed with wear (L-1)', () => {
    expect(
      effectiveRate(SPEED.capacityPerHour, SPEED.speedLossPermille, scale / 2, WEAR.mtbfHours),
    ).toBeCloseTo(SPEED.halfLifeRate, 9);
    expect(
      effectiveRate(SPEED.capacityPerHour, SPEED.speedLossPermille, scale * 5, WEAR.mtbfHours),
    ).toBeCloseTo(1620, 9);
  });

  it('uses material in whole units, taken before (M-1, M-2)', () => {
    expect(materialLimit(0, MATERIAL.stock, MATERIAL.quantity, MATERIAL.per)).toBe(MATERIAL.limit);
    expect(materialUse(MATERIAL.limit, MATERIAL.quantity, MATERIAL.per)).toBe(MATERIAL.useForLimit);
    expect(materialLimit(MATERIAL.limit, 0, MATERIAL.quantity, MATERIAL.per)).toBe(0);
  });

  it('lets a supplier change the scrap of a machine hour by the scenario rule', () => {
    const rules = { ...RULES, scrapRatePermille: 20 };
    const hour = (supplier: number) =>
      machineHour({
        rules,
        ageHours: 0,
        inShift: true,
        stop: null,
        goodNeeded: 1_000_000,
        materialLimit: Infinity,
        supplierFactorPermille: supplier,
        random: scripted([0, 0.99]),
      });
    expect(hour(1000).scrap).toBe(36);
    expect(hour(2000).scrap).toBe(72);
    expect(hour(2000).good).toBe(1800 - 72);
  });
});

describe('shifts', () => {
  it('knows the planned hours of the day from the scenario', () => {
    const shifts = { shiftsPerDay: 2, shiftHours: 8, firstShiftStartHour: 6 };
    expect(isShiftHour(5, shifts)).toBe(false);
    expect(isShiftHour(6, shifts)).toBe(true);
    expect(isShiftHour(21, shifts)).toBe(true);
    expect(isShiftHour(22, shifts)).toBe(false);
    expect(isShiftHour(3, {})).toBe(true);
    expect(isShiftHour(2, { shiftsPerDay: 3, shiftHours: 8, firstShiftStartHour: 6 })).toBe(true);
  });
});

describe('machines in the permission tree', () => {
  it('lets the unit of a machine and the units above it cover the machine, nothing else', () => {
    const tree = withMachines(
      [
        { id: 'werk', parentId: null },
        { id: 'produktion', parentId: 'werk' },
        { id: 'instandhaltung', parentId: 'produktion' },
        { id: 'vertrieb', parentId: 'werk' },
      ],
      [{ id: 'presse-1', orgUnitId: 'produktion' }],
    );
    const press = { type: 'machine', id: 'presse-1' } as const;
    expect(covers(tree, { type: 'org_unit', id: 'produktion' }, press)).toBe(true);
    expect(covers(tree, { type: 'org_unit', id: 'werk' }, press)).toBe(true);
    expect(covers(tree, { type: 'org_unit', id: 'instandhaltung' }, press)).toBe(false);
    expect(covers(tree, { type: 'org_unit', id: 'vertrieb' }, press)).toBe(false);
    expect(covers(tree, press, { type: 'machine', id: 'presse-3' })).toBe(false);
  });
});
