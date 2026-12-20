import { and, eq, isNull } from 'drizzle-orm';
import {
  checkDelegation,
  hasGrant,
  permissionChangeInputSchema,
  scopeKey,
  scopeOfInput,
} from '@industryfour/core';
import { ActionDeniedError, defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { actorPermissions } from '../../db/schema.ts';
import { placeTree } from '../../projects/project-repository.ts';
import { listGrants, loadHolder } from '../permission-repository.ts';
import { grantKey, locateTarget, prepareChange } from './permission-change.ts';

/**
 * Action "Recht entziehen": takes a single permission with exactly this scope
 * from an actor. Same rule as giving: only what one could give oneself, never
 * one's own permissions, nothing from the top of the org chart. Permissions the
 * actor gave to others stay (docs/research/Task_06-rechtemodell.md, section 8).
 */
export const revokePermissionAction = defineAction({
  name: 'permission.revoke',
  description:
    'Takes a single permission with exactly this scope from an actor. Only permissions the ' +
    'taker holds himself in the same or a larger scope; nothing from the top of the org chart.',
  input: permissionChangeInputSchema,
  permission: 'permission.revoke',
  events: ['permission.revoked'],
  effect: 'write',
  external: false,
  // Task_08: changing permissions is reserved; agents ask a human first.
  approval: 'for_agents',
  approvalClass: 'permissions',
  locate: locateTarget,
  async handler(ctx, input) {
    const { target, before } = await prepareChange(ctx.scope, input);
    const grant = { permission: input.permission, scope: scopeOfInput(input) };
    const taker = await loadHolder(ctx.scope, ctx.actor);
    if (!taker) throw new ActionDeniedError('unknown_actor');
    // Task_16: projects hang below their units (a unit scope covers them).
    const units = await placeTree(ctx.scope);
    const decision = checkDelegation({ mode: 'revoke', actor: taker, target, grant, units });
    if (!decision.allowed) throw new ActionDeniedError(decision.reason);
    // Task_33: only special rights are taken here; a right of the role changes with the role.
    const special = before.filter((own) => own.origin === 'special');
    if (!hasGrant(special, grant)) {
      const fromRole = hasGrant(
        before.filter((own) => own.origin === 'role'),
        grant,
      );
      throw new InvalidInputError({ permission: fromRole ? 'from_role' : 'not_found' });
    }

    await ctx.scope.tx
      .delete(actorPermissions)
      .where(
        and(
          eq(actorPermissions.tenantId, ctx.scope.tenantId),
          eq(actorPermissions.actorId, target.id),
          eq(actorPermissions.permission, grant.permission),
          eq(actorPermissions.scopeType, grant.scope.type),
          grant.scope.type === 'tenant'
            ? isNull(actorPermissions.scopeId)
            : eq(actorPermissions.scopeId, grant.scope.id),
        ),
      );
    const after = await listGrants(ctx.scope, target.id);
    await ctx.record({
      subject: { type: 'actor', id: target.id },
      dataClass: 'internal',
      payload: {
        permission: grant.permission,
        scope: scopeKey(grant.scope),
        before: before.map(grantKey),
        after: after.map(grantKey),
      },
    });
    return { actorId: target.id };
  },
});
