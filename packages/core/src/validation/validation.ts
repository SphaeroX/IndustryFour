/** Error codes for a single form field. The UI maps them to text keys. */
export type FieldErrorCode =
  | 'required'
  | 'too_short'
  | 'too_long'
  | 'invalid_format'
  | 'not_selectable'
  | 'taken'
  // Task_35: the base chat belongs to every role and is never taken.
  | 'base_chat'
  // Rules of the org chart (Task_05): unknown or deactivated reference, a move
  // that would create a cycle, the human top that stays in place.
  | 'not_found'
  | 'inactive'
  | 'creates_cycle'
  | 'top_fixed'
  // Tasks (Task_07): a transition the state machine does not allow from the
  // current state; a rejection when nobody is left to take the task.
  | 'not_allowed'
  | 'no_candidate'
  // Approvals (Task_08): the values changed since the decider saw them.
  | 'stale'
  // Agents (Task_12): the core memory would pass its limit.
  | 'memory_full'
  // Projects and documents (Task_16): a closed project, the lead who cannot be
  // removed, a version that is no longer the current one or already waits.
  | 'closed'
  | 'lead'
  | 'not_current'
  | 'already_submitted'
  // Ledger (Task_18): more than is left of an open item.
  | 'exceeds_remainder'
  // Purchasing (Task_19): more than is in stock or open on an order, an item
  // the supplier does not sell, an order beyond the largest amount.
  | 'exceeds_stock'
  | 'exceeds_open'
  | 'not_in_catalog'
  | 'too_large'
  // Ventures (Task_23): a requirement of the catalogue that does not apply to
  // the product, a word of a statement in hints on regulations.
  | 'not_applicable'
  | 'banned_word'
  // Ventures (Task_24): a proposed price that does not cover the costs.
  | 'below_cost'
  // Offers (Task_25): a cover letter that names other numbers than the offer.
  | 'mismatch'
  // Roles (Task_33): a right the actor has from its role, not as a special right.
  | 'from_role'
  // Goals (Task_37): a goal dropped while sub-goals or tasks are still open.
  | 'has_dependents';

export type FieldErrors<Field extends string> = Partial<Record<Field, FieldErrorCode>>;

export type ValidationResult<Value, Field extends string> =
  { ok: true; value: Value } | { ok: false; errors: FieldErrors<Field> };

/** Reads a property of untrusted input as a string; anything else counts as missing. */
export function readString(raw: unknown, key: string): string | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const value = (raw as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
}
