import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  assignRoleInputSchema,
  checkRoleAssignment,
  BASE_CHAT_PERMISSION,
  checkRoleEdit,
  createRoleInputSchema,
  FIXED_ROLE_CODES,
  resolveRole,
  roleEntriesOfTemplate,
  ROLE_TEMPLATE_CODES,
  CEO_ROLE_CODE,
  NO_ROLE_CODE,
  updateRoleInputSchema,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
  type ActionDefinition,
} from '../../actions/catalog.ts';
import { actors, rolePermissions, roles } from '../../db/schema.ts';
import { placeTree } from '../../projects/project-repository.ts';
import {
  actorLocation,
  findActorPlace,
  findRole,
  listRoles,
  loadHolder,
  roleGrantsOf,
  type RoleRecord,
} from '../permission-repository.ts';
import { grantKey } from './permission-change.ts';

/** Whether a role is one of the two fixed roles (CEO, "Ohne Rolle"). */
export function isFixedRole(role: Pick<RoleRecord, 'code' | 'isCeo'>): boolean {
  return role.isCeo || (FIXED_ROLE_CODES as readonly (string | null)[]).includes(role.code);
}

/**
 * The start roles of a new company (Task_33): one per role template, the CEO
 * role and "Ohne Rolle". Part of the founding (`tenant.created`), so without an
 * event of their own. Returns the id of the CEO role.
 */
export async function createStartRoles(ctx: ActionContext): Promise<string> {
  const createdAt = ctx.clock.now();
  let ceoId = '';
  const codes = [CEO_ROLE_CODE, NO_ROLE_CODE, ...ROLE_TEMPLATE_CODES.filter((c) => c !== 'ceo')];
  for (const code of codes) {
    const id = randomUUID();
    if (code === CEO_ROLE_CODE) ceoId = id;
    await ctx.scope.tx.insert(roles).values({
      id,
      tenantId: ctx.scope.tenantId,
      code,
      name: null,
      isCeo: code === CEO_ROLE_CODE,
      createdAt,
    });
    if (code === CEO_ROLE_CODE || code === NO_ROLE_CODE) continue;
    for (const entry of roleEntriesOfTemplate(code)) {
      await ctx.scope.tx.insert(rolePermissions).values({
        id: randomUUID(),
        tenantId: ctx.scope.tenantId,
        roleId: id,
        permission: entry.permission,
        scopeMode: entry.scope,
        humansOnly: entry.humansOnly ?? false,
      });
    }
  }
  return ceoId;
}

export async function membersOf(ctx: ActionContext, roleId: string): Promise<string[]> {
  const rows = await ctx.scope.tx
    .select({ id: actors.id })
    .from(actors)
    .where(and(eq(actors.tenantId, ctx.scope.tenantId), eq(actors.roleId, roleId)));
  return rows.map((row) => row.id);
}

/** `machine.read:own_unit` (with `:with_approval` when restricted): entries in events. */
export const entryKey = (entry: { permission: string; scope: string; level?: string }) =>
  `${entry.permission}:${entry.scope}${entry.level === 'with_approval' ? ':with_approval' : ''}`;

/** Action "Rolle anlegen": a new, empty role of the company. */
export const createRoleAction = defineAction({
  name: 'role.create',
  description:
    'Creates a new role of the company without rights. Rights are added with role.update; ' +
    'actors get it with actor.assign_role.',
  input: createRoleInputSchema,
  permission: 'role.manage',
  events: ['role.created'],
  effect: 'write',
  external: false,
  // Changing rights is reserved: agents ask a human first (like permission.grant).
  approval: 'for_agents',
  approvalClass: 'permissions',
  async locate() {
    return [{ type: 'tenant' }];
  },
  async handler(ctx, input) {
    const existing = await listRoles(ctx.scope);
    const name = input.name.trim();
    if (existing.some((role) => role.name?.toLowerCase() === name.toLowerCase())) {
      throw new InvalidInputError({ name: 'taken' });
    }
    const id = randomUUID();
    await ctx.scope.tx.insert(roles).values({
      id,
      tenantId: ctx.scope.tenantId,
      code: null,
      name,
      isCeo: false,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'role', id },
      dataClass: 'internal',
      payload: { entries: [] },
      details: { name },
    });
    return { roleId: id };
  },
});

/**
 * Action "Rechte einer Rolle ändern": one entry more or less. Holds at once for
 * every actor of the role; the event names how many it affects.
 */
export const updateRoleAction = defineAction({
  name: 'role.update',
  description:
    'Adds or removes one right of a role (permission with tenant, own_unit or own_place). ' +
    'It holds at once for every actor of the role. Only rights the changer holds fully ' +
    'for the whole company; the CEO role and "Ohne Rolle" are fixed.',
  input: updateRoleInputSchema,
  permission: 'role.manage',
  events: ['role.updated'],
  effect: 'write',
  external: false,
  approval: 'for_agents',
  approvalClass: 'permissions',
  async locate() {
    return [{ type: 'tenant' }];
  },
  async handler(ctx, input) {
    const role = await findRole(ctx.scope, input.roleId);
    if (!role) throw new InvalidInputError({ roleId: 'not_found' });
    // Task_35: the base chat belongs to every role; nobody takes it.
    if (input.change === 'remove' && input.permission === BASE_CHAT_PERMISSION)
      throw new InvalidInputError({ permission: 'base_chat' });
    const changer = await loadHolder(ctx.scope, ctx.actor);
    if (!changer) throw new ActionDeniedError('unknown_actor');
    const decision = checkRoleEdit({
      actor: changer,
      roleFixed: isFixedRole(role),
      permission: input.permission,
      units: await placeTree(ctx.scope),
    });
    if (!decision.allowed) throw new ActionDeniedError(decision.reason);
    const exists = role.entries.some(
      (entry) => entry.permission === input.permission && entry.scope === input.scope,
    );
    if (input.change === 'add') {
      if (exists) throw new InvalidInputError({ permission: 'taken' });
      await ctx.scope.tx.insert(rolePermissions).values({
        id: randomUUID(),
        tenantId: ctx.scope.tenantId,
        roleId: role.id,
        permission: input.permission,
        scopeMode: input.scope,
      });
    } else {
      if (!exists) throw new InvalidInputError({ permission: 'not_found' });
      await ctx.scope.tx
        .delete(rolePermissions)
        .where(
          and(
            eq(rolePermissions.tenantId, ctx.scope.tenantId),
            eq(rolePermissions.roleId, role.id),
            eq(rolePermissions.permission, input.permission),
            eq(rolePermissions.scopeMode, input.scope),
          ),
        );
    }
    const after = (await findRole(ctx.scope, role.id))!;
    await ctx.record({
      subject: { type: 'role', id: role.id },
      dataClass: 'internal',
      payload: {
        change: input.change,
        entry: entryKey(input),
        before: role.entries.map(entryKey),
        after: after.entries.map(entryKey),
        affected: (await membersOf(ctx, role.id)).length,
      },
    });
    return { roleId: role.id };
  },
});

/**
 * Action "Rolle zuordnen": the one role of an actor. Like giving and taking at
 * once: only roles whose rights the assigner holds himself, never oneself, never
 * the top, never the CEO role.
 */
export const assignRoleAction = defineAction({
  name: 'actor.assign_role',
  description:
    'Gives an actor another role. Its rights from the old role go, those of the new one ' +
    'hold at once; special rights stay. Only roles whose rights the assigner holds himself.',
  input: assignRoleInputSchema,
  permission: 'permission.grant',
  events: ['actor.role_assigned'],
  effect: 'write',
  external: false,
  approval: 'for_agents',
  approvalClass: 'permissions',
  async locate(scope, input) {
    return [await actorLocation(scope, input.actorId)];
  },
  async handler(ctx, input) {
    const target = await findActorPlace(ctx.scope, input.actorId);
    if (!target) throw new InvalidInputError({ actorId: 'not_found' });
    if (!target.active) throw new InvalidInputError({ actorId: 'inactive' });
    const role = await findRole(ctx.scope, input.roleId);
    if (!role) throw new InvalidInputError({ roleId: 'not_found' });
    if (role.isCeo) throw new ActionDeniedError('role_fixed');
    const { role: old, grants: before } = await roleGrantsOf(ctx.scope, target.id);
    if (old?.id === role.id) throw new InvalidInputError({ roleId: 'taken' });
    const [row] = await ctx.scope.tx
      .select({ orgUnitId: actors.orgUnitId })
      .from(actors)
      .where(and(eq(actors.tenantId, ctx.scope.tenantId), eq(actors.id, target.id)));
    const after = resolveRole(role, { kind: target.kind, orgUnitId: row?.orgUnitId ?? null });
    const assigner = await loadHolder(ctx.scope, ctx.actor);
    if (!assigner) throw new ActionDeniedError('unknown_actor');
    const decision = checkRoleAssignment({
      actor: assigner,
      target,
      before,
      after,
      units: await placeTree(ctx.scope),
    });
    if (!decision.allowed) throw new ActionDeniedError(decision.reason);
    await ctx.scope.tx
      .update(actors)
      .set({ roleId: role.id })
      .where(and(eq(actors.tenantId, ctx.scope.tenantId), eq(actors.id, target.id)));
    await ctx.record({
      subject: { type: 'actor', id: target.id },
      dataClass: 'internal',
      payload: {
        fromRoleId: old?.id ?? null,
        toRoleId: role.id,
        before: before.map(grantKey),
        after: after.map(grantKey),
      },
    });
    return { actorId: target.id };
  },
});

export const ROLE_ACTIONS: readonly ActionDefinition[] = [
  createRoleAction as ActionDefinition,
  updateRoleAction as ActionDefinition,
  assignRoleAction as ActionDefinition,
];
