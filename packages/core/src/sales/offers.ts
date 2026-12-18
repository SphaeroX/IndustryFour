import { isShiftHour, materialUse, type ShiftPlan } from '../production/production.ts';

/**
 * Offers of the sales department (Task_25): the numbers an offer binds the
 * company to. The system works out the delivery date, the facts block and the
 * check of the cover letter; a model only writes the letter, and the market's
 * rule set decides for the customer. Pure functions, worked out by hand in
 * `tests/unit/sales/offers.test.ts`.
 */

/** Knobs of the offer rules (scenario `market`, required with product kinds). */
export const OFFER_KNOBS = [
  'offerAcceptBasePermille',
  'offerPriceTolerancePermille',
  'offerWishDays',
  'offerLateToleranceDays',
  'offerShippingDays',
] as const;
export type OfferKnob = (typeof OFFER_KNOBS)[number];
export type OfferKnobs = Record<OfferKnob, number>;

export interface PlannedMachine {
  key: string;
  capacityPerHour: number;
  speedLossPermille: number;
  scrapRatePermille: number;
}

/** Good pieces of a machine in one undisturbed hour: ⌊C · (1 − v) · (1 − s)⌋. */
export function goodRatePerHour(machine: PlannedMachine): number {
  return Math.floor(
    (machine.capacityPerHour *
      (1000 - machine.speedLossPermille) *
      (1000 - machine.scrapRatePermille)) /
      1_000_000,
  );
}

const HOURS_PER_DAY = 24;

/** The hour (counted from day 0, hour 0) after the n-th shift hour from `from` on. */
function afterShiftHours(from: number, hours: number, shifts: ShiftPlan): number {
  let at = from;
  let left = hours;
  while (left > 0) {
    if (isShiftHour(at % HOURS_PER_DAY, shifts)) left -= 1;
    at += 1;
  }
  return at;
}

export interface DeliveryPlanInput {
  /** Day and local hour of the question. */
  day: number;
  hour: number;
  /** Machines with the good pieces their open production orders still need. */
  machines: readonly (PlannedMachine & { backlog: number })[];
  /** Accepted orders without a production order yet, oldest first (good pieces). */
  queue: readonly number[];
  quantity: number;
  shifts: ShiftPlan;
  /** Days until missing material arrives (0: in stock). */
  materialLeadDays: number;
  shippingDays: number;
}

export interface DeliveryPlan {
  machineKey: string;
  /** Shift hours the new quantity needs on that machine. */
  hours: number;
  /** Day the last piece is made. */
  finishDay: number;
  /** Day the goods reach the customer: finish day plus shipping days. */
  deliveryDay: number;
}

/**
 * The delivery date (decided on 18.12.2026): each machine first works off its
 * open production orders, then accepted orders without a production order go,
 * one after the other, to the machine that is done first; the new quantity goes
 * to the machine that finishes it first, at the earliest when missing material
 * has arrived (the day the supplier delivers, from its first shift hour). Only
 * shift hours count, at the undisturbed good rate; faults are not planned.
 * Hours are rounded up per job. Finished goods in stock count from Task_26 on.
 */
export function deliveryPlan(input: DeliveryPlanInput): DeliveryPlan | null {
  const machines = input.machines
    .map((machine) => ({ machine, rate: goodRatePerHour(machine) }))
    .filter((entry) => entry.rate > 0);
  if (machines.length === 0) return null;
  const now = input.day * HOURS_PER_DAY + input.hour;
  const free = machines.map(({ machine, rate }) =>
    afterShiftHours(now, Math.ceil(machine.backlog / rate), input.shifts),
  );
  for (const pieces of input.queue) {
    const ends = machines.map(({ rate }, index) =>
      afterShiftHours(free[index]!, Math.ceil(pieces / rate), input.shifts),
    );
    const best = ends.indexOf(Math.min(...ends));
    free[best] = ends[best]!;
  }
  const material = (input.day + input.materialLeadDays) * HOURS_PER_DAY;
  let best: { index: number; hours: number; end: number } | null = null;
  machines.forEach(({ rate }, index) => {
    const hours = Math.ceil(input.quantity / rate);
    const start = input.materialLeadDays > 0 ? Math.max(free[index]!, material) : free[index]!;
    const end = afterShiftHours(start, hours, input.shifts);
    if (!best || end < best.end) best = { index, hours, end };
  });
  const chosen = best as unknown as { index: number; hours: number; end: number };
  const finishDay = Math.floor(Math.max(chosen.end - 1, now) / HOURS_PER_DAY);
  return {
    machineKey: machines[chosen.index]!.machine.key,
    hours: chosen.hours,
    finishDay,
    deliveryDay: finishDay + input.shippingDays,
  };
}

export interface MaterialLeadInput {
  /** Good pieces that still need material: open work plus the new quantity. */
  pieces: number;
  materials: readonly { item: string; quantity: number; per: number }[];
  /** Stock on hand per item. */
  stock: Readonly<Record<string, number>>;
  /** Shortest lead time of a supplier per item; missing: nobody supplies it. */
  leadDays: Readonly<Record<string, number | undefined>>;
}

/**
 * Days until the material for `pieces` is there: 0 when the stock covers it,
 * otherwise the longest lead time among the missing items; null when a missing
 * item has no supplier (no date can be promised). Open purchase orders do not
 * count; the date stays on the safe side.
 */
export function materialLeadDays(input: MaterialLeadInput): number | null {
  let days = 0;
  for (const material of input.materials) {
    const need = materialUse(input.pieces, material.quantity, material.per);
    if ((input.stock[material.item] ?? 0) >= need) continue;
    const lead = input.leadDays[material.item];
    if (lead === undefined) return null;
    days = Math.max(days, lead);
  }
  return days;
}

/** Days the delivery lies after the wish of the customer (request day + wish days). */
export function lateDays(input: { requestDay: number; wishDays: number; deliveryDay: number }) {
  return Math.max(0, input.deliveryDay - (input.requestDay + input.wishDays));
}

const clampPermille = (value: number) => Math.min(1000, Math.max(0, value));

export interface AcceptanceInput {
  offerPriceMinor: number;
  /** The price the customer named in the request (same price unit). */
  expectedPriceMinor: number;
  priceSensitivityPermille: number;
  lateDays: number;
  knobs: Pick<
    OfferKnobs,
    'offerAcceptBasePermille' | 'offerPriceTolerancePermille' | 'offerLateToleranceDays'
  >;
}

/**
 * The chance (‰) that the customer accepts (decided on 18.12.2026): the base
 * chance, lowered linearly by the price above the customer's expectation
 * (weighted with his price sensitivity, zero at the tolerance) and by the days
 * of lateness (zero at the tolerance). A price below the expectation adds
 * nothing. No negotiation: the customer accepts or declines.
 */
export function acceptancePermille(input: AcceptanceInput): number {
  const { knobs } = input;
  const overshoot =
    input.offerPriceMinor > input.expectedPriceMinor
      ? Math.round(
          ((input.offerPriceMinor - input.expectedPriceMinor) * 1000) / input.expectedPriceMinor,
        )
      : 0;
  const price =
    knobs.offerPriceTolerancePermille > 0
      ? clampPermille(
          1000 -
            Math.round(
              (overshoot * input.priceSensitivityPermille) / knobs.offerPriceTolerancePermille,
            ),
        )
      : overshoot > 0
        ? 0
        : 1000;
  const late =
    knobs.offerLateToleranceDays > 0
      ? clampPermille(1000 - Math.round((input.lateDays * 1000) / knobs.offerLateToleranceDays))
      : input.lateDays > 0
        ? 0
        : 1000;
  return Math.round((knobs.offerAcceptBasePermille * price * late) / 1_000_000);
}

/** The customer accepts when the draw (0 ≤ u < 1) lies below the chance. */
export function customerAccepts(u: number, chancePermille: number): boolean {
  return u * 1000 < chancePermille;
}

/** What an offer binds the company to; the letter may claim nothing else. */
export interface OfferTerms {
  number: number;
  requestNumber: number;
  productName: string;
  unit: string;
  quantity: number;
  /** Cent per `pricePer` pieces. */
  priceMinor: number;
  pricePer: number;
  totalMinor: number;
  currency: string;
  /** YYYY-MM-DD. */
  deliveryDate: string;
}

/** Total of an offer in cent: ⌈quantity · price / price unit⌉. */
export function offerTotalMinor(quantity: number, priceMinor: number, pricePer: number): number {
  return Math.ceil((quantity * priceMinor) / pricePer - 1e-9);
}

export interface OfferLetterProblem {
  kind: 'number' | 'date' | 'percent';
  text: string;
}

const groupDe = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const moneyDe = (minor: number) =>
  `${groupDe(Math.trunc(minor / 100))},${String(minor % 100).padStart(2, '0')}`;
const dateDe = (iso: string) => iso.split('-').reverse().join('.');

/** The fixed block of facts the system puts under every offer (German, like the market). */
export function offerFactsBlock(terms: OfferTerms): string {
  return [
    '---',
    `Angebot Nr. ${terms.number} zu Ihrer Anfrage Nr. ${terms.requestNumber}`,
    `Produkt: ${terms.productName}`,
    `Menge: ${groupDe(terms.quantity)} ${terms.unit}`,
    `Preis: ${moneyDe(terms.priceMinor)} ${terms.currency} je ${groupDe(terms.pricePer)} ${terms.unit}`,
    `Gesamt: ${moneyDe(terms.totalMinor)} ${terms.currency}`,
    `Liefertermin: ${dateDe(terms.deliveryDate)}`,
  ].join('\n');
}

const DATE_PATTERNS: { pattern: RegExp; iso: (match: RegExpExecArray) => string[] }[] = [
  {
    pattern: /(?<![\p{L}\d])(\d{4})-(\d{1,2})-(\d{1,2})(?![\p{L}\d])/gu,
    iso: (m) => [`${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`],
  },
  {
    pattern: /(?<![\p{L}\d])(\d{1,2})\.(\d{1,2})\.(\d{4})(?![\p{L}\d])/gu,
    iso: (m) => [`${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`],
  },
  {
    // 01/21/2027 or 21/01/2027: either reading may name the date.
    pattern: /(?<![\p{L}\d])(\d{1,2})\/(\d{1,2})\/(\d{4})(?![\p{L}\d])/gu,
    iso: (m) => [
      `${m[3]}-${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}`,
      `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`,
    ],
  },
];
const PERCENT = /(?<![\p{L}\d])\d[\d.,]*\s?(?:%|Prozent|percent|per cent)/giu;
const NUMBER = /(?<![\p{L}\d.,])\d(?:[\d.,]*\d)?(?![\p{L}\d])/gu;

/** The values a number may mean, read the German and the English way. */
function readings(text: string): number[] {
  const german = Number(text.replace(/\./g, '').replace(',', '.'));
  const english = Number(text.replace(/,/g, ''));
  return [german, english].filter((value) => Number.isFinite(value));
}

/**
 * Checks the cover letter against the offer before it is sent: every date
 * must be the delivery date, every number one of the offer's numbers
 * (quantity, price, price unit, total, offer and request number), and no
 * percentage may appear (a discount is a decision, never a sentence). Numbers
 * glued to letters (M8, 2mm) are part of a name. An empty list lets it pass.
 */
export function checkOfferLetter(letter: string, terms: OfferTerms): OfferLetterProblem[] {
  const problems: OfferLetterProblem[] = [];
  let rest = letter;
  for (const { pattern, iso } of DATE_PATTERNS) {
    rest = rest.replace(pattern, (...args) => {
      const match = args.slice(0, -2) as unknown as RegExpExecArray;
      if (!iso(match).includes(terms.deliveryDate)) problems.push({ kind: 'date', text: args[0] });
      return ' ';
    });
  }
  rest = rest.replace(PERCENT, (text: string) => {
    problems.push({ kind: 'percent', text });
    return ' ';
  });
  const allowed = [
    terms.quantity,
    terms.pricePer,
    terms.priceMinor / 100,
    terms.totalMinor / 100,
    terms.number,
    terms.requestNumber,
  ];
  for (const match of rest.matchAll(NUMBER)) {
    const values = readings(match[0]);
    if (!values.some((value) => allowed.some((ok) => Math.abs(ok - value) < 1e-9))) {
      problems.push({ kind: 'number', text: match[0] });
    }
  }
  return problems;
}
