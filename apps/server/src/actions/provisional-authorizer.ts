import { isMasterUser } from '../tenants/tenant-repository.ts';
import type { Authorizer } from './catalog.ts';

/**
 * Provisional permission check until Task_06 (rights model) replaces it: the
 * master user of the tenant may run every action, nobody else any. The one
 * exception is `tenant.create`, run by the person signing up, who becomes the
 * master user through it. Agents are refused until they get permissions.
 */
export const masterUserOnly: Authorizer = async ({ actor, action }, { scope }) => {
  if (action === 'tenant.create') return { allowed: true };
  if (actor.kind === 'human' && (await isMasterUser(scope, actor.id))) return { allowed: true };
  return { allowed: false, reason: 'master_user_only' };
};
