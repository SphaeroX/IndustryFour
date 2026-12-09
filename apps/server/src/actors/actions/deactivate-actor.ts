import { and, eq, inArray } from 'drizzle-orm';
import { checkDeactivate, deactivateActorInputSchema } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { actors } from '../../db/schema.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import { listActors } from '../actor-repository.ts';

/**
 * Action "Akteur deaktivieren": the actor stays (events, tasks and bookings
 * refer to it), but can no longer log in or act. Its direct subordinates move
 * to its supervisor, each with an `actor.moved` event. The top, the human at
 * the head of the company, cannot be deactivated.
 */
export const deactivateActorAction = defineAction({
  name: 'actor.deactivate',
  description:
    'Deactivates an actor instead of deleting it. Its subordinates move to its supervisor. ' +
    'The top of the org chart cannot be deactivated.',
  input: deactivateActorInputSchema,
  permission: 'actor.deactivate',
  events: ['actor.deactivated', 'actor.moved'],
  effect: 'write',
  external: false,
  // Task_08: dismissing is a personnel decision; agents ask a human first.
  approval: 'for_agents',
  approvalClass: 'personnel',
  async locate(scope, input) {
    return [await actorLocation(scope, input.actorId)];
  },
  async handler(ctx, input) {
    const members = await listActors(ctx.scope);
    const check = checkDeactivate(members, input.actorId);
    if (!check.ok) throw new InvalidInputError({ actorId: check.code });

    const inTenant = (id: string) =>
      and(eq(actors.tenantId, ctx.scope.tenantId), eq(actors.id, id));
    await ctx.scope.tx
      .update(actors)
      .set({ status: 'deactivated', deactivatedAt: ctx.clock.now() })
      .where(inTenant(input.actorId));
    await ctx.record({
      subject: { type: 'actor', id: input.actorId },
      payload: { successorId: check.successorId, subordinateIds: check.subordinateIds },
    });

    if (check.subordinateIds.length > 0) {
      await ctx.scope.tx
        .update(actors)
        .set({ supervisorId: check.successorId })
        .where(
          and(eq(actors.tenantId, ctx.scope.tenantId), inArray(actors.id, check.subordinateIds)),
        );
    }
    for (const id of check.subordinateIds) {
      const subordinate = members.find((member) => member.id === id)!;
      await ctx.record({
        name: 'actor.moved',
        subject: { type: 'actor', id },
        payload: {
          fromSupervisorId: input.actorId,
          toSupervisorId: check.successorId,
          fromOrgUnitId: subordinate.orgUnitId,
          toOrgUnitId: subordinate.orgUnitId,
          reason: 'supervisor_deactivated',
        },
      });
    }
    return { actorId: input.actorId };
  },
});
