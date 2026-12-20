import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import {
  accessGrants,
  checkDelegation,
  checkRoleEdit,
  hasGrant,
  HUMAN_ONLY_PERMISSIONS,
  modulePermissions,
  scopeKey,
  setActorAccessInputSchema,
  setRoleAccessInputSchema,
  type Grant,
  type PermissionLevel,
  type RoleEntry,
  type Scope,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionDefinition,
} from '../../actions/catalog.ts';
import { actorPermissions, rolePermissions } from '../../db/schema.ts';
import { placeTree } from '../../projects/project-repository.ts';
import {
  actorLocation,
  findActorPlace,
  findRole,
  listGrants,
  listUnitNodes,
  loadHolder,
} from '../permission-repository.ts';
import { grantKey } from './permission-change.ts';
import { entryKey, isFixedRole, membersOf } from './role-actions.ts';

/**
 * Task_34: access to a module as a level. The level is a bundle of single
 * permissions; these actions write exactly those permissions and check each
 * of them by the rules of Task_33 (roles) and Task_06 (delegation).
 */

/** Task_14 (09.12.2026): messages across the company stay with humans in a role. */
const HUMANS_ONLY_IN_ROLES: readonly string[] = ['message.send'];

const sameEntry = (a: RoleEntry, b: RoleEntry) =>
  a.permission === b.permission &&
  a.scope === b.scope &&
  (a.level ?? 'full') === (b.level ?? 'full');

/** Action "Zugriff der Rolle": sets the level of a role on a module. */
export const setRoleAccessAction = defineAction({
  name: 'role.set_access',
  description:
    'Sets the access of a role to a module: none, view, edit or edit with approval, for the ' +
    'whole company or the place of each actor. Writes the single permissions of the level; ' +
    'holds at once for every actor of the role. Only rights the changer holds company-wide.',
  input: setRoleAccessInputSchema,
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
    const changer = await loadHolder(ctx.scope, ctx.actor);
    if (!changer) throw new ActionDeniedError('unknown_actor');
    // Task_35: the base chat belongs to every role; nobody takes it.
    if (input.module === 'chat' && input.level === 'none')
      throw new InvalidInputError({ module: 'base_chat' });
    const own = modulePermissions(input.module) as readonly string[];
    const current = role.entries.filter((entry) => own.includes(entry.permission));
    const wanted: RoleEntry[] =
      input.level === 'none'
        ? []
        : accessGrants(input.module, input.level).map((grant) => ({
            permission: grant.permission,
            scope: input.scope,
            ...(grant.level === 'with_approval' ? { level: grant.level } : {}),
            ...(HUMANS_ONLY_IN_ROLES.includes(grant.permission) ? { humansOnly: true } : {}),
          }));
    const removed = current.filter((entry) => !wanted.some((w) => sameEntry(w, entry)));
    const added = wanted.filter((entry) => !current.some((c) => sameEntry(c, entry)));
    const units = await placeTree(ctx.scope);
    const touched = new Set([...removed, ...added].map((entry) => entry.permission));
    if (isFixedRole(role)) throw new ActionDeniedError('role_fixed');
    for (const permission of touched) {
      const decision = checkRoleEdit({ actor: changer, roleFixed: false, permission, units });
      if (!decision.allowed) throw new ActionDeniedError(decision.reason);
    }
    if (touched.size === 0) throw new InvalidInputError({ level: 'taken' });

    // The level replaces every right of the module in the role (also single ones).
    await ctx.scope.tx
      .delete(rolePermissions)
      .where(
        and(
          eq(rolePermissions.tenantId, ctx.scope.tenantId),
          eq(rolePermissions.roleId, role.id),
          inArray(rolePermissions.permission, [...own]),
        ),
      );
    for (const entry of wanted) {
      await ctx.scope.tx.insert(rolePermissions).values({
        id: randomUUID(),
        tenantId: ctx.scope.tenantId,
        roleId: role.id,
        permission: entry.permission,
        scopeMode: entry.scope,
        level: entry.level ?? 'full',
        humansOnly: entry.humansOnly ?? false,
      });
    }
    const after = (await findRole(ctx.scope, role.id))!;
    await ctx.record({
      subject: { type: 'role', id: role.id },
      dataClass: 'internal',
      payload: {
        change: 'access',
        module: input.module,
        level: input.level,
        before: role.entries.map(entryKey),
        after: after.entries.map(entryKey),
        affected: (await membersOf(ctx, role.id)).length,
      },
    });
    return { roleId: role.id };
  },
});

/**
 * Action "Sonderrecht auf ein Modul": sets the special access of one person to a
 * module. Rights the person has from the role stay; each right given or taken
 * follows the delegation rule and is an event of its own.
 */
export const setActorAccessAction = defineAction({
  name: 'actor.set_access',
  description:
    'Sets the special access of one actor to a module (none, view, edit, edit with approval) ' +
    'for the whole company or an org unit. Only rights the giver holds himself; rights from ' +
    'the role stay.',
  input: setActorAccessInputSchema,
  permission: 'permission.grant',
  events: ['permission.granted', 'permission.revoked'],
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
    if (input.scopeType === 'org_unit') {
      const known = await listUnitNodes(ctx.scope);
      if (!known.some((unit) => unit.id === input.scopeId)) {
        throw new InvalidInputError({ scopeId: 'not_found' });
      }
    }
    const scope: Scope =
      input.scopeType === 'org_unit'
        ? { type: 'org_unit', id: input.scopeId! }
        : { type: 'tenant' };
    const giver = await loadHolder(ctx.scope, ctx.actor);
    if (!giver) throw new ActionDeniedError('unknown_actor');
    const units = await placeTree(ctx.scope);
    const own = modulePermissions(input.module) as readonly string[];
    const before = await listGrants(ctx.scope, target.id);
    const fromRole = before.filter((grant) => grant.origin === 'role');
    const specials = before.filter(
      (grant) => grant.origin === 'special' && own.includes(grant.permission),
    );
    const wanted: Grant[] =
      input.level === 'none'
        ? []
        : accessGrants(input.module, input.level)
            .map((grant) => ({
              permission: grant.permission,
              scope,
              ...(grant.level === 'with_approval' ? { level: grant.level } : {}),
            }))
            // What the role already gives stays with the role.
            .filter((grant) => !hasGrant(fromRole, grant));
    const same = (a: Grant, b: Grant) =>
      a.permission === b.permission &&
      scopeKey(a.scope) === scopeKey(b.scope) &&
      (a.level ?? 'full') === (b.level ?? 'full');
    const taken = specials.filter((grant) => !wanted.some((w) => same(w, grant)));
    const given = wanted.filter((grant) => !specials.some((s) => same(s, grant)));
    if (taken.length === 0 && given.length === 0) throw new InvalidInputError({ level: 'taken' });

    for (const grant of taken) {
      const decision = checkDelegation({ mode: 'revoke', actor: giver, target, grant, units });
      if (!decision.allowed) throw new ActionDeniedError(decision.reason);
    }
    for (const grant of given) {
      const decision = checkDelegation({ mode: 'grant', actor: giver, target, grant, units });
      if (!decision.allowed) throw new ActionDeniedError(decision.reason);
      const humanOnly = (HUMAN_ONLY_PERMISSIONS as readonly string[]).includes(grant.permission);
      if (humanOnly && target.kind !== 'human') {
        throw new InvalidInputError({ module: 'not_selectable' });
      }
    }

    let current = before;
    for (const grant of taken) {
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
      current = await recordChange(grant, current);
    }
    for (const grant of given) {
      await ctx.scope.tx.insert(actorPermissions).values({
        id: randomUUID(),
        tenantId: ctx.scope.tenantId,
        actorId: target.id,
        permission: grant.permission,
        scopeType: grant.scope.type,
        scopeId: grant.scope.type === 'tenant' ? null : grant.scope.id,
        grantedBy: giver.id,
        grantedAt: ctx.clock.now(),
        level: (grant.level ?? 'full') as PermissionLevel,
        reason: input.reason ?? null,
      });
      current = await recordChange(grant, current);
    }
    return { actorId: target.id };

    async function recordChange(grant: Grant, previous: readonly Grant[]) {
      const after = await listGrants(ctx.scope, target!.id);
      const isGiven = after.length > previous.length;
      await ctx.record({
        name: isGiven ? 'permission.granted' : 'permission.revoked',
        subject: { type: 'actor', id: target!.id },
        dataClass: 'internal',
        payload: {
          permission: grant.permission,
          scope: scopeKey(grant.scope),
          module: input.module,
          before: previous.map(grantKey),
          after: after.map(grantKey),
        },
        ...(isGiven && input.reason ? { details: { reason: input.reason } } : {}),
      });
      return after;
    }
  },
});

export const MODULE_ACCESS_ACTIONS: readonly ActionDefinition[] = [
  setRoleAccessAction as ActionDefinition,
  setActorAccessAction as ActionDefinition,
];
