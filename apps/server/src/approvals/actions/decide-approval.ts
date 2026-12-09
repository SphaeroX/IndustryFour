import { and, eq } from 'drizzle-orm';
import {
  approveInputSchema,
  nextApprovalState,
  rejectApprovalInputSchema,
  requestRevisionInputSchema,
  type ApprovalStep,
  type Scope,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
} from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';
import { approvals } from '../../db/schema.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import { findApproval, stillIntact, type ApprovalRow } from '../approval-repository.ts';

/**
 * The three outcomes of a request (Task_08): approve, reject, ask for a
 * revision. The decider is the logged-in human (the server takes him from the
 * session, never from the input), must be the current decider of the request
 * and is never its requester. The decision refers to the check value the
 * decider saw; if the values changed since, nothing happens.
 */

/** A request is decided in the place of its requester. */
async function locateRequest<T extends { approvalId: string }>(
  scope: TenantScope,
  input: T,
): Promise<Scope[]> {
  const row = await findApproval(scope, input.approvalId);
  return [await actorLocation(scope, row?.requesterId)];
}

async function openForDecision(
  ctx: ActionContext,
  input: { approvalId: string; checksum: string },
  step: ApprovalStep,
): Promise<ApprovalRow> {
  // Locked: two decisions at the same time are taken one after the other.
  const row = await findApproval(ctx.scope, input.approvalId, { lock: true });
  if (!row) throw new ActionDeniedError('not_found');
  if (nextApprovalState(row.state, step) === null) throw new ActionDeniedError('not_pending');
  const actor = ctx.actor;
  if (actor.kind !== 'human' || actor.id !== row.deciderId || actor.id === row.requesterId) {
    throw new ActionDeniedError('not_decider');
  }
  if (input.checksum !== row.checksum) throw new InvalidInputError({ checksum: 'stale' });
  // Changed behind the back of the application: never decided, never run.
  if (!stillIntact(row)) throw new ActionDeniedError('checksum_mismatch');
  return row;
}

async function settle(
  ctx: ActionContext,
  row: ApprovalRow,
  step: ApprovalStep,
  reason: string | undefined,
) {
  const now = ctx.clock.now();
  const state = nextApprovalState(row.state, step)!;
  const decided = state === 'approved' || state === 'rejected';
  await ctx.scope.tx
    .update(approvals)
    .set({
      state,
      deadline: null,
      updatedAt: now,
      ...(decided
        ? {
            decidedBy: ctx.actor.kind === 'human' ? ctx.actor.id : null,
            decidedByKind: 'human',
            decidedAt: now,
          }
        : {}),
    })
    .where(and(eq(approvals.tenantId, ctx.scope.tenantId), eq(approvals.id, row.id)));
  await ctx.record({
    subject: { type: 'approval', id: row.id },
    payload: {
      approvalId: row.id,
      actionName: row.actionName,
      requesterId: row.requesterId,
      checksum: row.checksum,
      revision: row.revision,
    },
    // Free text: unhashed details only.
    details: reason ? { reason } : {},
  });
  // Task_12: only a human decision wakes an agent that waits for it.
  if (row.requesterKind === 'agent') {
    ctx.followUp('agent.wake', {
      agentId: row.requesterId,
      reason: 'approval_decided',
      approvalId: row.id,
    });
  }
}

export const approveApprovalAction = defineAction({
  name: 'approval.approve',
  description:
    'Approves a request: runs exactly the frozen action once, for its requester. Only the ' +
    'current decider (a human, never the requester) with the values he saw.',
  input: approveInputSchema,
  permission: 'approval.decide',
  locate: locateRequest,
  events: ['approval.approved'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const row = await openForDecision(ctx, input, 'approve');
    await settle(ctx, row, 'approve', input.reason);
    // The frozen action, run once in this transaction as the requester.
    ctx.followUp(row.actionName, null, {
      actor:
        row.requesterKind === 'human'
          ? { kind: 'human', id: row.requesterId }
          : { kind: 'agent', id: row.requesterId },
      approvalId: row.id,
    });
    return { approvalId: row.id };
  },
});

export const rejectApprovalAction = defineAction({
  name: 'approval.reject',
  description: 'Rejects a request with a reason; nothing runs.',
  input: rejectApprovalInputSchema,
  permission: 'approval.decide',
  locate: locateRequest,
  events: ['approval.rejected'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const row = await openForDecision(ctx, input, 'reject');
    await settle(ctx, row, 'reject', input.reason);
    return { approvalId: row.id };
  },
});

export const requestRevisionAction = defineAction({
  name: 'approval.request_revision',
  description:
    'Returns a request to its requester with a reason; he changes and resubmits it. ' +
    'The history stays complete.',
  input: requestRevisionInputSchema,
  permission: 'approval.decide',
  locate: locateRequest,
  events: ['approval.revision_requested'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const row = await openForDecision(ctx, input, 'request_revision');
    await settle(ctx, row, 'request_revision', input.reason);
    return { approvalId: row.id };
  },
});
