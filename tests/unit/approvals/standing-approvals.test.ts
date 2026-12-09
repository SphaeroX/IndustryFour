import { describe, expect, it } from 'vitest';
import {
  checkStandingUse,
  periodStart,
  standingApprovalInputSchema,
  type StandingFrame,
} from '@industryfour/core';

// Standing approvals (Task_08, concept 5.5 "Beschluss Dauerfreigaben"): one
// human approves a frame once; inside it an action runs without a single
// approval. Amounts are integers in the smallest unit (cent).

const frame: StandingFrame = {
  granteeId: 'buyer',
  purpose: 'Verbrauchsmaterial',
  counterparty: 'Stahlhandel Süd',
  currency: 'EUR',
  maxPerUseMinor: 50_000,
  maxPerPeriodMinor: 200_000,
  period: 'month',
  validUntil: new Date('2027-03-31T23:59:59.000Z'),
  revokedAt: null,
};
const use = {
  actorId: 'buyer',
  purpose: 'Verbrauchsmaterial',
  counterparty: 'Stahlhandel Süd',
  currency: 'EUR',
  amountMinor: 12_000,
};
const now = new Date('2026-12-09T10:00:00.000Z');

describe('use of a standing approval', () => {
  it('fits inside the frame', () => {
    expect(checkStandingUse(frame, use, now, 0)).toEqual({ fits: true });
  });

  it('counts the purpose and the counterparty without regard to case and blanks', () => {
    const loose = { ...use, purpose: ' verbrauchsmaterial ', counterparty: 'STAHLHANDEL SÜD' };
    expect(checkStandingUse(frame, loose, now, 0)).toEqual({ fits: true });
  });

  it.each([
    ['other_grantee', { actorId: 'someone-else' }],
    ['other_counterparty', { counterparty: 'Draht Nord' }],
    ['other_purpose', { purpose: 'Maschinen' }],
    ['other_currency', { currency: 'USD' }],
    ['over_use_limit', { amountMinor: 50_001 }],
  ])('does not fit: %s', (reason, change) => {
    expect(checkStandingUse(frame, { ...use, ...change }, now, 0)).toEqual({ fits: false, reason });
  });

  it('does not fit when the period total would exceed the frame', () => {
    expect(checkStandingUse(frame, use, now, 188_000)).toEqual({ fits: true });
    expect(checkStandingUse(frame, use, now, 188_001)).toEqual({
      fits: false,
      reason: 'over_period_limit',
    });
  });

  it('does not fit after it ran out or was revoked', () => {
    expect(checkStandingUse(frame, use, new Date('2027-04-01T00:00:00.000Z'), 0)).toEqual({
      fits: false,
      reason: 'expired',
    });
    const revoked = { ...frame, revokedAt: new Date('2026-12-09T09:00:00.000Z') };
    expect(checkStandingUse(revoked, use, now, 0)).toEqual({ fits: false, reason: 'revoked' });
  });
});

describe('period of a standing approval (from the clock, UTC)', () => {
  it('a month starts on its first day', () => {
    expect(periodStart(new Date('2026-12-09T10:00:00.000Z'), 'month').toISOString()).toBe(
      '2026-12-01T00:00:00.000Z',
    );
    expect(periodStart(new Date('2027-01-01T00:00:00.000Z'), 'month').toISOString()).toBe(
      '2027-01-01T00:00:00.000Z',
    );
  });

  it('a week starts on Monday, a day at midnight', () => {
    // 09.12.2026 is a Wednesday.
    expect(periodStart(new Date('2026-12-09T10:00:00.000Z'), 'week').toISOString()).toBe(
      '2026-12-07T00:00:00.000Z',
    );
    expect(periodStart(new Date('2026-12-06T23:00:00.000Z'), 'week').toISOString()).toBe(
      '2026-11-30T00:00:00.000Z',
    );
    expect(periodStart(new Date('2026-12-09T10:00:00.000Z'), 'day').toISOString()).toBe(
      '2026-12-09T00:00:00.000Z',
    );
  });
});

describe('input of a standing approval', () => {
  const valid = {
    granteeId: '11111111-1111-4111-8111-111111111111',
    purpose: 'Verbrauchsmaterial',
    counterparty: 'Stahlhandel Süd',
    currency: 'EUR',
    maxPerUseMinor: 50_000,
    maxPerPeriodMinor: 200_000,
    period: 'month',
    validUntil: '2027-03-31',
  };

  it('accepts integer amounts in cent and a date', () => {
    expect(standingApprovalInputSchema.parse(valid).ok).toBe(true);
  });

  it('refuses amounts that are not whole cents, below one cent or a per-use limit above the period', () => {
    const result = (change: object) => standingApprovalInputSchema.parse({ ...valid, ...change });
    expect(result({ maxPerUseMinor: 12.5 })).toMatchObject({
      ok: false,
      errors: { maxPerUseMinor: 'invalid_format' },
    });
    expect(result({ maxPerPeriodMinor: 0 })).toMatchObject({
      ok: false,
      errors: { maxPerPeriodMinor: 'too_short' },
    });
    expect(result({ maxPerUseMinor: 300_000 })).toMatchObject({
      ok: false,
      errors: { maxPerUseMinor: 'too_long' },
    });
    expect(result({ validUntil: '31.03.2027' })).toMatchObject({
      ok: false,
      errors: { validUntil: 'invalid_format' },
    });
    expect(result({ period: 'year' })).toMatchObject({
      ok: false,
      errors: { period: 'invalid_format' },
    });
  });
});
