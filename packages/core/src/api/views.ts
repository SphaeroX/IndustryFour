import type { FieldErrorCode } from '../validation/validation.ts';
import type { OperatingMode } from '../tenants/operating-mode.ts';

/** Shapes exchanged between server and web UI over the HTTP interface (JSON). */

export type ActorKind = 'human' | 'agent';

export interface ActorView {
  id: string;
  kind: ActorKind;
  displayName: string;
  email: string;
  roleTitle: string;
}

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
