/**
 * Money (Roadmap/README.md, rule 6; Task_08): every amount is an integer in the
 * smallest unit of its currency (cent) together with the currency, never a
 * floating point number. Reading a form and formatting for people work on the
 * digits as text, so no rounding error can creep in.
 */

/** Currencies of version 1 (one per company, euro in the first scenario). */
export const CURRENCIES = ['EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** An amount: whole cent and the currency. */
export interface Money {
  amountMinor: number;
  currency: Currency;
}

/** Largest amount the platform accepts in one field (100 million euro in cent). */
export const MAX_AMOUNT_MINOR = 10_000_000_000;

/**
 * Reads an amount typed by a person ("12,50", "1.234,56", "12.50", "2000") as
 * cent. Up to two decimals; a separator followed by exactly three digits counts
 * as thousands separator. Returns null for anything else (negative, letters).
 */
export function parseMoneyInput(text: string): number | null {
  const value = text.trim();
  const decimal = /^(.*?)([.,])(\d{1,2})$/.exec(value);
  const whole = decimal ? decimal[1]! : value;
  const fraction = decimal ? decimal[3]! : '';
  if (!/^\d/.test(whole)) return null;
  const thousands = [...new Set(whole.match(/[.,]/g) ?? [])];
  // One kind of thousands separator, different from the decimal one, groups of three.
  if (thousands.length > 1 || (decimal && thousands[0] === decimal[2])) return null;
  // "12,345" alone is ambiguous (cents or thousands?): refused.
  if (!decimal && thousands.length === 1) return null;
  const groups = whole.split(/[.,]/);
  if (groups.slice(1).some((group) => group.length !== 3)) return null;
  const digits = groups.join('');
  if (!/^\d+$/.test(digits)) return null;
  const cents = Number(digits) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= MAX_AMOUNT_MINOR ? cents : null;
}

/** Formats cent for people, e.g. "12.480,00 €" (de) or "€12,480.00" (en). */
export function formatMinorUnits(amountMinor: number, currency: string, language: string): string {
  const negative = amountMinor < 0;
  const absolute = Math.abs(Math.trunc(amountMinor));
  const whole = Math.trunc(absolute / 100);
  const cents = String(absolute % 100).padStart(2, '0');
  const german = language.startsWith('de');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, german ? '.' : ',');
  const symbol = currency === 'EUR' ? '€' : currency;
  const number = `${grouped}${german ? ',' : '.'}${cents}`;
  const text = german ? `${number} ${symbol}` : `${symbol}${number}`;
  return negative ? `-${text}` : text;
}

/**
 * Splits an amount into parts that add up to it (Task_18): every part gets the
 * whole cent of the division, the remainder goes one cent each to the first
 * parts (largest remainder with equal weights).
 */
export function allocateMinor(totalMinor: number, parts: number): number[] {
  if (
    !Number.isSafeInteger(totalMinor) ||
    totalMinor < 0 ||
    !Number.isInteger(parts) ||
    parts < 1
  ) {
    throw new Error('allocateMinor needs a whole amount and at least one part');
  }
  const base = Math.floor(totalMinor / parts);
  const rest = totalMinor - base * parts;
  return Array.from({ length: parts }, (_, index) => base + (index < rest ? 1 : 0));
}
