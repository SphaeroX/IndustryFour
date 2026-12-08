import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  addressLocalPartOf,
  checkSupervisor,
  createActorInputSchema,
  uniqueLocalPart,
  type ActorKind,
  type FieldErrorCode,
} from '@industryfour/core';
import { defineAction, InvalidInputError, type ActionContext } from '../../actions/catalog.ts';
import { hashPassword } from '../../auth/password.ts';
import { actors, credentials, tenants } from '../../db/schema.ts';
import { addressesInUse, listActors, listOrgUnits } from '../actor-repository.ts';

export interface NewActor {
  id: string;
  kind: ActorKind;
  displayName: string;
  email: string;
  roleTitle: string;
  /** Null only for the top (the master user). */
  supervisorId: string | null;
  orgUnitId: string | null;
  /** Humans only: they log in with address and password. */
  password?: string;
}

/**
 * Inserts an actor (with login for humans) and records `actor.created`.
 * Shared by the actions `actor.create` and `tenant.create` (master user); only
 * callable from inside an action, because it needs the action context.
 */
export async function insertActor(ctx: ActionContext, actor: NewActor): Promise<string> {
  const createdAt = ctx.clock.now();
  await ctx.scope.tx.insert(actors).values({
    id: actor.id,
    tenantId: ctx.scope.tenantId,
    kind: actor.kind,
    displayName: actor.displayName,
    email: actor.email,
    roleTitle: actor.roleTitle,
    supervisorId: actor.supervisorId,
    orgUnitId: actor.orgUnitId,
    createdAt,
  });
  const canLogIn = actor.kind === 'human' && actor.password !== undefined;
  if (canLogIn) {
    const passwordHash = await hashPassword(actor.password!);
    await ctx.scope.tx
      .insert(credentials)
      .values({ actorId: actor.id, tenantId: ctx.scope.tenantId, passwordHash, createdAt });
  }
  await ctx.record({
    name: 'actor.created',
    subject: { type: 'actor', id: actor.id },
    payload: {
      kind: actor.kind,
      canLogIn,
      supervisorId: actor.supervisorId,
      orgUnitId: actor.orgUnitId,
    },
    // Names and addresses are personal data: unhashed details, never the hashed payload.
    details: { displayName: actor.displayName, email: actor.email, roleTitle: actor.roleTitle },
  });
  return actor.id;
}

/**
 * Action "Akteur anlegen": a human or an AI agent in the org chart, with
 * supervisor (default: the top), org unit and an address in the mail domain of
 * the tenant, derived from the name unless given. Only humans get a password.
 */
export const createActorAction = defineAction({
  name: 'actor.create',
  description:
    'Creates a human or an AI agent in the org chart below a supervisor, with role title, ' +
    'org unit and an address in the company mail domain. Humans log in with a password; ' +
    'agents have none.',
  input: createActorInputSchema,
  permission: 'actor.create',
  events: ['actor.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const kind = input.kind ?? 'human';
    const [tenant] = await ctx.scope.tx
      .select({ mailDomain: tenants.mailDomain, masterActorId: tenants.masterActorId })
      .from(tenants)
      .where(eq(tenants.id, ctx.scope.tenantId));
    if (!tenant?.masterActorId) throw new Error('Tenant of the scope has no master user');

    const errors: Record<string, FieldErrorCode> = {};
    if (kind === 'human' && input.password === undefined) errors.password = 'required';
    if (kind === 'agent' && input.password !== undefined) errors.password = 'not_selectable';
    const supervisorId = input.supervisorId ?? tenant.masterActorId;
    const supervisor = checkSupervisor(await listActors(ctx.scope), supervisorId);
    if (supervisor) errors.supervisorId = supervisor;
    if (input.orgUnitId !== undefined) {
      const units = await listOrgUnits(ctx.scope);
      if (!units.some((unit) => unit.id === input.orgUnitId)) errors.orgUnitId = 'not_found';
    }
    const inUse = await addressesInUse(ctx.scope);
    const domain = `@${tenant.mailDomain}`;
    if (input.loginName !== undefined && inUse.has(`${input.loginName}${domain}`)) {
      errors.loginName = 'taken';
    }
    if (Object.keys(errors).length > 0) throw new InvalidInputError(errors);

    const taken = new Set(
      [...inUse]
        .filter((email) => email.endsWith(domain))
        .map((email) => email.slice(0, -domain.length)),
    );
    const local = input.loginName ?? uniqueLocalPart(addressLocalPartOf(input.displayName), taken);
    const id = await insertActor(ctx, {
      id: randomUUID(),
      kind,
      displayName: input.displayName,
      email: `${local}${domain}`,
      roleTitle: input.roleTitle,
      supervisorId,
      orgUnitId: input.orgUnitId ?? null,
      ...(kind === 'human' ? { password: input.password } : {}),
    });
    return { actorId: id };
  },
});
