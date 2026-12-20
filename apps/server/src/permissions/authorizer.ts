import { eq } from 'drizzle-orm';
import {
  BOOTSTRAP_PERMISSIONS,
  COMMISSION_PERMISSION,
  SYSTEM_PERMISSIONS,
} from '@industryfour/core';
import type { Authorizer } from '../actions/catalog.ts';
import { tenants } from '../db/schema.ts';
import { actorMay } from '../projects/project-repository.ts';
import { commissionAllowed, roleOfActor } from '../tasks/commission-repository.ts';

/**
 * The permission check of the application (Task_06), hooked into the action
 * catalog: the acting human or agent must be active and hold the permission of
 * the action with a scope covering every place the action touches. Everything
 * else is refused. Agents run through exactly the same check.
 *
 * The only exception is founding a company (`tenant.create`): nobody exists who
 * could hold a permission yet, so it is allowed exactly while the tenant does not
 * exist.
 *
 * The system itself (assignment rule, deadline run; Task_07) holds exactly the
 * permissions in `SYSTEM_PERMISSIONS`, which nobody else can hold, and none of
 * the permissions of humans and agents.
 *
 * Task_15: a time-limited helper acts with the intersection of its own and its
 * creator's rights, read at every action: what the creator loses (or never
 * had), the helper cannot do either (principle 5).
 *
 * Task_16: taking part in a project gives the permissions of a participant for
 * that project, read at every action (removed: gone at once); projects hang
 * below their units in the tree the check walks (`actorMay`).
 *
 * Task_36: commissioning another role (`commission.give`) is allowed along a
 * commission path only, for humans and agents alike; the CEO may always. An
 * agent, which never holds `message.send` from its role, may write to a
 * position whose role a path of its own leads to.
 */
export const rightsAuthorizer: Authorizer = async (request, { scope, locations }) => {
  if ((BOOTSTRAP_PERMISSIONS as readonly string[]).includes(request.permission)) {
    const [existing] = await scope.tx
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.id, scope.tenantId));
    return existing ? { allowed: false, reason: 'tenant_exists' } : { allowed: true };
  }
  if ((SYSTEM_PERMISSIONS as readonly string[]).includes(request.permission)) {
    return request.actor.kind === 'system'
      ? { allowed: true }
      : { allowed: false, reason: 'system_only' };
  }
  if (request.actor.kind === 'system') return { allowed: false, reason: 'unknown_actor' };
  if (request.permission === COMMISSION_PERMISSION) {
    return (await commissionAllowed(scope, request.actor, targetRole(request.input)))
      ? { allowed: true }
      : { allowed: false, reason: 'no_commission_path' };
  }
  const decision = await actorMay(scope, request.actor, request.permission, await locations());
  if (
    !decision.allowed &&
    request.permission === 'message.send' &&
    request.actor.kind === 'agent'
  ) {
    const recipientId = field(request.input, 'recipientId');
    const toRoleId = recipientId ? await roleOfActor(scope, recipientId) : null;
    if (toRoleId && (await commissionAllowed(scope, request.actor, toRoleId))) {
      return { allowed: true };
    }
  }
  if (!decision.allowed) return { allowed: false, reason: decision.reason ?? 'missing_permission' };
  // Task_08: a permission held "only with approval" sends the action to a human.
  return decision.withApproval ? { allowed: true, withApproval: true } : { allowed: true };
};

function field(input: unknown, name: string): string | null {
  if (!input || typeof input !== 'object') return null;
  const value = (input as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : null;
}

/** The target role of a commission; null for `check()` (no input yet). */
function targetRole(input: unknown): string | null {
  return field(input, 'toRoleId');
}
