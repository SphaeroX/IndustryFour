import type { EventActorKind, JsonObject } from '../events/event-rules.ts';
import type { ActorRefView } from '../tasks/task-views.ts';
import type { ApprovalReason, ApprovalState } from './approval-states.ts';
import type { StandingMiss, StandingPeriod } from './standing-approvals.ts';

/** Shapes of the approval interface between server and web UI (Task_08). */

/** One request in a list of the inbox. */
export interface ApprovalListItemView {
  id: string;
  actionName: string;
  approvalClass: string;
  state: ApprovalState;
  requester: ActorRefView;
  /** Task_15: the requester is a helper; this agent created it (and spends for it). */
  requesterCreator?: ActorRefView | null;
  decider: ActorRefView;
  /** ISO 8601: until when the decider has to decide before it goes one level up. */
  deadline: string | null;
  revision: number;
  /** Exactly the values that run when approved (secrets sealed, never shown). */
  input: JsonObject;
  /** Amount of a money request (cent), for the list. */
  amount: { amountMinor: number; currency: string } | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /api/approvals: requests I decide, and my own requests. */
export interface ApprovalListView {
  toDecide: ApprovalListItemView[];
  mine: ApprovalListItemView[];
}

/** GET /api/approvals/summary: counter of the navigation and the home page. */
export interface ApprovalSummaryView {
  /** Pending requests the logged-in actor decides. */
  open: number;
}

export interface ApprovalHistoryEntryView {
  id: string;
  /** `approval.requested`, `.resubmitted`, `.escalated`, `.approved`, `.rejected`, `.revision_requested`. */
  name: string;
  occurredAt: string;
  actor: { kind: EventActorKind; id: string | null; displayName: string | null };
  /** New decider of a request, a resubmission or an escalation. */
  decider: ActorRefView | null;
  reason: string | null;
}

/** GET /api/approvals/:id: everything the decision card shows. */
export interface ApprovalDetailView extends ApprovalListItemView {
  /** Why the request needs a decision (class of the action, permission level, rule, agent). */
  reason: ApprovalReason;
  /** Why no standing approval covered it (money), if one was near. */
  standingMiss: StandingMiss | null;
  /** Names of actors and org units the input refers to, for the facts. */
  names: Record<string, string>;
  /** Check value over the frozen values; the decision sends it back. */
  checksum: string;
  /**
   * Input fields stored only sealed (a password as its hash): not in `input`,
   * so a resubmission must give them again.
   */
  secretFields: string[];
  executedAt: string | null;
  /** What the logged-in actor may do now (the server checks again). */
  actions: { decide: boolean; resubmit: boolean };
  history: ApprovalHistoryEntryView[];
}

export interface StandingApprovalView {
  id: string;
  approvalClass: string;
  purpose: string;
  counterparty: string;
  grantee: ActorRefView;
  grantedBy: ActorRefView;
  currency: string;
  maxPerUseMinor: number;
  maxPerPeriodMinor: number;
  period: StandingPeriod;
  /** YYYY-MM-DD, last valid day. */
  validUntil: string;
  /** Spent in the current period (cent). */
  usedInPeriodMinor: number;
  state: 'active' | 'expired' | 'revoked';
  grantedAt: string;
  revokedAt: string | null;
}

/** A use of a standing approval: the notice to its approver. */
export interface StandingUseView {
  id: string;
  standingApprovalId: string;
  purpose: string;
  counterparty: string;
  actor: ActorRefView;
  actionName: string;
  amountMinor: number;
  currency: string;
  usedAt: string;
}

/** GET /api/standing-approvals. */
export interface StandingApprovalListView {
  /** Granted by me, or that I may revoke. */
  granted: StandingApprovalView[];
  /** Granted to me. */
  received: StandingApprovalView[];
  /** Uses of standing approvals I granted, newest first. */
  notices: StandingUseView[];
  /** Whom the logged-in actor may grant a standing approval (humans and agents below). */
  grantees: ActorRefView[];
  /** May the logged-in actor place test purchases (stand-in for spending money)? */
  mayPurchase: boolean;
}
