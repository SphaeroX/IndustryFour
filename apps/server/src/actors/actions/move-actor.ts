import { and, eq } from 'drizzle-orm';
import {
  checkMove,
  checkTemplate,
  hasGrant,
  moveActorInputSchema,
  resolveRole,
  withoutBaseChat,
  type FieldErrorCode,
} from '@industryfour/core';
import { ActionDeniedError, defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { actors } from '../../db/schema.ts';
import {
  actorLocation,
  listUnitNodes,
  loadHolder,
  roleGrantsOf,
  unitReference,
} from '../../permissions/permission-repository.ts';
import { listActors, listOrgUnits } from '../actor-repository.ts';

/**
 * Action "Akteur verschieben": a new supervisor and/or org unit for an actor;
 * its subordinates move with it. Refused when the move would create a cycle
 * (below oneself or a subordinate) and for the top, which keeps its place.
 */
export const moveActorAction = defineAction({
  name: 'actor.move',
  description:
    'Moves an actor in the org chart: sets its supervisor (unchanged if omitted) and its ' +
    'org unit (none if omitted). Its subordinates move along. The top cannot be moved.',
  input: moveActorInputSchema,
  permission: 'actor.move',
  events: ['actor.moved'],
  effect: 'write',
  external: false,
  approval: 'none',
  // Old place, new place (no unit given: company level) and new supervisor.
  async locate(scope, input) {
    const places = [
      await actorLocation(scope, input.actorId),
      await unitReference(scope, input.orgUnitId),
    ];
    if (input.supervisorId) places.push(await actorLocation(scope, input.supervisorId));
    return places;
  },
  async handler(ctx, input) {
    const members = await listActors(ctx.scope);
    const actor = members.find((member) => member.id === input.actorId);
    const errors: Record<string, FieldErrorCode> = {};
    if (!actor) errors.actorId = 'not_found';
    else if (actor.status !== 'active') errors.actorId = 'inactive';
    else if (input.supervisorId !== undefined) {
      const violation = checkMove(members, input.actorId, input.supervisorId);
      if (violation) errors[violation.field] = violation.code;
    }
    if (input.orgUnitId !== undefined) {
      const units = await listOrgUnits(ctx.scope);
      if (!units.some((unit) => unit.id === input.orgUnitId)) errors.orgUnitId = 'not_found';
    }
    if (!actor || Object.keys(errors).length > 0) throw new InvalidInputError(errors);

    const supervisorId = input.supervisorId ?? actor.supervisorId;
    const orgUnitId = input.orgUnitId ?? null;
    // Task_33: rights of the role follow the place. A new unit gives the role's
    // rights there; only somebody who holds them himself moves an actor there.
    if (orgUnitId !== actor.orgUnitId) {
      const { role, grants: before } = await roleGrantsOf(ctx.scope, actor.id);
      const after = role ? resolveRole(role, { kind: actor.kind, orgUnitId }) : [];
      const gained = withoutBaseChat(after).filter((grant) => !hasGrant(before, grant));
      const mover = gained.length > 0 ? await loadHolder(ctx.scope, ctx.actor) : null;
      if (mover) {
        const decision = checkTemplate(mover, gained, await listUnitNodes(ctx.scope));
        if (!decision.allowed) throw new ActionDeniedError(decision.reason);
      }
    }
    await ctx.scope.tx
      .update(actors)
      .set({ supervisorId, orgUnitId })
      .where(and(eq(actors.tenantId, ctx.scope.tenantId), eq(actors.id, actor.id)));
    await ctx.record({
      subject: { type: 'actor', id: actor.id },
      payload: {
        fromSupervisorId: actor.supervisorId,
        toSupervisorId: supervisorId,
        fromOrgUnitId: actor.orgUnitId,
        toOrgUnitId: orgUnitId,
        reason: 'requested',
      },
    });
    return { actorId: actor.id };
  },
});
