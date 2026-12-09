import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import {
  checkPermissionLevel,
  type ActorRefView,
  type ApprovalDetailView,
  type ApprovalHistoryEntryView,
  type ApprovalListItemView,
  type ApprovalListView,
  type ApprovalSummaryView,
  type StandingApprovalListView,
  type StandingApprovalView,
  type StandingMiss,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import {
  approvals,
  events,
  orgUnits,
  standingApprovals,
  standingApprovalUses,
} from '../db/schema.ts';
import { actorLocation, listUnitNodes, loadHolder } from '../permissions/permission-repository.ts';
import { listHelpers } from '../agents/helper-repository.ts';
import { actorRefs } from '../tasks/task-repository.ts';
import { findApproval, usedInPeriod, type ApprovalRow } from './approval-repository.ts';

/** Views of approvals (Task_08). Reads only; every change runs through the approval actions. */

type Refs = ReadonlyMap<string, ActorRefView>;
/** Task_15: helper id → creator id; a helper's request names both. */
type Creators = ReadonlyMap<string, string>;

async function creatorsOf(scope: TenantScope): Promise<Creators> {
  return new Map((await listHelpers(scope)).map((row) => [row.helperId, row.creatorId]));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ref(refs: Refs, id: string): ActorRefView {
  return refs.get(id) ?? { id, kind: 'human', displayName: id };
}

function amountOf(row: ApprovalRow): ApprovalListItemView['amount'] {
  const { amountMinor, currency } = row.input;
  return typeof amountMinor === 'number' && typeof currency === 'string'
    ? { amountMinor, currency }
    : null;
}

function listItem(row: ApprovalRow, refs: Refs, creators: Creators): ApprovalListItemView {
  const creatorId = creators.get(row.requesterId);
  return {
    id: row.id,
    actionName: row.actionName,
    approvalClass: row.approvalClass,
    state: row.state,
    requester: ref(refs, row.requesterId),
    requesterCreator: creatorId ? ref(refs, creatorId) : null,
    decider: ref(refs, row.deciderId),
    deadline: row.deadline?.toISOString() ?? null,
    revision: row.revision,
    input: row.input,
    amount: amountOf(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function approvalListView(
  scope: TenantScope,
  actorId: string,
): Promise<ApprovalListView> {
  const rows = await scope.tx
    .select()
    .from(approvals)
    .where(
      and(
        eq(approvals.tenantId, scope.tenantId),
        or(eq(approvals.deciderId, actorId), eq(approvals.requesterId, actorId)),
      ),
    )
    .orderBy(desc(approvals.updatedAt), desc(approvals.createdSeq));
  const refs = await actorRefs(scope);
  const creators = await creatorsOf(scope);
  return {
    // Requests that went up keep showing the decision to the one who decided.
    toDecide: rows
      .filter((row) => row.deciderId === actorId && row.requesterId !== actorId)
      .map((row) => listItem(row, refs, creators)),
    mine: rows
      .filter((row) => row.requesterId === actorId)
      .map((row) => listItem(row, refs, creators)),
  };
}

export async function approvalSummaryView(
  scope: TenantScope,
  actorId: string,
): Promise<ApprovalSummaryView> {
  const rows = await scope.tx
    .select({ id: approvals.id })
    .from(approvals)
    .where(
      and(
        eq(approvals.tenantId, scope.tenantId),
        eq(approvals.deciderId, actorId),
        eq(approvals.state, 'pending'),
      ),
    );
  return { open: rows.length };
}

async function history(
  scope: TenantScope,
  approvalId: string,
  refs: Refs,
): Promise<ApprovalHistoryEntryView[]> {
  const rows = await scope.tx
    .select()
    .from(events)
    .where(
      and(
        eq(events.tenantId, scope.tenantId),
        eq(events.subjectType, 'approval'),
        eq(events.subjectId, approvalId),
      ),
    )
    .orderBy(asc(events.seq));
  return rows.map((row) => {
    const deciderId = typeof row.payload.deciderId === 'string' ? row.payload.deciderId : null;
    return {
      id: row.id,
      name: row.name,
      occurredAt: row.occurredAt.toISOString(),
      actor: {
        kind: row.actorKind,
        id: row.actorId,
        displayName: row.actorId ? (refs.get(row.actorId)?.displayName ?? null) : null,
      },
      decider: deciderId ? ref(refs, deciderId) : null,
      reason: typeof row.details.reason === 'string' ? row.details.reason : null,
    };
  });
}

/** Whether the actor may decide requests of this requester's place (full level). */
async function decidesFor(scope: TenantScope, actorId: string, requesterId: string) {
  const holder = await loadHolder(scope, { kind: 'human', id: actorId });
  if (!holder) return false;
  const decision = checkPermissionLevel(
    holder,
    'approval.decide',
    [await actorLocation(scope, requesterId)],
    await listUnitNodes(scope),
  );
  return decision.allowed && !decision.withApproval;
}

/**
 * One request for the decision card; null when the actor may not see it.
 * Visible to its requester, everybody who was its decider, and whoever may
 * decide requests of the requester's place (they see it, but decide only when
 * it is theirs).
 */
export async function approvalDetailView(
  scope: TenantScope,
  actorId: string,
  approvalId: string,
  /** Sensitive input fields of an action (from the catalog); sealed, never shown. */
  secretFieldsOf: (actionName: string) => string[] = () => [],
): Promise<ApprovalDetailView | null> {
  const row = await findApproval(scope, approvalId);
  if (!row) return null;
  const refs = await actorRefs(scope);
  const steps = await history(scope, row.id, refs);
  const involved =
    row.requesterId === actorId ||
    row.deciderId === actorId ||
    row.decidedBy === actorId ||
    steps.some((step) => step.decider?.id === actorId);
  if (!involved && !(await decidesFor(scope, actorId, row.requesterId))) return null;

  const names: Record<string, string> = {};
  const ids = Object.values(row.input).filter(
    (value): value is string => typeof value === 'string' && UUID.test(value),
  );
  for (const id of ids) {
    const actor = refs.get(id);
    if (actor) names[id] = actor.displayName;
  }
  if (ids.length > 0) {
    const units = await scope.tx
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(and(eq(orgUnits.tenantId, scope.tenantId), inArray(orgUnits.id, ids)));
    for (const unit of units) names[unit.id] = unit.name;
  }
  return {
    ...listItem(row, refs, await creatorsOf(scope)),
    reason: row.reason,
    standingMiss: (row.standingMiss as StandingMiss | null) ?? null,
    names,
    checksum: row.checksum,
    secretFields: secretFieldsOf(row.actionName),
    executedAt: row.executedAt?.toISOString() ?? null,
    actions: {
      decide: row.state === 'pending' && row.deciderId === actorId && row.requesterId !== actorId,
      resubmit: row.state === 'revision_requested' && row.requesterId === actorId,
    },
    history: steps,
  };
}

type StandingRow = typeof standingApprovals.$inferSelect;

async function standingView(
  scope: TenantScope,
  row: StandingRow,
  refs: Refs,
  now: Date,
): Promise<StandingApprovalView> {
  return {
    id: row.id,
    approvalClass: row.approvalClass,
    purpose: row.purpose,
    counterparty: row.counterparty,
    grantee: ref(refs, row.granteeId),
    grantedBy: ref(refs, row.grantedBy),
    currency: row.currency,
    maxPerUseMinor: row.maxPerUseMinor,
    maxPerPeriodMinor: row.maxPerPeriodMinor,
    period: row.period,
    validUntil: row.validUntil.toISOString().slice(0, 10),
    usedInPeriodMinor: await usedInPeriod(scope, row.id, row.period, now),
    state: row.revokedAt ? 'revoked' : now > row.validUntil ? 'expired' : 'active',
    grantedAt: row.grantedAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
  };
}

export async function standingApprovalListView(
  scope: TenantScope,
  actorId: string,
  now: Date,
): Promise<StandingApprovalListView> {
  const refs = await actorRefs(scope);
  const rows = await scope.tx
    .select()
    .from(standingApprovals)
    .where(
      and(
        eq(standingApprovals.tenantId, scope.tenantId),
        or(eq(standingApprovals.grantedBy, actorId), eq(standingApprovals.granteeId, actorId)),
      ),
    )
    .orderBy(desc(standingApprovals.createdSeq));
  const granted = rows.filter((row) => row.grantedBy === actorId);
  const uses = await scope.tx
    .select({ use: standingApprovalUses, frame: standingApprovals })
    .from(standingApprovalUses)
    .innerJoin(
      standingApprovals,
      and(
        eq(standingApprovals.tenantId, standingApprovalUses.tenantId),
        eq(standingApprovals.id, standingApprovalUses.standingApprovalId),
      ),
    )
    .where(
      and(
        eq(standingApprovalUses.tenantId, scope.tenantId),
        eq(standingApprovals.grantedBy, actorId),
      ),
    )
    .orderBy(desc(standingApprovalUses.usedAt))
    .limit(50);

  const holder = await loadHolder(scope, { kind: 'human', id: actorId });
  const units = await listUnitNodes(scope);
  const holds = async (permission: string, ofActor: string) => {
    if (!holder) return false;
    const decision = checkPermissionLevel(
      holder,
      permission,
      [await actorLocation(scope, ofActor)],
      units,
    );
    return decision.allowed && !decision.withApproval;
  };
  const grantees: ActorRefView[] = [];
  if (holder && holder.grants.some((grant) => grant.permission === 'standing_approval.create')) {
    for (const candidate of refs.values()) {
      if (candidate.id === actorId) continue;
      if (
        (await holds('approval.decide', candidate.id)) &&
        (await holds('standing_approval.create', candidate.id))
      ) {
        grantees.push(candidate);
      }
    }
  }
  const mayPurchase = holder
    ? checkPermissionLevel(
        holder,
        'test_purchase.place',
        [await actorLocation(scope, actorId)],
        units,
      ).allowed
    : false;
  return {
    granted: await Promise.all(granted.map((row) => standingView(scope, row, refs, now))),
    received: await Promise.all(
      rows
        .filter((row) => row.granteeId === actorId)
        .map((row) => standingView(scope, row, refs, now)),
    ),
    notices: uses.map(({ use, frame }) => ({
      id: use.id,
      standingApprovalId: frame.id,
      purpose: frame.purpose,
      counterparty: frame.counterparty,
      actor: ref(refs, use.actorId),
      actionName: use.actionName,
      amountMinor: use.amountMinor,
      currency: use.currency,
      usedAt: use.usedAt.toISOString(),
    })),
    grantees: grantees.sort((a, b) => a.displayName.localeCompare(b.displayName, 'de')),
    mayPurchase,
  };
}
