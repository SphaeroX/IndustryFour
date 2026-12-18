import { CURRENCIES, MAX_AMOUNT_MINOR } from '../money/money.ts';
import { s, type Infer } from '../validation/schema.ts';

/**
 * Standing approvals (Task_08, concept 5.5 "Beschluss Dauerfreigaben"): a human
 * approves a frame once, e.g. "consumables at supplier X up to 200 € a month";
 * inside it an actor acts without a single approval, every use is recorded and
 * reported to the approver. Anything outside (other counterparty, purpose,
 * higher amount, after the end or a revocation) needs a single approval.
 * Amounts are integers in cent; periods come from the clock.
 */

export const STANDING_PERIODS = ['day', 'week', 'month'] as const;
export type StandingPeriod = (typeof STANDING_PERIODS)[number];

/**
 * Classes a standing approval can cover: money (Task_08) and, since Task_25,
 * offers to customers (external messages; decided on 18.12.2026).
 */
export const STANDING_CLASSES = ['money', 'external_message'] as const;
export type StandingClass = (typeof STANDING_CLASSES)[number];

/** Counterparty of a frame for offers that stands for every customer (never for money). */
export const ANY_COUNTERPARTY = '*';

/** The frame of a standing approval as the check sees it. */
export interface StandingFrame {
  /** Class of the frame; missing: money. */
  approvalClass?: string;
  granteeId: string;
  purpose: string;
  counterparty: string;
  currency: string;
  maxPerUseMinor: number;
  maxPerPeriodMinor: number;
  period: StandingPeriod;
  validUntil: Date;
  revokedAt: Date | null;
}

/** What an action wants to spend. */
export interface StandingUse {
  actorId: string;
  purpose: string;
  counterparty: string;
  currency: string;
  amountMinor: number;
}

export type StandingMiss =
  | 'other_grantee'
  | 'other_purpose'
  | 'other_counterparty'
  | 'other_currency'
  | 'over_use_limit'
  | 'over_period_limit'
  | 'expired'
  | 'revoked';

/** Purpose and counterparty compare without regard to case and surrounding blanks. */
export function sameLabel(a: string, b: string): boolean {
  const normal = (text: string) => text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');
  return normal(a) === normal(b);
}

/** Start of the period that contains `now` (UTC; weeks start on Monday). */
export function periodStart(now: Date, period: StandingPeriod): Date {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();
  if (period === 'month') return new Date(Date.UTC(year, month, 1));
  if (period === 'day') return new Date(Date.UTC(year, month, day));
  const sinceMonday = (now.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(year, month, day - sinceMonday));
}

/**
 * Whether a use fits the frame, given what was already used in the current
 * period. The server counts `usedInPeriod` under a row lock, so that two uses at
 * the same time cannot exceed the frame together.
 */
export function checkStandingUse(
  frame: StandingFrame,
  use: StandingUse,
  now: Date,
  usedInPeriod: number,
): { fits: true } | { fits: false; reason: StandingMiss } {
  const miss = (reason: StandingMiss) => ({ fits: false as const, reason });
  if (frame.revokedAt !== null && frame.revokedAt <= now) return miss('revoked');
  if (now > frame.validUntil) return miss('expired');
  if (use.actorId !== frame.granteeId) return miss('other_grantee');
  if (!sameLabel(use.purpose, frame.purpose)) return miss('other_purpose');
  const anyCounterparty =
    frame.counterparty.trim() === ANY_COUNTERPARTY && (frame.approvalClass ?? 'money') !== 'money';
  if (!anyCounterparty && !sameLabel(use.counterparty, frame.counterparty)) {
    return miss('other_counterparty');
  }
  if (use.currency !== frame.currency) return miss('other_currency');
  if (use.amountMinor > frame.maxPerUseMinor) return miss('over_use_limit');
  if (usedInPeriod + use.amountMinor > frame.maxPerPeriodMinor) return miss('over_period_limit');
  return { fits: true };
}

const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const amount = (description: string) =>
  s.integer({ min: 1, max: MAX_AMOUNT_MINOR, description: `${description} In cent (integer).` });

/** Input of `standing_approval.create`. */
export const standingApprovalInputSchema = s.object(
  {
    granteeId: s.uuid({ description: 'Actor who may act inside the frame.' }),
    purpose: s.string({
      maxLength: 200,
      description: 'Purpose or group of goods, e.g. "Verbrauchsmaterial".',
    }),
    counterparty: s.string({
      maxLength: 200,
      description: 'Counterparty, e.g. the supplier; "*" for offers to every customer.',
    }),
    approvalClass: s.optional(
      s.string({
        oneOf: STANDING_CLASSES,
        description: 'What the frame covers: money (default) or external_message (offers).',
      }),
    ),
    currency: s.string({ oneOf: CURRENCIES, description: 'Currency of the amounts.' }),
    maxPerUseMinor: amount('Upper limit of one use.'),
    maxPerPeriodMinor: amount('Upper limit of all uses in one period.'),
    period: s.string({ oneOf: STANDING_PERIODS, description: 'Period of the upper limit.' }),
    validUntil: s.string({
      pattern: DATE_PATTERN,
      description: 'Last day the standing approval can be used (YYYY-MM-DD, inclusive).',
    }),
  },
  {
    rules(value) {
      if (
        value.maxPerUseMinor !== undefined &&
        value.maxPerPeriodMinor !== undefined &&
        value.maxPerUseMinor > value.maxPerPeriodMinor
      ) {
        return { maxPerUseMinor: 'too_long' };
      }
      if (
        value.counterparty?.trim() === ANY_COUNTERPARTY &&
        (value.approvalClass ?? 'money') === 'money'
      ) {
        return { counterparty: 'not_selectable' };
      }
      return {};
    },
  },
);
export type StandingApprovalInput = Infer<typeof standingApprovalInputSchema>;

/** End of the last valid day (inclusive) of a standing approval. */
export function endOfValidDay(date: string): Date {
  return new Date(`${date}T23:59:59.999Z`);
}

export const standingApprovalRefInputSchema = s.object({
  standingApprovalId: s.uuid({ description: 'The standing approval.' }),
});
export type StandingApprovalRefInput = Infer<typeof standingApprovalRefInputSchema>;
