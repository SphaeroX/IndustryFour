import { randomUUID } from 'node:crypto';
import {
  BASE_CHAT_PERMISSION,
  checkDelegation,
  hasGrant,
  HUMAN_ONLY_PERMISSIONS,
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
  // Task_08: changing permissions is reserved; agents ask a human first.
  approval: 'for_agents',
  approvalClass: 'permissions',
  locate: locateTarget,
  async handler(ctx, input) {
    const { target, before } = await prepareChange(ctx.scope, input);
    const grant = { permission: input.permission, scope: scopeOfInput(input) };
    const giver = await loadHolder(ctx.scope, ctx.actor);
    if (!giver) throw new ActionDeniedError('unknown_actor');
    // Task_16: projects hang below their units (a unit scope covers them).
    const units = await placeTree(ctx.scope);
    const decision = checkDelegation({ mode: 'grant', actor: giver, target, grant, units });
    if (!decision.allowed) throw new ActionDeniedError(decision.reason);
    // Task_35: the base chat of the role is no gift; it may also be given on top.
    const held = before.filter(
      (own) => !(own.origin === 'role' && own.permission === BASE_CHAT_PERMISSION),
    );
    if (hasGrant(held, grant)) throw new InvalidInputError({ permission: 'taken' });
    // Task_08: deciding stays with humans, and is never itself "with approval".
    const humanOnly = (HUMAN_ONLY_PERMISSIONS as readonly string[]).includes(grant.permission);
    if (humanOnly && target.kind !== 'human') {
      throw new InvalidInputError({ permission: 'not_selectable' });
    }
    const level = input.level ?? 'full';
    if (level === 'with_approval' && (humanOnly || grant.permission.startsWith('approval'))) {
      throw new InvalidInputError({ level: 'not_selectable' });
    }

    await ctx.scope.tx.insert(actorPermissions).values({
      id: randomUUID(),
      tenantId: ctx.scope.tenantId,
      actorId: target.id,
      permission: grant.permission,
      scopeType: grant.scope.type,
      scopeId: grant.scope.type === 'tenant' ? null : grant.scope.id,
      grantedBy: giver.id,
      grantedAt: ctx.clock.now(),
      level,
      reason: input.reason ?? null,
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
      ...(input.reason ? { details: { reason: input.reason } } : {}),
    });
    return { actorId: target.id };
  },
});
