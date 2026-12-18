import type { Random } from '../simulation/random.ts';

/**
 * Task_21: the rules of the simulated machines and the overall equipment
 * effectiveness, without a database. Model, definitions and hand calculations:
 * docs/research/Task_21-produktion-kennzahlen.md. Every number comes from the
 * scenario; nothing here is a value of a particular company.
 */

/** What the scenario says about one machine. */
export interface MachineRules {
  capacityPerHour: number;
  /** Mean production hours to the first failure of a new or maintained machine. */
  mtbfHours: number;
  /** Mean repair time in hours. */
  mttrHours: number;
  scrapRatePermille: number;
  /** Loss of speed at full wear (age at the Weibull scale), in ‰. */
  speedLossPermille: number;
  /** Extra scrap at full wear, in ‰ of the base rate. */
  wearScrapPermille: number;
  /** Planned stop of one maintenance in hours. */
  maintenanceHours: number;
}

export const MACHINE_STATES = ['running', 'idle', 'no_material', 'fault', 'maintenance'] as const;
export type MachineState = (typeof MACHINE_STATES)[number];

/** Why a machine stands: a fault (unplanned) or a maintenance (planned). */
export type MachineStop = 'fault' | 'maintenance' | null;

/** Scale λ of the Weibull distribution with shape 2: MTBF = λ·Γ(3/2) = λ·√π/2. */
export function weibullScaleHours(mtbfHours: number): number {
  return (2 * mtbfHours) / Math.sqrt(Math.PI);
}

/** Cumulative hazard H(a) = (a/λ)². */
function cumulativeHazard(ageHours: number, mtbfHours: number): number {
  const scale = weibullScaleHours(mtbfHours);
  return (ageHours / scale) ** 2;
}

/**
 * Probability that a machine of age `ageHours` fails while producing for
 * `runHours` more: 1 − exp(−(H(a+t) − H(a))). Computed from the difference
 * of hazards, never as a difference of two exponentials.
 */
export function failureProbability(ageHours: number, runHours: number, mtbfHours: number): number {
  if (runHours <= 0) return 0;
  const scale = weibullScaleHours(mtbfHours);
  const increase = (runHours * (2 * ageHours + runHours)) / (scale * scale);
  return -Math.expm1(-increase);
}

/**
 * Expected failures over `operatingHours` of production with minimal repair:
 * H(T) without maintenance, (T/M)·H(M) with maintenance every M hours.
 */
export function expectedFailures(
  operatingHours: number,
  mtbfHours: number,
  maintenanceEveryHours: number | null,
): number {
  if (maintenanceEveryHours === null || maintenanceEveryHours <= 0) {
    return cumulativeHazard(operatingHours, mtbfHours);
  }
  return (
    (operatingHours / maintenanceEveryHours) * cumulativeHazard(maintenanceEveryHours, mtbfHours)
  );
}

/** Wear as a share of the Weibull scale, at most 1. */
function wearShare(ageHours: number, mtbfHours: number): number {
  return Math.min(1, ageHours / weibullScaleHours(mtbfHours));
}

/** Pieces per hour at this age: capacity · (1 − loss · min(1, a/λ)). */
export function effectiveRate(
  capacityPerHour: number,
  speedLossPermille: number,
  ageHours: number,
  mtbfHours: number,
): number {
  return capacityPerHour * (1 - (speedLossPermille / 1000) * wearShare(ageHours, mtbfHours));
}

/** Scrap rate: base · supplier factor · (1 + wear factor · a/λ), at most 1. */
export function scrapRate(
  machine: { scrapRatePermille: number; wearScrapPermille: number },
  supplierFactorPermille: number,
  ageHours: number,
  mtbfHours: number,
): number {
  const wear = ageHours / weibullScaleHours(mtbfHours);
  const rate =
    (machine.scrapRatePermille / 1000) *
    (supplierFactorPermille / 1000) *
    (1 + (machine.wearScrapPermille / 1000) * wear);
  return Math.min(1, rate);
}

/** Scrap pieces by stochastic rounding ⌊n·q + u⌋: unbiased, never more than n. */
export function scrapCount(pieces: number, rate: number, u: number): number {
  return Math.min(pieces, Math.floor(pieces * rate + u));
}

/** Repair time in whole hours from an exponential with mean MTTR (inversion). */
export function repairHours(mttrHours: number, u: number): number {
  return Math.max(1, Math.ceil(-mttrHours * Math.log(1 - u)));
}

/** Material used for `produced` pieces in whole units, taken before: ⌈P·m/per⌉. */
export function materialUse(produced: number, quantity: number, per: number): number {
  return Math.ceil((produced * quantity) / per - 1e-9);
}

/** How many more pieces the stock allows: ⌊(⌈P·m/per⌉ + S)·per/m⌋ − P. */
export function materialLimit(
  produced: number,
  stock: number,
  quantity: number,
  per: number,
): number {
  if (quantity <= 0) return Infinity;
  const available = materialUse(produced, quantity, per) + stock;
  return Math.max(0, Math.floor((available * per) / quantity + 1e-9) - produced);
}

/** One kind of fault of a machine kind, with its weight. */
export interface FaultMode {
  key: string;
  name: string;
  weightPermille: number;
}

/** The kind of a fault by weight; null without kinds. */
export function pickFaultMode<M extends FaultMode>(modes: readonly M[], u: number): M | null {
  const total = modes.reduce((sum, mode) => sum + mode.weightPermille, 0);
  if (modes.length === 0 || total <= 0) return null;
  let threshold = u * total;
  for (const mode of modes) {
    if (threshold < mode.weightPermille) return mode;
    threshold -= mode.weightPermille;
  }
  return modes[modes.length - 1]!;
}

/** The shifts of the scenario (`production`); without them every hour is planned. */
export interface ShiftPlan {
  shiftsPerDay?: number;
  shiftHours?: number;
  firstShiftStartHour?: number;
}

/** Whether a local hour of the day (0 to 23) lies in a shift. */
export function isShiftHour(localHour: number, shifts: ShiftPlan): boolean {
  const { shiftsPerDay, shiftHours, firstShiftStartHour } = shifts;
  if (shiftsPerDay === undefined || shiftHours === undefined) return true;
  const planned = Math.min(24, shiftsPerDay * shiftHours);
  const start = firstShiftStartHour ?? 0;
  return (((localHour - start) % 24) + 24) % 24 < planned;
}

export interface MachineHourInput {
  rules: MachineRules;
  /** Production hours since the last maintenance. */
  ageHours: number;
  inShift: boolean;
  stop: MachineStop;
  /** Good pieces the current order still needs; null: no order. */
  goodNeeded: number | null;
  /** Pieces the material allows (least over the bill of materials); Infinity without one. */
  materialLimit: number;
  /** Factor of the material's supplier on scrap (‰, 1000 without a rule). */
  supplierFactorPermille: number;
  random: Random;
}

/** One condensed record of a machine for one hour (research, section 4). */
export interface MachineHourResult {
  state: MachineState;
  /** Planned operation time (shift with an order), planned stops included. */
  plannedMinutes: number;
  plannedDownMinutes: number;
  unplannedDownMinutes: number;
  productionMinutes: number;
  produced: number;
  good: number;
  scrap: number;
  /** Age after the hour. */
  ageHours: number;
  failed: boolean;
}

function standing(
  state: MachineState,
  ageHours: number,
  minutes: Partial<MachineHourResult> = {},
): MachineHourResult {
  return {
    state,
    plannedMinutes: 0,
    plannedDownMinutes: 0,
    unplannedDownMinutes: 0,
    productionMinutes: 0,
    produced: 0,
    good: 0,
    scrap: 0,
    ageHours,
    failed: false,
    ...minutes,
  };
}

/**
 * One hour of one machine: stops, production, scrap and failure in a fixed
 * order. Draws two numbers when it produces (scrap, then failure), none
 * otherwise. Without an order or outside the shifts the hour is excluded time.
 */
export function machineHour(input: MachineHourInput): MachineHourResult {
  const { rules, ageHours } = input;
  const loaded = input.inShift && input.goodNeeded !== null && input.goodNeeded > 0;
  if (input.stop === 'fault') {
    return standing(
      'fault',
      ageHours,
      loaded ? { plannedMinutes: 60, unplannedDownMinutes: 60 } : {},
    );
  }
  if (input.stop === 'maintenance') {
    return standing(
      'maintenance',
      ageHours,
      loaded ? { plannedMinutes: 60, plannedDownMinutes: 60 } : {},
    );
  }
  if (!loaded) return standing('idle', ageHours);
  if (input.materialLimit <= 0) {
    return standing('no_material', ageHours, { plannedMinutes: 60, unplannedDownMinutes: 60 });
  }

  const rate = effectiveRate(
    rules.capacityPerHour,
    rules.speedLossPermille,
    ageHours,
    rules.mtbfHours,
  );
  const capacity = Math.floor(rate);
  const pieces = Math.min(capacity, input.materialLimit, input.goodNeeded!);
  const productionMinutes =
    pieces >= capacity ? 60 : Math.min(60, Math.ceil((pieces * 60) / rate - 1e-9));
  const short = pieces < capacity && pieces === input.materialLimit && pieces < input.goodNeeded!;
  const plannedMinutes = pieces >= capacity || short ? 60 : productionMinutes;
  const unplannedDownMinutes = short ? 60 - productionMinutes : 0;

  const scrap = scrapCount(
    pieces,
    scrapRate(rules, input.supplierFactorPermille, ageHours, rules.mtbfHours),
    input.random.next(),
  );
  const runHours = productionMinutes / 60;
  const failed = input.random.next() < failureProbability(ageHours, runHours, rules.mtbfHours);
  return {
    state: short ? 'no_material' : 'running',
    plannedMinutes,
    plannedDownMinutes: 0,
    unplannedDownMinutes,
    productionMinutes,
    produced: pieces,
    good: pieces - scrap,
    scrap,
    ageHours: ageHours + runHours,
    failed,
  };
}

/** The sums the figure needs; all of them add up over hours. */
export interface MachineTotals {
  plannedBusyMinutes: number;
  productionMinutes: number;
  produced: number;
  good: number;
}

/** Sums of hour records: PBT = planned − planned stops. */
export function totalsOf(
  hours: readonly {
    plannedMinutes: number;
    plannedDownMinutes: number;
    productionMinutes: number;
    produced: number;
    good: number;
  }[],
): MachineTotals {
  const totals: MachineTotals = {
    plannedBusyMinutes: 0,
    productionMinutes: 0,
    produced: 0,
    good: 0,
  };
  for (const hour of hours) {
    totals.plannedBusyMinutes += hour.plannedMinutes - hour.plannedDownMinutes;
    totals.productionMinutes += hour.productionMinutes;
    totals.produced += hour.produced;
    totals.good += hour.good;
  }
  return totals;
}

/** The figure and its factors; null where the definition gives none. */
export interface OeeFigure {
  availability: number | null;
  performance: number | null;
  quality: number | null;
  oee: number | null;
}

/**
 * Overall equipment effectiveness after ISO 22400-2: availability APT/PBT,
 * effectiveness PRI·PQ/APT, quality GQ/PQ, OEE = PRI·GQ/PBT.
 */
export function oeeOf(totals: MachineTotals, capacityPerHour: number): OeeFigure {
  const minutesPerPiece = 60 / capacityPerHour;
  const { plannedBusyMinutes: pbt, productionMinutes: apt, produced, good } = totals;
  return {
    availability: pbt > 0 ? apt / pbt : null,
    performance: apt > 0 ? (minutesPerPiece * produced) / apt : null,
    quality: produced > 0 ? good / produced : null,
    oee: pbt > 0 ? (minutesPerPiece * good) / pbt : null,
  };
}

/**
 * The unit tree with the machines hung below their units (like projects,
 * Task_16), so that a unit scope covers the machines of the unit and of the
 * units below it. A machine unknown to the tree is covered by the company only.
 */
export function withMachines<Node extends { id: string; parentId: string | null }>(
  units: readonly Node[],
  machines: readonly { id: string; orgUnitId: string }[],
): { id: string; parentId: string | null }[] {
  return [
    ...units,
    ...machines.map((machine) => ({ id: machine.id, parentId: machine.orgUnitId })),
  ];
}

/** The hour of the day (0 to 23) of an instant in a time zone. */
export function localHourOf(at: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(at)
    .find((part) => part.type === 'hour')?.value;
  return Number(hour ?? 0);
}
