import { and, eq } from 'drizzle-orm';
import { approvalRefInputSchema, escalateFrom } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { actors, approvals } from '../../db/schema.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import { deciderCandidates, findApproval } from '../approval-repository.ts';

const HOUR_MS = 60 * 60 * 1000;

/**
 * System action "Freigabe eskalieren" (Task_08): a pending request whose
 * deadline passed, or whose decider was deactivated, goes to the next human
 * above the decider who may decide. At the top it stays (without a deadline).
 * Run by the deadline run; refuses a request that is no longer due, so running
 * it twice changes nothing.
 */
export const escalateApprovalAction = defineAction({
  name: 'approval.escalate',
  description:
    'Passes a request whose time to decide ran out (or whose decider left) one level up the line.',
  input: approvalRefInputSchema,
  permission: 'approval.dispatch',
  events: ['approval.escalated'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const row = await findApproval(ctx.scope, input.approvalId, { lock: true });
    if (!row || row.state !== 'pending') throw new InvalidInputError({ approvalId: 'not_allowed' });
    const now = ctx.clock.now();
    const [decider] = await ctx.scope.tx
      .select({ status: actors.status })
      .from(actors)
      .where(and(eq(actors.tenantId, ctx.scope.tenantId), eq(actors.id, row.deciderId)));
    const inactive = decider?.status !== 'active';
    const overdue = row.deadline !== null && row.deadline <= now;
    if (!inactive && !overdue) throw new InvalidInputError({ approvalId: 'not_allowed' });
    const location = await actorLocation(ctx.scope, row.requesterId);
    const next = escalateFrom(
      await deciderCandidates(ctx.scope, location),
      row.requesterId,
      row.deciderId,
    );
    // At the top it stays: nobody is above, and the top is always there.
    const deciderId = next ?? row.deciderId;
    const deadline = next ? new Date(now.getTime() + row.decisionHours * HOUR_MS) : null;
    await ctx.scope.tx
      .update(approvals)
      .set({ deciderId, deadline, updatedAt: now })
      .where(and(eq(approvals.tenantId, ctx.scope.tenantId), eq(approvals.id, row.id)));
    await ctx.record({
      subject: { type: 'approval', id: row.id },
      payload: {
        approvalId: row.id,
        actionName: row.actionName,
        fromId: row.deciderId,
        deciderId,
        cause: inactive ? 'inactive' : 'deadline',
        reachedTop: next === null,
      },
    });
    return { approvalId: row.id, deciderId };
  },
});
