/**
 * Cost counting (Task_11, docs/research/Task_11-kostenzaehlung-budgets.md).
 *
 * Model calls cost fractions of a cent, so their money is counted in micro
 * units of the currency (1 µ = 0.000001) as whole numbers. Prices are micro
 * units per million tokens. The cost of a call is computed exactly with BigInt
 * and rounded up once per call: never counted too low, at most one micro too
 * high per call.
 */

/** Currency the provider bills in; version 1 keeps model costs in dollars. */
export const COST_CURRENCIES = ['USD'] as const;
export type CostCurrency = (typeof COST_CURRENCIES)[number];

/** Kind of a booking (Konzept 5.6: costs shown honestly). */
export const COST_FLAGS = ['measured', 'estimated', 'unknown'] as const;
export type CostFlag = (typeof COST_FLAGS)[number];

/** Where the price of a booking came from: the company's list, the start values, none. */
export type PriceSource = 'company' | 'default' | 'none';

/** Micro units in one cent. */
export const MICROS_PER_CENT = 10_000;
const TOKENS_PER_PRICE_UNIT = 1_000_000n;

/** Prices of one model in micro units per million tokens. */
export interface ModelPriceRates {
  inputMicrosPerMTok: number;
  outputMicrosPerMTok: number;
  cacheWrite5mMicrosPerMTok: number;
  cacheWrite1hMicrosPerMTok: number;
  cacheReadMicrosPerMTok: number;
}

/** Tokens of a call by kind; cache counts are zero when not reported. */
export interface BillableTokens {
  inputTokens: number;
  outputTokens: number;
  cacheWrite5mTokens?: number;
  cacheWrite1hTokens?: number;
  cacheReadTokens?: number;
}

/** Highest price accepted per million tokens (100,000 $). */
export const MAX_MICROS_PER_MTOK = 100_000_000_000;

/**
 * Reads a published price in currency per million tokens ("4", "0.10", "6,25")
 * as micro units, digit by digit (no floating point). Up to six decimals.
 */
export function parseMicrosPerMTok(text: string): number | null {
  const match = /^(\d{1,9})(?:[.,](\d{1,6}))?$/.exec(text.trim());
  if (!match) return null;
  const micros = Number(match[1]) * 1_000_000 + Number((match[2] ?? '').padEnd(6, '0'));
  return Number.isSafeInteger(micros) && micros <= MAX_MICROS_PER_MTOK ? micros : null;
}

/** Writes micro units per million tokens back as "4", "0.1", "6.25". */
export function microsPerMTokToText(micros: number): string {
  const whole = Math.trunc(micros / 1_000_000);
  const fraction = String(micros % 1_000_000)
    .padStart(6, '0')
    .replace(/0+$/, '');
  return fraction === '' ? String(whole) : `${whole}.${fraction}`;
}

/** Whole cent (as people enter budgets) to micro units. */
export function centsToMicros(cents: number): number {
  return cents * MICROS_PER_CENT;
}

function count(value: number | undefined, name: string): bigint {
  const tokens = value ?? 0;
  if (!Number.isSafeInteger(tokens) || tokens < 0) {
    throw new RangeError(`${name} must be a whole, non-negative number of tokens`);
  }
  return BigInt(tokens);
}

/** Cost of a call in micro units, rounded up once. */
export function costOfCall(rates: ModelPriceRates, tokens: BillableTokens): number {
  const numerator =
    count(tokens.inputTokens, 'inputTokens') * BigInt(rates.inputMicrosPerMTok) +
    count(tokens.outputTokens, 'outputTokens') * BigInt(rates.outputMicrosPerMTok) +
    count(tokens.cacheWrite5mTokens, 'cacheWrite5mTokens') *
      BigInt(rates.cacheWrite5mMicrosPerMTok) +
    count(tokens.cacheWrite1hTokens, 'cacheWrite1hTokens') *
      BigInt(rates.cacheWrite1hMicrosPerMTok) +
    count(tokens.cacheReadTokens, 'cacheReadTokens') * BigInt(rates.cacheReadMicrosPerMTok);
  const rounded = (numerator + TOKENS_PER_PRICE_UNIT - 1n) / TOKENS_PER_PRICE_UNIT;
  return toSafe(rounded);
}

function toSafe(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('amount too large');
  return Number(value);
}

/** Adds micro amounts; refuses to leave the safe integer range. */
export function addMicros(a: number, b: number): number {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) throw new RangeError('amount too large');
  return sum;
}

/** Fixed extra input tokens per attempt for framing and tool prompts (research 3.3). */
export const RESERVATION_INPUT_ALLOWANCE = 2000;

export type ReservationSize =
  | { inputBytes: number; maxOutputTokens: number; maxAttempts: number }
  | { text: string; maxOutputTokens: number; maxAttempts: number };

/** UTF-8 length of a text without any platform API (packages/core has none). */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/**
 * Upper bound of what a call can cost (research 3.3): at most one token per
 * byte of input plus a fixed allowance, at most `maxOutputTokens` of output,
 * for every attempt.
 */
export function reservationBound(rates: ModelPriceRates, size: ReservationSize): number {
  const bytes = 'text' in size ? utf8Length(size.text) : size.inputBytes;
  const once = costOfCall(rates, {
    inputTokens: bytes + RESERVATION_INPUT_ALLOWANCE,
    outputTokens: size.maxOutputTokens,
  });
  return toSafe(BigInt(once) * BigInt(Math.max(1, size.maxAttempts)));
}

/**
 * Formats micro units for people: two decimals ("0,01 $") or four for single
 * calls, rounded half up; an amount that is not zero but rounds to zero shows
 * as "< 0,01 $" so that usage never looks like nothing.
 */
export function formatMicros(
  micros: number,
  currency: string,
  language: string,
  decimals: 2 | 4 = 2,
): string {
  const negative = micros < 0;
  const absolute = BigInt(Math.abs(Math.trunc(micros)));
  const step = 10n ** BigInt(6 - decimals);
  const units = (absolute + step / 2n) / step;
  const german = language.startsWith('de');
  const symbol = currency === 'EUR' ? '€' : currency === 'USD' ? '$' : currency;
  const scale = 10n ** BigInt(decimals);
  const render = (value: bigint) => {
    const whole = String(value / scale).replace(/\B(?=(\d{3})+(?!\d))/g, german ? '.' : ',');
    const fraction = String(value % scale).padStart(decimals, '0');
    const number = `${whole}${german ? ',' : '.'}${fraction}`;
    return german ? `${number} ${symbol}` : `${symbol}${number}`;
  };
  if (units === 0n && absolute > 0n) return `< ${render(1n)}`;
  const text = render(units);
  return negative && units > 0n ? `-${text}` : text;
}

/** Share of a budget in whole percent, rounded down (100 % only when used up). */
export function percentOf(spentMicros: number, limitMicros: number): number {
  if (limitMicros <= 0) return spentMicros > 0 ? 100 : 0;
  return Number((BigInt(spentMicros) * 100n) / BigInt(limitMicros));
}

/** Threshold at which a budget warns (Konzept 5.6). */
export const BUDGET_WARNING_PERCENT = 80;

/** True when `spent` has reached `percent` of `limit` (on micros, not on the display). */
export function reached(spentMicros: number, limitMicros: number, percent: number): boolean {
  return BigInt(spentMicros) * 100n >= BigInt(limitMicros) * BigInt(percent);
}
