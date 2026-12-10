/**
 * Dates and times as the page shows them (Nacharbeiten zum Agentenkern, B5): in
 * the language of the user and the time zone of the company (`tenants.time_zone`,
 * in the session), never as a UTC day. Pure, so Vitest checks it.
 */
export interface DateFormats {
  /** Day and time, short ("10.12., 00:50"). */
  moment(iso: string): string;
  /** Time of day ("00:50"). */
  time(iso: string): string;
  /** Time of day with seconds ("00:50:00"). */
  seconds(iso: string): string;
  /** Date ("10.12.2026"). */
  date(iso: string): string;
  /** Date and time, short ("10.12.26, 00:50"). */
  dateTime(iso: string): string;
  /** Weekday and date ("Donnerstag, 10. Dezember 2026"). */
  dayLong(iso: string): string;
  /** Weekday, date and time with seconds. */
  full(iso: string): string;
  /** The calendar day of the instant in the company (YYYY-MM-DD), for grouping. */
  dayKey(iso: string): string;
  /** A calendar day (YYYY-MM-DD) as written ("10.12.2026"), the same in every zone. */
  day(date: string): string;
}

export function dateFormats(language: string, timeZone: string): DateFormats {
  const make = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { timeZone, ...options });
  const moment = make({ day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const time = make({ hour: '2-digit', minute: '2-digit' });
  const seconds = make({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const date = make({ day: '2-digit', month: '2-digit', year: 'numeric' });
  const dateTime = make({ dateStyle: 'short', timeStyle: 'short' });
  const dayLong = make({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const key = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const calendar = new Intl.DateTimeFormat(language, {
    timeZone: 'UTC',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const at = (iso: string) => new Date(iso);
  return {
    moment: (iso) => moment.format(at(iso)),
    time: (iso) => time.format(at(iso)),
    seconds: (iso) => seconds.format(at(iso)),
    date: (iso) => date.format(at(iso)),
    dateTime: (iso) => dateTime.format(at(iso)),
    dayLong: (iso) => dayLong.format(at(iso)),
    full: (iso) => `${dayLong.format(at(iso))}, ${seconds.format(at(iso))}`,
    dayKey: (iso) => key.format(at(iso)),
    day: (value) => calendar.format(new Date(`${value}T00:00:00Z`)),
  };
}

/** The time zone when the session does not name one (the default of a new company). */
export const DEFAULT_TIME_ZONE = 'Europe/Berlin';
