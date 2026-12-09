import { eq } from 'drizzle-orm';
import { BOOTSTRAP_PERMISSIONS, SYSTEM_PERMISSIONS } from '@industryfour/core';
import type { Authorizer } from '../actions/catalog.ts';
import { tenants } from '../db/schema.ts';
import { actorMay } from '../projects/project-repository.ts';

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
  const decision = await actorMay(scope, request.actor, request.permission, await locations());
  if (!decision.allowed) return { allowed: false, reason: decision.reason ?? 'missing_permission' };
  // Task_08: a permission held "only with approval" sends the action to a human.
  return decision.withApproval ? { allowed: true, withApproval: true } : { allowed: true };
};
