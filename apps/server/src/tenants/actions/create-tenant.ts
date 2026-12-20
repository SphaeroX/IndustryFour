import {
  createTenantInputSchema,
  internalMailDomain,
  loginEmailFor,
  resolveRole,
} from '@industryfour/core';
import { defineAction } from '../../actions/catalog.ts';
import { insertActor } from '../../actors/actions/create-actor.ts';
import { tenants } from '../../db/schema.ts';
import { createStartRoles } from '../../permissions/actions/role-actions.ts';

/** Role title of the master user, the first human actor of a tenant. */
export const MASTER_USER_ROLE_TITLE = 'CEO';

/**
 * Action "Firma anlegen": the tenant and its master user. The only action whose
 * caller comes into existence through it: the person signing up is invoked as
 * the human actor with the id the master user gets (see tenants/sign-up.ts).
 */
export const createTenantAction = defineAction({
  name: 'tenant.create',
  description: 'Creates a company (tenant) together with its master user, the first human actor.',
  input: createTenantInputSchema,
  permission: 'tenant.create',
  events: ['tenant.created', 'actor.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind !== 'human') throw new Error('A tenant is created by a human');
    const masterActorId = ctx.actor.id;
    const mailDomain = internalMailDomain(input.mailDomainLabel);
    await ctx.scope.tx.insert(tenants).values({
      id: ctx.scope.tenantId,
      name: input.tenantName,
      mailDomain,
      operatingMode: input.operatingMode,
      masterActorId,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      name: 'tenant.created',
      subject: { type: 'tenant', id: ctx.scope.tenantId },
      payload: { operatingMode: input.operatingMode, masterActorId },
      details: { name: input.tenantName, mailDomain },
    });
    // The master user is the top of the org chart: no supervisor, no org unit. It
    // gets the role CEO (Task_33: every permission for the whole company, fixed):
    // nobody exists yet who could give it, so this is the one role without a giver.
    const ceoRoleId = await createStartRoles(ctx);
    await insertActor(ctx, {
      id: masterActorId,
      kind: 'human',
      displayName: input.displayName,
      email: loginEmailFor(input.loginName, input.mailDomainLabel),
      roleTitle: MASTER_USER_ROLE_TITLE,
      supervisorId: null,
      orgUnitId: null,
      password: input.password,
      roleTemplate: 'ceo',
      roleId: ceoRoleId,
      roleGrants: resolveRole({ isCeo: true, entries: [] }, { kind: 'human', orgUnitId: null }),
      grants: [],
    });
    return { tenantId: ctx.scope.tenantId, actorId: masterActorId };
  },
});
