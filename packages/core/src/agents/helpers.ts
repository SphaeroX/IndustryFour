import { checkPermissionLevel, type Grant, type Holder } from '../permissions/check.ts';
import { HUMAN_ONLY_PERMISSIONS } from '../permissions/permissions.ts';
import type { Scope, UnitNode } from '../permissions/scope.ts';
import { s, type Infer } from '../validation/schema.ts';

/**
 * Co-workers (Task_15, concept 5.6): time-limited helper agents an agent creates
 * for a part of its task. A helper is a real actor (audit trail, costs, org
 * chart) below its creator; it holds at most the rights of its creator (checked
 * again at every action, so a later revocation from the creator also binds the
 * helper), spends the budget of its creator and ends with the task.
 *
 * Creating one needs no approval (decided for the user on 09.12.2026): concept
 * 5.6 counts only a permanent agent as hiring; a helper gives nothing new, ends
 * by itself and is bounded by the limits below.
 */
export const HELPER_LIMITS = {
  /** Helpers an agent may have at the same time (default; per agent 0..ceiling). */
  defaultMaxHelpers: 3,
  maxHelpersCeiling: 10,
  /** Lifetime on the company clock (default and upper bound). */
  defaultLifetimeMinutes: 120,
  maxLifetimeMinutes: 480,
  subtaskChars: 2000,
} as const;

/** Never passed to a helper: no helpers of helpers, nothing reserved for humans. */
export const HELPER_EXCLUDED_PERMISSIONS = ['helper.create', ...HUMAN_ONLY_PERMISSIONS] as const;

const NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

export const createHelperInputSchema = s.object({
  taskId: s.uuid({ description: 'Your own open task the helper works for; it ends with it.' }),
  name: s.string({ maxLength: 80, description: 'Display name of the helper.' }),
  subtask: s.string({
    maxLength: HELPER_LIMITS.subtaskChars,
    description: 'What the helper is to do and report back to you.',
  }),
  tools: s.stringList({
    pattern: NAME,
    maxItems: 40,
    description: 'Tools of the helper, taken from your own tool list.',
  }),
  permissions: s.stringList({
    pattern: NAME,
    maxItems: 40,
    description: 'Permissions passed on from your own (same scope); nothing else.',
  }),
  lifetimeMinutes: s.optional(
    s.integer({
      min: 5,
      max: HELPER_LIMITS.maxLifetimeMinutes,
      description: `Ends at the latest after this time (default ${HELPER_LIMITS.defaultLifetimeMinutes}).`,
    }),
  ),
});
export type CreateHelperInput = Infer<typeof createHelperInputSchema>;

export type HelperGrantsResult =
  | { ok: true; grants: Grant[] }
  | { ok: false; reason: 'permission_not_held' | 'permission_not_passable'; permission: string };

/**
 * The grants of a new helper: for each requested permission the creator's own
 * full grants of it, same scope. Never more (principle 5), never the excluded
 * ones, never a permission the creator holds only "with approval".
 */
export function helperGrants(creator: Holder, requested: readonly string[]): HelperGrantsResult {
  const grants: Grant[] = [];
  for (const permission of requested) {
    if ((HELPER_EXCLUDED_PERMISSIONS as readonly string[]).includes(permission)) {
      return { ok: false, reason: 'permission_not_passable', permission };
    }
    const own = creator.grants.filter(
      (grant) => grant.permission === permission && grant.level !== 'with_approval',
    );
    if (own.length === 0) return { ok: false, reason: 'permission_not_held', permission };
    for (const grant of own) grants.push({ permission, scope: grant.scope });
  }
  return { ok: true, grants };
}

export type HelperToolsResult = { ok: true } | { ok: false; tool: string };

/** The tools of a helper come from the creator's list; never the helper tool itself. */
export function checkHelperTools(
  creatorTools: readonly string[],
  requested: readonly string[],
): HelperToolsResult {
  for (const tool of requested) {
    if (tool === 'helper.create' || !creatorTools.includes(tool)) return { ok: false, tool };
  }
  return { ok: true };
}

/**
 * The rights of a helper are the intersection with its creator's, checked at
 * each action: allowed only when both hold the permission for every place (and
 * both are active). Needs an approval when either holds it only with approval.
 */
export function checkHelperPermission(
  helper: Holder,
  creator: Holder,
  permission: string,
  locations: readonly Scope[],
  units: readonly UnitNode[],
): ReturnType<typeof checkPermissionLevel> {
  const own = checkPermissionLevel(helper, permission, locations, units);
  if (!own.allowed) return own;
  const creators = checkPermissionLevel(creator, permission, locations, units);
  if (!creators.allowed) return creators;
  return { allowed: true, withApproval: own.withApproval || creators.withApproval };
}

/** Why a helper ended (audit trail, org chart). */
export const HELPER_END_REASONS = [
  'done',
  'task_closed',
  'expired',
  'stopped',
  'budget',
  'creator_ended',
  'run_ended',
] as const;
export type HelperEndReason = (typeof HELPER_END_REASONS)[number];
