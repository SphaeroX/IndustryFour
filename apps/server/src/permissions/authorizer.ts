import { eq } from 'drizzle-orm';
import { BOOTSTRAP_PERMISSIONS, checkPermission } from '@industryfour/core';
import type { Authorizer } from '../actions/catalog.ts';
import { tenants } from '../db/schema.ts';
import { listUnitNodes, loadHolder } from './permission-repository.ts';

/**
 * The permission check of the application (Task_06), hooked into the action
 * catalog: the acting human or agent must be active and hold the permission of
 * the action with a scope covering every place the action touches. Everything
 * else is refused. Agents run through exactly the same check.
 *
 * The only exception is founding a company (`tenant.create`): nobody exists who
 * could hold a permission yet, so it is allowed exactly while the tenant does not
 * exist.
 */
export const rightsAuthorizer: Authorizer = async (request, { scope, locations }) => {
  if ((BOOTSTRAP_PERMISSIONS as readonly string[]).includes(request.permission)) {
    const [existing] = await scope.tx
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.id, scope.tenantId));
    return existing ? { allowed: false, reason: 'tenant_exists' } : { allowed: true };
  }
  const holder = await loadHolder(scope, request.actor);
  if (!holder) return { allowed: false, reason: 'unknown_actor' };
  return checkPermission(holder, request.permission, await locations(), await listUnitNodes(scope));
};
