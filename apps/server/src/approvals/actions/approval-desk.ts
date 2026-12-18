import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import {
  checkStandingUse,
  DEFAULT_DECISION_HOURS,
  findDecider,
  type EventActor,
  type JsonObject,
  type StandingMiss,
} from '@industryfour/core';
import {
  ActionDeniedError,
  type ApprovalDesk,
  type ApprovalNeed,
  type FiledRequest,
  type GateRun,
} from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';
import {
  approvalRules,
  approvals,
  standingApprovals,
  standingApprovalUses,
} from '../../db/schema.ts';
import { appendEvent, type StoredEvent } from '../../events/event-store.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import {
  approvalChecksum,
  deciderCandidates,
  findApproval,
  stillIntact,
  topOf,
  usedInPeriod,
} from '../approval-repository.ts';

/**
 * The approval desk (Task_08): the only place that files requests, lifts the
 * need for the top and inside standing approvals, and hands out the frozen
 * values of an approved request, exactly once. The action catalog calls it; no
 * route and no other code does.
 */

/** How close a miss came to fitting: the request names the nearest frame. */
const MISS_RANK: StandingMiss[] = [
  'other_grantee',
  'other_purpose',
  'other_counterparty',
  'expired',
  'revoked',
  'other_currency',
  'over_use_limit',
  'over_period_limit',
];

const HOUR_MS = 60 * 60 * 1000;

async function deciderFor(scope: TenantScope, requester: EventActor): Promise<string> {
  if (requester.kind === 'system') throw new ActionDeniedError('no_decider');
  const location = await actorLocation(scope, requester.id);
  const decider = findDecider(await deciderCandidates(scope, location), requester.id);
  if (!decider) throw new ActionDeniedError('no_decider');
  return decider;
}

/** Finds a standing approval that covers the spending and records its use. */
async function useStanding(
  run: GateRun,
): Promise<
  | { basis: { kind: 'standing'; standingApprovalId: string; event: StoredEvent } }
  | { miss: StandingMiss | null }
> {
  const { scope, clock, invocation, action } = run;
  const actor = invocation.actor;
  if (actor.kind === 'system' || !action.spending) return { miss: null };
  const spending = await action.spending(run.input, scope);
  if (spending.coverable === false) return { miss: null };
  const now = clock.now();
  // Locked in a fixed order: two uses at the same time are counted one after the other.
  const frames = await scope.tx
    .select()
    .from(standingApprovals)
    .where(
      and(
        eq(standingApprovals.tenantId, scope.tenantId),
        eq(standingApprovals.granteeId, actor.id),
        eq(standingApprovals.approvalClass, run.need.approvalClass),
      ),
    )
    .orderBy(asc(standingApprovals.id))
    .for('update');
  let nearest: StandingMiss | null = null;
  for (const frame of frames) {
    const used = await usedInPeriod(scope, frame.id, frame.period, now);
    const check = checkStandingUse(
      { ...frame, revokedAt: frame.revokedAt },
      { actorId: actor.id, ...spending },
      now,
      used,
    );
    if (check.fits) {
      const event = await appendEvent(scope, clock, {
        name: 'standing_approval.used',
        actor,
        subject: { type: 'standing_approval', id: frame.id },
        causedBy: invocation.causedBy ?? null,
        payload: {
          action: action.name,
          standingApprovalId: frame.id,
          actionName: action.name,
          amountMinor: spending.amountMinor,
          currency: spending.currency,
          grantedBy: frame.grantedBy,
        },
        details: { purpose: spending.purpose, counterparty: spending.counterparty },
      });
      await scope.tx.insert(standingApprovalUses).values({
        id: randomUUID(),
        tenantId: scope.tenantId,
        standingApprovalId: frame.id,
        actorId: actor.id,
        actionName: action.name,
        amountMinor: spending.amountMinor,
        currency: spending.currency,
        usedAt: now,
        eventId: event.id,
      });
      return { basis: { kind: 'standing', standingApprovalId: frame.id, event } };
    }
    if (nearest === null || MISS_RANK.indexOf(check.reason) > MISS_RANK.indexOf(nearest)) {
      nearest = check.reason;
    }
  }
  return { miss: nearest };
}

export function createApprovalDesk(): ApprovalDesk {
  return {
    async rule(scope, actionName): Promise<ApprovalNeed | null> {
      const [rule] = await scope.tx
        .select()
        .from(approvalRules)
        .where(
          and(eq(approvalRules.tenantId, scope.tenantId), eq(approvalRules.actionName, actionName)),
        );
      if (!rule) return null;
      return {
        approvalClass: rule.approvalClass,
        reason: 'tenant_rule',
        ...(rule.decisionHours ? { decisionHours: rule.decisionHours } : {}),
      };
    },

    async lift(run) {
      const actor = run.invocation.actor;
      // The top decides its own request: recorded on the event, nobody else asked.
      if (actor.kind === 'human' && actor.id === (await topOf(run.scope))) {
        return { basis: { kind: 'top' } };
      }
      // Task_14: what the decision AI asks for on top is decided each time by a human.
      if (run.need.reason === 'decision_ai') return { miss: null };
      return useStanding(run);
    },

    async file(run): Promise<FiledRequest> {
      const { scope, clock, invocation, action, need } = run;
      const requester = invocation.actor;
      if (requester.kind === 'system') throw new ActionDeniedError('no_decider');
      const now = clock.now();
      const input = run.input as JsonObject;
      const deciderId = await deciderFor(scope, requester);
      const hours = need.decisionHours ?? DEFAULT_DECISION_HOURS;
      const deadline = new Date(now.getTime() + hours * HOUR_MS);

      if (invocation.revises) {
        const row = await findApproval(scope, invocation.revises, { lock: true });
        if (
          !row ||
          row.state !== 'revision_requested' ||
          row.requesterId !== requester.id ||
          row.actionName !== action.name
        ) {
          throw new ActionDeniedError('not_revisable');
        }
        // Secrets not given again stay sealed as before (e.g. the password hash).
        const sealed = { ...row.sealed, ...run.sealed };
        const checksum = approvalChecksum(action.name, input, sealed);
        const revision = row.revision + 1;
        await scope.tx
          .update(approvals)
          .set({
            input,
            sealed,
            checksum,
            deciderId,
            state: 'pending',
            decisionHours: hours,
            deadline,
            revision,
            updatedAt: now,
          })
          .where(and(eq(approvals.tenantId, scope.tenantId), eq(approvals.id, row.id)));
        const event = await appendEvent(scope, clock, {
          name: 'approval.resubmitted',
          actor: requester,
          subject: { type: 'approval', id: row.id },
          causedBy: invocation.causedBy ?? null,
          payload: {
            action: action.name,
            approvalId: row.id,
            actionName: action.name,
            deciderId,
            checksum,
            revision,
          },
          details: { input },
        });
        return { approvalId: row.id, events: [event] };
      }

      const id = randomUUID();
      const checksum = approvalChecksum(action.name, input, run.sealed);
      await scope.tx.insert(approvals).values({
        id,
        tenantId: scope.tenantId,
        actionName: action.name,
        approvalClass: need.approvalClass,
        reason: need.reason,
        standingMiss: run.standingMiss,
        input,
        sealed: run.sealed,
        checksum,
        requesterId: requester.id,
        requesterKind: requester.kind,
        deciderId,
        state: 'pending',
        decisionHours: hours,
        deadline,
        createdAt: now,
        updatedAt: now,
      });
      const event = await appendEvent(scope, clock, {
        name: 'approval.requested',
        actor: requester,
        subject: { type: 'approval', id },
        causedBy: invocation.causedBy ?? null,
        payload: {
          action: action.name,
          approvalId: id,
          actionName: action.name,
          approvalClass: need.approvalClass,
          reason: need.reason,
          standingMiss: run.standingMiss,
          deciderId,
          checksum,
          revision: 1,
        },
        // The frozen values in readable form (names, texts): details, not the hashed payload.
        // Task_14: why the decision AI asked for it, in one line, with its model.
        details: {
          input,
          ...(invocation.risk
            ? { decision: { reason: invocation.risk.reason, model: invocation.risk.model } }
            : {}),
        },
      });
      return { approvalId: id, events: [event] };
    },

    async claim(scope, approvalId, actionName, actor) {
      const row = await findApproval(scope, approvalId, { lock: true });
      if (!row || row.actionName !== actionName) return { ok: false, reason: 'other_action' };
      if (row.state !== 'approved') return { ok: false, reason: 'not_approved' };
      if (row.executedAt !== null) return { ok: false, reason: 'already_executed' };
      if (actor.kind === 'system' || actor.id !== row.requesterId) {
        return { ok: false, reason: 'not_requester' };
      }
      if (!stillIntact(row)) return { ok: false, reason: 'checksum_mismatch' };
      await scope.tx
        .update(approvals)
        .set({ executedAt: row.decidedAt ?? new Date(row.updatedAt) })
        .where(and(eq(approvals.tenantId, scope.tenantId), eq(approvals.id, row.id)));
      return { ok: true, input: row.input, sealed: row.sealed };
    },
  };
}
