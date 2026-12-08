import type { FieldErrorCode } from '../validation/validation.ts';
import type { OperatingMode } from '../tenants/operating-mode.ts';
import type { ActorKind, ActorStatus } from '../actors/org-chart.ts';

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
}

export const ORG_CHART_DEFAULT_DEPTH = 3;
export const ORG_CHART_MAX_DEPTH = 10;

export interface TenantView {
  id: string;
  name: string;
  mailDomain: string;
  operatingMode: OperatingMode;
  /** ISO 8601 timestamp of the event `tenant.created`. */
  createdAt: string;
  /** Originator of the event `tenant.created` (the master user). */
  founder: { id: string; displayName: string } | null;
}

export interface SessionView {
  actor: ActorView;
  tenant: TenantView;
}

/** Error codes returned by the API in `{ error: code }`. */
export type ApiErrorCode =
  | 'unauthenticated'
  | 'invalid_credentials'
  | 'validation_failed'
  | 'forbidden'
  | 'not_found'
  | 'internal_error';

export interface ApiError {
  error: ApiErrorCode;
  /** Present for `validation_failed`. */
  fields?: Record<string, FieldErrorCode>;
}
