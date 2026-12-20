import type { OrgChartAgentsView } from '../agents/agent-views.ts';
import type { FieldErrorCode } from '../validation/validation.ts';
import type { OperatingMode } from '../tenants/operating-mode.ts';
import type { ActorKind, ActorStatus } from '../actors/org-chart.ts';
import type { Grant } from '../permissions/check.ts';
import type { GrantOrigin, RoleEntry } from '../permissions/roles.ts';
import type { Scope } from '../permissions/scope.ts';

/** Shapes exchanged between server and web UI over the HTTP interface (JSON). */

export interface ActorView {
  id: string;
  kind: ActorKind;
  displayName: string;
  email: string;
  roleTitle: string;
  status: ActorStatus;
  /** Null for the top of the org chart. */
  supervisorId: string | null;
  /** Null: the actor belongs to no org unit (the company as a whole). */
  orgUnitId: string | null;
  /** Task_33: the one role of the actor (the server always sends it); null: "Ohne Rolle". */
  roleId?: string | null;
}

/** An org unit (department, area); units form their own tree. */
export interface OrgUnitView {
  id: string;
  name: string;
  /** Null: directly below the company. */
  parentId: string | null;
}

/** An active actor in the org chart with its subordinates. */
export interface OrgChartNodeView extends ActorView {
  /** Active direct subordinates, also when they are not loaded. */
  childCount: number;
  /** Null: not loaded yet (collapsed branch, load with `?root=<id>`). */
  children: OrgChartNodeView[] | null;
}

/** GET /api/org-chart: the tree from the top (or from `root`) to a depth. */
export interface OrgChartView {
  root: OrgChartNodeView | null;
  units: OrgUnitView[];
  /** What the logged-in actor may change (from the permission check of the actions). */
  permissions: {
    createActor: boolean;
    moveActor: boolean;
    deactivateActor: boolean;
    createOrgUnit: boolean;
  };
  /** Task_12: status of the agents, emergency stops and what the viewer may do with them. */
  agents?: OrgChartAgentsView;
}

export const ORG_CHART_DEFAULT_DEPTH = 3;
export const ORG_CHART_MAX_DEPTH = 10;

export interface TenantView {
  id: string;
  name: string;
  mailDomain: string;
  operatingMode: OperatingMode;
  /** IANA time zone of the company: dates and times are shown in it (B5). */
  timeZone: string;
  /** ISO 8601 timestamp of the event `tenant.created`. */
  createdAt: string;
  /** Originator of the event `tenant.created` (the master user). */
  founder: { id: string; displayName: string } | null;
}

export interface SessionView {
  actor: ActorView;
  tenant: TenantView;
}

/** GET /api/session/permissions: the permissions of the logged-in actor. */
export interface OwnPermissionsView {
  grants: Grant[];
}

/** One permission of an actor with its scope and origin. */
export interface GrantView extends Grant {
  /** Task_33: from the role (resolved at the actor's place) or a special right. */
  origin: GrantOrigin;
  /** Who gave the special right; null for rights of the role. */
  grantedBy: { id: string; displayName: string } | null;
  grantedAt: string;
  /** Why the special right was given (optional). */
  reason: string | null;
  /** Whether the viewer may take it away (special rights only, delegation rule). */
  revocable: boolean;
}

/** Task_33: a role of the company (GET /api/roles). */
export interface RoleView {
  id: string;
  /** Code of a start role ('ceo', 'none' or a template code); null for own roles. */
  code: string | null;
  /** Name of an own role; start roles are named by their code. */
  name: string | null;
  isCeo: boolean;
  /** The CEO role and "Ohne Rolle" are never changed. */
  fixed: boolean;
  entries: RoleEntry[];
  /** Active actors with this role. */
  memberIds: string[];
}

/** GET /api/roles: the roles and what the viewer may do with them. */
export interface RolesView {
  roles: RoleView[];
  /** Whether the viewer may create roles and change their entries (`role.manage`). */
  mayManage: boolean;
  /** Permissions the viewer may put into a role (held fully for the whole company). */
  addable: string[];
  /** Number of special rights per actor, only where the viewer may see the rights. */
  specials: Record<string, number>;
  /** Task_34: the special rights themselves, for the same actors (lines to the modules). */
  specialGrants: Record<string, Grant[]>;
}

/** GET /api/actors/:id/permissions: an actor's permissions, as the viewer may change them. */
export interface ActorPermissionsView {
  actorId: string;
  /** Template the actor started with (information only, never used for a decision). */
  roleTemplate: string | null;
  /** Task_33: the role of the actor (null: "Ohne Rolle" before the migration). */
  role: { id: string; code: string | null; name: string | null; isCeo: boolean } | null;
  /** Roles the viewer may give this actor instead (delegation rule). */
  assignableRoleIds: string[];
  grants: GrantView[];
  /** What the viewer may give this actor: per permission the scopes he could give. */
  grantable: { permission: string; scopes: Scope[] }[];
}

/** Error codes returned by the API in `{ error: code }`. */
export type ApiErrorCode =
  | 'unauthenticated'
  | 'invalid_credentials'
  | 'validation_failed'
  | 'forbidden'
  | 'not_found'
  /** Nachprüfung der Demo-Firma: GET /api/demo-access while the demo is being built. */
  | 'demo_building'
  | 'internal_error';

export interface ApiError {
  error: ApiErrorCode;
  /** Present for `validation_failed`. */
  fields?: Record<string, FieldErrorCode>;
  /**
   * Task_16: present for `forbidden` when the reason helps the user act
   * (`EXPLAINED_DENIALS`); other refusals say no more than "forbidden".
   */
  reason?: string;
}

/** Refusals whose reason the API names (Task_16): they say what to do instead. */
export const EXPLAINED_DENIALS = [
  // Task_36: no commission path leads to the role; a chain of agents at its limit.
  'no_commission_path',
  'chain_too_deep',
  'own_document',
  'room_reply_limit',
  // Task_17: why the simulation clock does not start or step.
  'no_company_budget',
  'budget_exhausted',
  'emergency_stop',
  'already_running',
  'not_running',
  'no_simulation_run',
  // Task_19: why an order, a receipt, an invoice or a change of master data does not run.
  'supplier_failed',
  'price_changed',
  'order_not_open',
  'already_recorded',
  'not_open',
  'bank_details_changed',
  'unchanged',
  // Task_21: why a fault report, a maintenance request or an order of production does not run.
  'already_faulted',
  'already_requested',
  'no_factory',
  // Task_22: ventures.
  'report_changed',
  'revisions_exhausted',
  'out_of_order',
  'proposal_limit',
  'no_venture_setup',
  'no_market_data',
  // Task_23: stages construction to marketing.
  'documents_missing',
  'not_project_lead',
  'returns_exhausted',
  // Task_24: the bank does not cover the campaign; a launch without a price.
  'insufficient_funds',
  'not_priced',
] as const;
