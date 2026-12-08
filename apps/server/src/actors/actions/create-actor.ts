import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  DISPLAY_NAME_MAX_LENGTH,
  LOGIN_NAME_MAX_LENGTH,
  LOGIN_NAME_PATTERN,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  s,
} from '@industryfour/core';
import { defineAction, type ActionContext } from '../../actions/catalog.ts';
import { hashPassword } from '../../auth/password.ts';
import { actors, credentials, tenants } from '../../db/schema.ts';

export const ROLE_TITLE_MAX_LENGTH = 100;

export interface NewHuman {
  id: string;
  displayName: string;
  email: string;
  roleTitle: string;
  password: string;
}

/**
 * Inserts a human actor with login and records `actor.created`. Shared by the
 * actions `actor.create` and `tenant.create` (master user); only callable from
 * inside an action, because it needs the action context.
 */
export async function createHuman(ctx: ActionContext, human: NewHuman): Promise<string> {
  const passwordHash = await hashPassword(human.password);
  const createdAt = ctx.clock.now();
  await ctx.scope.tx.insert(actors).values({
    id: human.id,
    tenantId: ctx.scope.tenantId,
    kind: 'human',
    displayName: human.displayName,
    email: human.email,
    roleTitle: human.roleTitle,
    createdAt,
  });
  await ctx.scope.tx
    .insert(credentials)
    .values({ actorId: human.id, tenantId: ctx.scope.tenantId, passwordHash, createdAt });
  await ctx.record({
    name: 'actor.created',
    subject: { type: 'actor', id: human.id },
    payload: { kind: 'human', canLogIn: true },
    // Names and addresses are personal data: unhashed details, never the hashed payload.
    details: { displayName: human.displayName, email: human.email, roleTitle: human.roleTitle },
  });
  return human.id;
}

/**
 * Action "Nutzer anlegen": a further human who logs in with an address in the
 * mail domain of the tenant. Task_05 extends it (supervisor, unit, agents).
 */
export const createActorAction = defineAction({
  name: 'actor.create',
  description:
    'Creates a human actor of the company with a login address in the company mail domain.',
  input: s.object({
    displayName: s.string({ maxLength: DISPLAY_NAME_MAX_LENGTH }),
    loginName: s.string({ maxLength: LOGIN_NAME_MAX_LENGTH, pattern: LOGIN_NAME_PATTERN }),
    roleTitle: s.string({ maxLength: ROLE_TITLE_MAX_LENGTH }),
    password: s.string({
      trim: false,
      minLength: PASSWORD_MIN_LENGTH,
      maxLength: PASSWORD_MAX_LENGTH,
      sensitive: true,
    }),
  }),
  permission: 'actor.create',
  events: ['actor.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const [tenant] = await ctx.scope.tx
      .select({ mailDomain: tenants.mailDomain })
      .from(tenants)
      .where(eq(tenants.id, ctx.scope.tenantId));
    if (!tenant) throw new Error('Tenant of the scope does not exist');
    const id = await createHuman(ctx, {
      id: randomUUID(),
      displayName: input.displayName,
      email: `${input.loginName}@${tenant.mailDomain}`,
      roleTitle: input.roleTitle,
      password: input.password,
    });
    return { actorId: id };
  },
});
