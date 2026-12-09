/**
 * Budget periods (Task_11, research section 5): the calendar month in the
 * time zone of the company, taken from the company clock. The key is
 * "YYYY-MM". Daylight saving time comes from the IANA database of the runtime.
 */

/** Time zone of a new company. */
export const DEFAULT_TIME_ZONE = 'Europe/Berlin';

/** Period key ("2026-12") of an instant in a time zone. */
export function periodOf(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(instant);
  const year = parts.find((part) => part.type === 'year')!.value;
  const month = parts.find((part) => part.type === 'month')!.value;
  return `${year}-${month}`;
}

/** Pattern of a period key. */
export const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** True for a time zone name the runtime knows. */
export function isKnownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}
