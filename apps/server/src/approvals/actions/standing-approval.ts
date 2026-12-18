import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  checkPermissionLevel,
  endOfValidDay,
  standingApprovalInputSchema,
  standingApprovalRefInputSchema,
} from '@industryfour/core';
import { ActionDeniedError, defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { standingApprovals } from '../../db/schema.ts';
import {
  actorLocation,
  findActorPlace,
  listUnitNodes,
  loadHolder,
} from '../../permissions/permission-repository.ts';

/**
 * Standing approvals (Task_08): a human who decides approvals for the place of
 * the grantee approves a frame once; uses inside it need no single approval.
 * Revoking works at once, also for uses that wait for the frame (they lock the
 * same row).
 */
export const createStandingApprovalAction = defineAction({
  name: 'standing_approval.create',
  description:
    'Approves a frame once: purpose, counterparty, limit per use and per period, grantee, ' +
    'last valid day. Only a human who decides approvals for the grantee; never for himself.',
  input: standingApprovalInputSchema,
  permission: 'standing_approval.create',
  async locate(scope, input) {
    return [await actorLocation(scope, input.granteeId)];
  },
  events: ['standing_approval.granted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind !== 'human') throw new ActionDeniedError('humans_only');
    const grantee = await findActorPlace(ctx.scope, input.granteeId);
    if (!grantee) throw new InvalidInputError({ granteeId: 'not_found' });
    if (!grantee.active) throw new InvalidInputError({ granteeId: 'inactive' });
    if (grantee.id === ctx.actor.id) throw new InvalidInputError({ granteeId: 'not_selectable' });
    // A frame replaces single decisions: only who would decide them may approve it.
    const granter = await loadHolder(ctx.scope, ctx.actor);
    const decide = granter
      ? checkPermissionLevel(
          granter,
          'approval.decide',
          [grantee.location],
          await listUnitNodes(ctx.scope),
        )
      : null;
    if (!decide?.allowed || decide.withApproval) throw new ActionDeniedError('may_not_decide');
    const id = randomUUID();
    const now = ctx.clock.now();
    const approvalClass = input.approvalClass ?? 'money';
    await ctx.scope.tx.insert(standingApprovals).values({
      id,
      tenantId: ctx.scope.tenantId,
      approvalClass,
      purpose: input.purpose,
      counterparty: input.counterparty,
      granteeId: grantee.id,
      currency: input.currency,
      maxPerUseMinor: input.maxPerUseMinor,
      maxPerPeriodMinor: input.maxPerPeriodMinor,
      period: input.period,
      validUntil: endOfValidDay(input.validUntil),
      grantedBy: ctx.actor.id,
      grantedAt: now,
    });
    await ctx.record({
      subject: { type: 'standing_approval', id },
      payload: {
        standingApprovalId: id,
        approvalClass,
        granteeId: grantee.id,
        currency: input.currency,
        maxPerUseMinor: input.maxPerUseMinor,
        maxPerPeriodMinor: input.maxPerPeriodMinor,
        period: input.period,
        validUntil: input.validUntil,
      },
      details: { purpose: input.purpose, counterparty: input.counterparty },
    });
    return { standingApprovalId: id };
  },
});

export const revokeStandingApprovalAction = defineAction({
  name: 'standing_approval.revoke',
  description: 'Revokes a standing approval at once; later uses need a single approval.',
  input: standingApprovalRefInputSchema,
  permission: 'standing_approval.revoke',
  async locate(scope, input) {
    const [row] = await scope.tx
      .select({ granteeId: standingApprovals.granteeId })
      .from(standingApprovals)
      .where(
        and(
          eq(standingApprovals.tenantId, scope.tenantId),
          eq(standingApprovals.id, input.standingApprovalId),
        ),
      );
    return [await actorLocation(scope, row?.granteeId)];
  },
  events: ['standing_approval.revoked'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('humans_only');
    const [row] = await ctx.scope.tx
      .select()
      .from(standingApprovals)
      .where(
        and(
          eq(standingApprovals.tenantId, ctx.scope.tenantId),
          eq(standingApprovals.id, input.standingApprovalId),
        ),
      )
      .for('update');
    if (!row) throw new ActionDeniedError('not_found');
    if (row.revokedAt !== null) throw new InvalidInputError({ standingApprovalId: 'not_allowed' });
    const now = ctx.clock.now();
    await ctx.scope.tx
      .update(standingApprovals)
      .set({ revokedAt: now, revokedBy: ctx.actor.id })
      .where(
        and(eq(standingApprovals.tenantId, ctx.scope.tenantId), eq(standingApprovals.id, row.id)),
      );
    await ctx.record({
      subject: { type: 'standing_approval', id: row.id },
      payload: { standingApprovalId: row.id, granteeId: row.granteeId },
    });
    return { standingApprovalId: row.id };
  },
});
