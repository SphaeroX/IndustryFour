import { describe, expect, it } from 'vitest';
import {
  checkStandingUse,
  standingApprovalInputSchema,
  type StandingFrame,
} from '@industryfour/core';

// Task_25: standing approvals for offers (class external_message). Decided on
// 18.12.2026: a frame may name every customer ("*") for offers; for money a
// counterparty is always named.

const offers: StandingFrame = {
  approvalClass: 'external_message',
  granteeId: 'sales-agent',
  purpose: 'Normschrauben',
  counterparty: '*',
  currency: 'EUR',
  maxPerUseMinor: 500_000,
  maxPerPeriodMinor: 2_000_000,
  period: 'month',
  validUntil: new Date('2027-12-31T23:59:59.999Z'),
  revokedAt: null,
};
const use = {
  actorId: 'sales-agent',
  purpose: 'Normschrauben',
  counterparty: 'Nordhafen Maschinenbau GmbH',
  currency: 'EUR',
  amountMinor: 72_000,
};
const now = new Date('2027-01-04T10:00:00.000Z');

describe('a frame for offers', () => {
  it('"*" covers every customer', () => {
    expect(checkStandingUse(offers, use, now, 0)).toEqual({ fits: true });
  });

  it('the purpose (product) and the limits still count', () => {
    expect(checkStandingUse(offers, { ...use, purpose: 'Zeichnungsteile' }, now, 0)).toEqual({
      fits: false,
      reason: 'other_purpose',
    });
    expect(checkStandingUse(offers, { ...use, amountMinor: 500_001 }, now, 0)).toEqual({
      fits: false,
      reason: 'over_use_limit',
    });
  });

  it('for money "*" is only a name: it never stands for every counterparty', () => {
    const money: StandingFrame = { ...offers, approvalClass: 'money' };
    expect(checkStandingUse(money, use, now, 0)).toEqual({
      fits: false,
      reason: 'other_counterparty',
    });
    // A frame without class is a frame for money (Task_08).
    const plain: StandingFrame = { ...offers };
    delete plain.approvalClass;
    expect(checkStandingUse(plain, use, now, 0)).toEqual({
      fits: false,
      reason: 'other_counterparty',
    });
  });
});

describe('the input of a frame', () => {
  const input = {
    granteeId: '7d0f5a52-0d43-4c2e-9a39-5c4d2f0e8b11',
    purpose: 'Normschrauben',
    counterparty: '*',
    currency: 'EUR',
    maxPerUseMinor: 500_000,
    maxPerPeriodMinor: 2_000_000,
    period: 'month',
    validUntil: '2027-12-31',
  };

  it('takes the class for offers; without a class it is money', () => {
    const offer = standingApprovalInputSchema.parse({
      ...input,
      approvalClass: 'external_message',
    });
    expect(offer).toMatchObject({ ok: true, value: { approvalClass: 'external_message' } });
    const plain = standingApprovalInputSchema.parse({ ...input, counterparty: 'Drahtwerk' });
    expect(plain.ok).toBe(true);
  });

  it('refuses another class and "*" for money', () => {
    expect(
      standingApprovalInputSchema.parse({ ...input, approvalClass: 'personnel' }),
    ).toMatchObject({ ok: false, errors: { approvalClass: 'invalid_format' } });
    expect(standingApprovalInputSchema.parse(input)).toMatchObject({
      ok: false,
      errors: { counterparty: 'not_selectable' },
    });
  });
});
