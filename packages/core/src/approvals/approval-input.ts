import { CURRENCIES, MAX_AMOUNT_MINOR } from '../money/money.ts';
import { s, type Infer } from '../validation/schema.ts';
import { APPROVAL_CLASS_PATTERN } from './approval-states.ts';

/**
 * Input schemas of the approval actions (Task_08). The decider never appears in
 * an input: the server takes him from the session. Free text (reasons) goes into
 * the details of an event, never into its hashed payload.
 */

const CHECKSUM_PATTERN = /^[0-9a-f]{64}$/;
const approvalId = s.uuid({ description: 'The approval request.' });
const checksum = s.string({
  pattern: CHECKSUM_PATTERN,
  description: 'Check value of the frozen values the decider saw (from the approval view).',
});
const reason = (description: string) => s.string({ maxLength: 2000, description });

export const approveInputSchema = s.object({
  approvalId,
  checksum,
  reason: s.optional(reason('Optional reason, seen by the requester.')),
});
export type ApproveInput = Infer<typeof approveInputSchema>;

export const rejectApprovalInputSchema = s.object({
  approvalId,
  checksum,
  reason: reason('Why the request is rejected (required).'),
});
export type RejectApprovalInput = Infer<typeof rejectApprovalInputSchema>;

export const requestRevisionInputSchema = s.object({
  approvalId,
  checksum,
  reason: reason('What the requester should change (required).'),
});
export type RequestRevisionInput = Infer<typeof requestRevisionInputSchema>;

export const approvalRefInputSchema = s.object({ approvalId });
export type ApprovalRefInput = Infer<typeof approvalRefInputSchema>;

/** Input of `approval_rule.create`: a company marks an action as needing approval. */
export const approvalRuleInputSchema = s.object({
  actionName: s.string({
    maxLength: 100,
    pattern: /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/,
    description: 'Name of the action that needs an approval from now on.',
  }),
  approvalClass: s.string({
    pattern: APPROVAL_CLASS_PATTERN,
    description: 'Class of the approval (built in or a new code of the company).',
  }),
  decisionHours: s.optional(
    s.integer({ min: 1, max: 720, description: 'Hours to decide before it goes up; default 48.' }),
  ),
});
export type ApprovalRuleInput = Infer<typeof approvalRuleInputSchema>;

/**
 * Input of `test_purchase.place`: the stand-in for "spending money" until the
 * ledger (Task_18) and purchasing (Task_19) bring real actions.
 */
export const testPurchaseInputSchema = s.object({
  amountMinor: s.integer({ min: 1, max: MAX_AMOUNT_MINOR, description: 'Amount in cent.' }),
  currency: s.string({ oneOf: CURRENCIES, description: 'Currency.' }),
  counterparty: s.string({ maxLength: 200, description: 'Who gets the money (supplier).' }),
  purpose: s.string({ maxLength: 200, description: 'Purpose or group of goods.' }),
});
export type TestPurchaseInput = Infer<typeof testPurchaseInputSchema>;
