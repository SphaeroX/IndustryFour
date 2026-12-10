import { describe, expect, it } from 'vitest';
import { dateFormats } from '../../../apps/web/src/lib/dates.ts';

// Nacharbeiten zum Agentenkern (B5): dates and times in the user's language and
// the company's time zone, never as a UTC day. 23:50 UTC on 9 December is
// 00:50 on 10 December in Berlin.

const AFTER_MIDNIGHT = '2026-12-09T23:50:00.000Z';

describe('dateFormats', () => {
  it('shows an instant shortly after midnight on the day of the company', () => {
    const de = dateFormats('de-DE', 'Europe/Berlin');
    expect(de.moment(AFTER_MIDNIGHT)).toBe('10.12., 00:50');
    expect(de.time(AFTER_MIDNIGHT)).toBe('00:50');
    expect(de.date(AFTER_MIDNIGHT)).toBe('10.12.2026');
    expect(de.dayLong(AFTER_MIDNIGHT)).toBe('Donnerstag, 10. Dezember 2026');
    expect(de.full(AFTER_MIDNIGHT)).toBe('Donnerstag, 10. Dezember 2026, 00:50:00');
    expect(de.dateTime(AFTER_MIDNIGHT)).toBe('10.12.26, 00:50');
    expect(de.dayKey(AFTER_MIDNIGHT)).toBe('2026-12-10');
  });

  it('in English and another time zone', () => {
    const en = dateFormats('en', 'America/New_York');
    expect(en.date(AFTER_MIDNIGHT)).toBe('12/09/2026');
    expect(en.time(AFTER_MIDNIGHT)).toBe('06:50 PM');
    expect(en.dayKey(AFTER_MIDNIGHT)).toBe('2026-12-09');
  });

  it('counter-check: the browser time zone would put it elsewhere', () => {
    const tokyo = dateFormats('de-DE', 'Asia/Tokyo');
    expect(tokyo.time(AFTER_MIDNIGHT)).toBe('08:50');
  });

  it('a calendar day (YYYY-MM-DD) stays that day in every time zone', () => {
    expect(dateFormats('de-DE', 'America/New_York').day('2026-12-10')).toBe('10.12.2026');
    expect(dateFormats('de-DE', 'Asia/Tokyo').day('2026-12-10')).toBe('10.12.2026');
  });
});
