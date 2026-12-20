import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  addressLocalPartOf,
  checkSupervisor,
  checkTemplate,
  createActorInputSchema,
  NO_ROLE_CODE,
  resolveRole,
  withoutBaseChat,
  scopeKey,
  uniqueLocalPart,
  type ActorKind,
  type FieldErrorCode,
  type Grant,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
} from '../../actions/catalog.ts';
import { hashPassword } from '../../auth/password.ts';
import { actorPermissions, actors, credentials, tenants } from '../../db/schema.ts';
import {
  actorLocation,
  findRole,
  findRoleByCode,
  listUnitNodes,
  loadHolder,
  unitReference,
} from '../../permissions/permission-repository.ts';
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
  /** Instead of the password: its hash, sealed in an approval request (Task_08). */
  passwordHash?: string;
  /** Role template chosen at creation (information only). */
  roleTemplate: string | null;
  /** Task_33: the one role of the actor; its rights are resolved on every check. */
  roleId: string;
  /** The rights the role gives at the actor's place (for the event only, never stored). */
  roleGrants: readonly Grant[];
  /** Special rights on top of the role (helpers: the rights their creator handed on). */
  grants: readonly Grant[];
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
    roleTemplate: actor.roleTemplate,
    roleId: actor.roleId,
    createdAt,
  });
  for (const grant of actor.grants) {
    await ctx.scope.tx.insert(actorPermissions).values({
      id: randomUUID(),
      tenantId: ctx.scope.tenantId,
      actorId: actor.id,
      permission: grant.permission,
      scopeType: grant.scope.type,
      scopeId: grant.scope.type === 'tenant' ? null : grant.scope.id,
      grantedBy: null,
      grantedAt: createdAt,
    });
  }
  const canLogIn =
    actor.kind === 'human' && (actor.password !== undefined || actor.passwordHash !== undefined);
  if (canLogIn) {
    const passwordHash = actor.passwordHash ?? (await hashPassword(actor.password!));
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
      // The permissions the actor starts with: the "after" state of its rights.
      roleTemplate: actor.roleTemplate,
      roleId: actor.roleId,
      permissions: [...actor.roleGrants, ...actor.grants].map(
        (grant) => `${grant.permission}:${scopeKey(grant.scope)}`,
      ),
    },
    // Names and addresses are personal data: unhashed details, never the hashed payload.
    details: { displayName: actor.displayName, email: actor.email, roleTitle: actor.roleTitle },
  });
  return actor.id;
}

/**
 * A free address in the mail domain of the company, derived from the name
 * (Task_15: helpers get one like every actor).
 */
export async function newAddress(ctx: ActionContext, displayName: string): Promise<string> {
  const [tenant] = await ctx.scope.tx
    .select({ mailDomain: tenants.mailDomain })
    .from(tenants)
    .where(eq(tenants.id, ctx.scope.tenantId));
  if (!tenant) throw new Error('Tenant of the scope not found');
  const domain = `@${tenant.mailDomain}`;
  const taken = new Set(
    [...(await addressesInUse(ctx.scope))]
      .filter((email) => email.endsWith(domain))
      .map((email) => email.slice(0, -domain.length)),
  );
  return `${uniqueLocalPart(addressLocalPartOf(displayName), taken)}${domain}`;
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
  // Task_08: filling a position is a personnel decision of a human. The password
  // is frozen only as its hash.
  approval: 'possible',
  approvalClass: 'personnel',
  async seal(input) {
    if (input.password === undefined) return { input, sealed: {} as Record<string, string> };
    const { password, ...rest } = input;
    return { input: rest, sealed: { passwordHash: await hashPassword(password) } };
  },
  // The new actor's place and its supervisor (default: the top, company level).
  async locate(scope, input) {
    return [
      await unitReference(scope, input.orgUnitId),
      input.supervisorId ? await actorLocation(scope, input.supervisorId) : { type: 'tenant' },
    ];
  },
  async handler(ctx, input) {
    const kind = input.kind ?? 'human';
    const [tenant] = await ctx.scope.tx
      .select({ mailDomain: tenants.mailDomain, masterActorId: tenants.masterActorId })
      .from(tenants)
      .where(eq(tenants.id, ctx.scope.tenantId));
    if (!tenant?.masterActorId) throw new Error('Tenant of the scope has no master user');

    const errors: Record<string, FieldErrorCode> = {};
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
    // Task_33: the actor gets a role (linked); a template names its start role.
    const role = input.roleId
      ? await findRole(ctx.scope, input.roleId)
      : await findRoleByCode(ctx.scope, input.roleTemplate ?? NO_ROLE_CODE);
    if (!role) errors.roleId = 'not_found';
    else if (role.isCeo) errors.roleId = 'not_selectable';
    const orgUnitId = input.orgUnitId ?? null;
    // Rights of the own unit are not widened to the company: such a role needs a unit.
    const needsUnit =
      role?.entries.some(
        (entry) => entry.scope === 'own_unit' && (kind === 'human' || !entry.humansOnly),
      ) ?? false;
    if (needsUnit && !orgUnitId) errors.orgUnitId ??= 'required';
    if (Object.keys(errors).length > 0) throw new InvalidInputError(errors);
    const roleGrants = withoutBaseChat(resolveRole(role!, { kind, orgUnitId }));
    if (roleGrants.length > 0) {
      // A role is a grant of all its rights: only what the creator holds himself.
      const creator = await loadHolder(ctx.scope, ctx.actor);
      const decision = creator
        ? checkTemplate(creator, roleGrants, await listUnitNodes(ctx.scope))
        : ({ allowed: false, reason: 'unknown_actor' } as const);
      if (!decision.allowed) throw new ActionDeniedError(decision.reason);
    }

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
      ...(kind === 'human'
        ? ctx.sealed.passwordHash !== undefined
          ? { passwordHash: ctx.sealed.passwordHash }
          : { password: input.password }
        : {}),
      roleTemplate: input.roleTemplate ?? null,
      roleId: role!.id,
      roleGrants,
      grants: [],
    });
    return { actorId: id };
  },
});
