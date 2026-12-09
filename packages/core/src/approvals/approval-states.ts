/**
 * Approvals (Task_08, concept 5.5): far-reaching actions need the decision of a
 * human. A request freezes the checked input of the action; the decider sees
 * exactly these values and approves, rejects or asks for a revision. Approving
 * runs the frozen action exactly once.
 */

/**
 * Classes of actions that a human decides (concept 5.5), plus the class of
 * actions that need an approval only because the actor holds the permission
 * "only with approval". A company adds further classes with its own rules
 * (`approval_rule.create`).
 */
export const APPROVAL_CLASSES = [
  'money',
  'personnel',
  'permissions',
  'external_message',
  'production_release',
  'restricted_permission',
] as const;
export type BuiltInApprovalClass = (typeof APPROVAL_CLASSES)[number];

/** Code of a class, built in or added by a company. */
export const APPROVAL_CLASS_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;

/** Why an action needs an approval. */
export const APPROVAL_REASONS = [
  /** The action belongs to an approval class (hiring, spending money). */
  'action_class',
  /** The actor holds the permission only "with approval". */
  'permission_level',
  /** The company marked the action (`approval_rule.create`). */
  'tenant_rule',
  /** The action may be done by humans directly, but an agent asks for it. */
  'agent',
  /**
   * Task_14: the decision AI rated an agent's call as risky (or could not rate
   * it). Only ever on top of the fixed rules; the decider is always a human.
   */
  'decision_ai',
] as const;
export type ApprovalReason = (typeof APPROVAL_REASONS)[number];

export const APPROVAL_STATES = ['pending', 'revision_requested', 'approved', 'rejected'] as const;
export type ApprovalState = (typeof APPROVAL_STATES)[number];

export const APPROVAL_STEPS = [
  'approve',
  'reject',
  'request_revision',
  'resubmit',
  'escalate',
] as const;
export type ApprovalStep = (typeof APPROVAL_STEPS)[number];

const TRANSITIONS: Record<ApprovalState, Partial<Record<ApprovalStep, ApprovalState>>> = {
  pending: {
    approve: 'approved',
    reject: 'rejected',
    request_revision: 'revision_requested',
    escalate: 'pending',
  },
  revision_requested: { resubmit: 'pending' },
  approved: {},
  rejected: {},
};

/** The state after a step, or null when the step is not allowed now. */
export function nextApprovalState(state: ApprovalState, step: ApprovalStep): ApprovalState | null {
  return TRANSITIONS[state][step] ?? null;
}

/** Time the decider has before the request goes one level up (task assumption, adjustable per rule). */
export const DEFAULT_DECISION_HOURS = 48;

/** Version of the check value; a new rule gets a new version. */
export const APPROVAL_CHECKSUM_VERSION = 'i4-approval-v1';

/**
 * The text the check value (SHA-256, computed by the server) is taken over: the
 * action and exactly the frozen values, keys sorted, so that the same values
 * always give the same check value and any change gives another.
 */
export function approvalChecksumMaterial(
  action: string,
  input: Record<string, unknown>,
  sealed: Record<string, string>,
): string {
  return canonicalJson({ v: APPROVAL_CHECKSUM_VERSION, action, input, sealed });
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
