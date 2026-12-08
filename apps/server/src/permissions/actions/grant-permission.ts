import { randomUUID } from 'node:crypto';
import {
  checkDelegation,
  hasGrant,
  permissionChangeInputSchema,
  scopeKey,
  scopeOfInput,
} from '@industryfour/core';
import { ActionDeniedError, defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { actorPermissions } from '../../db/schema.ts';
import { listGrants, listUnitNodes, loadHolder } from '../permission-repository.ts';
import { grantKey, locateTarget, prepareChange } from './permission-change.ts';

/**
 * Action "Recht vergeben": gives an actor a single permission for the whole
 * company or an org unit. Delegation rule: only a permission the giver holds
 * himself in the same or a larger scope, only to actors inside the scope of his
 * own `permission.grant`, never to himself. The event keeps before and after.
 */
export const grantPermissionAction = defineAction({
  name: 'permission.grant',
  description:
    'Gives an actor a single permission for the whole company or an org unit (with its ' +
    'sub-units). Only permissions the giver holds himself in the same or a larger scope.',
  input: permissionChangeInputSchema,
  permission: 'permission.grant',
  events: ['permission.granted'],
  effect: 'write',
  external: false,
  approval: 'none',
  locate: locateTarget,
  async handler(ctx, input) {
    const { target, before } = await prepareChange(ctx.scope, input);
    const grant = { permission: input.permission, scope: scopeOfInput(input) };
    const giver = await loadHolder(ctx.scope, ctx.actor);
    if (!giver) throw new ActionDeniedError('unknown_actor');
    const units = await listUnitNodes(ctx.scope);
    const decision = checkDelegation({ mode: 'grant', actor: giver, target, grant, units });
    if (!decision.allowed) throw new ActionDeniedError(decision.reason);
    if (hasGrant(before, grant)) throw new InvalidInputError({ permission: 'taken' });

    await ctx.scope.tx.insert(actorPermissions).values({
      id: randomUUID(),
      tenantId: ctx.scope.tenantId,
      actorId: target.id,
      permission: grant.permission,
      scopeType: grant.scope.type,
      scopeId: grant.scope.type === 'tenant' ? null : grant.scope.id,
      grantedBy: giver.id,
      grantedAt: ctx.clock.now(),
    });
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
