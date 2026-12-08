import { s } from '../validation/schema.ts';
import type { FieldErrorCode } from '../validation/validation.ts';
import {
  EVENT_NAME_PATTERN,
  type DataClass,
  type EventActorKind,
  type JsonObject,
} from './event-rules.ts';

/** One entry of the audit trail (GET /api/events). */
export interface EventView {
  id: string;
  /** Position in the chain of the tenant. */
  seq: number;
  name: string;
  /** ISO 8601, real time. */
  occurredAt: string;
  /** ISO 8601, simulation time (Task_17); null in live operation. */
  simulatedAt: string | null;
  actor: { kind: EventActorKind; id: string | null; displayName: string | null };
  /** `label` is the current name of the object, if the platform knows one. */
  subject: { type: string; id: string; label: string | null };
  causedBy: string | null;
  dataClass: DataClass;
  /** The action that recorded the event, if any (`tenant.create`). */
  action: string | null;
}

/** Detail of an event (GET /api/events/:id). */
export interface EventDetailView extends EventView {
  payload: JsonObject;
  details: JsonObject;
  prevHash: string;
  hash: string;
  /** The triggering event, if any. */
  cause: EventView | null;
}

export interface EventPage {
  items: EventView[];
  /** Pass as `cursor` to get the next (older) page; null on the last page. */
  nextCursor: string | null;
}

export const EVENT_PAGE_DEFAULT_LIMIT = 50;
export const EVENT_PAGE_MAX_LIMIT = 200;

export interface EventQuery {
  /** Inclusive lower bound of the real time. */
  from?: Date;
  /** Exclusive upper bound of the real time. */
  to?: Date;
  /** An actor id, or `system` for events without an actor. */
  actor?: string;
  subjectType?: string;
  subjectId?: string;
  name?: string;
  /** Only events older than this position (keyset paging, no duplicates). */
  cursor?: number;
  limit: number;
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const eventQuerySchema = s.object({
  from: s.optional(s.string({ pattern: ISO_TIME, maxLength: 40 })),
  to: s.optional(s.string({ pattern: ISO_TIME, maxLength: 40 })),
  actor: s.optional(
    s.string({
      lowercase: true,
      pattern: /^(system|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/,
    }),
  ),
  subjectType: s.optional(s.string({ pattern: /^[a-z][a-z0-9_]*$/, maxLength: 50 })),
  subjectId: s.optional(s.string({ maxLength: 200 })),
  name: s.optional(s.string({ pattern: EVENT_NAME_PATTERN, maxLength: 100 })),
  cursor: s.optional(s.string({ pattern: /^[1-9]\d{0,14}$/ })),
  limit: s.optional(s.string({ pattern: /^[1-9]\d{0,5}$/ })),
});

export type EventQueryField = keyof EventQuery;

/** Parses the query string of GET /api/events. */
export function parseEventQuery(
  raw: unknown,
):
  { ok: true; value: EventQuery } | { ok: false; errors: Partial<Record<string, FieldErrorCode>> } {
  const result = eventQuerySchema.parse(raw);
  const errors: Partial<Record<string, FieldErrorCode>> = result.ok ? {} : { ...result.errors };
  // Second pass on the raw strings, so that all problems are reported at once.
  const text = (key: string): string | undefined => {
    const value =
      typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>)[key] : undefined;
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
  };
  const time = (key: 'from' | 'to') => {
    const value = text(key);
    if (value === undefined || errors[key]) return undefined;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) errors[key] = 'invalid_format';
    return date;
  };
  const from = time('from');
  const to = time('to');
  const limitText = text('limit');
  const limit = limitText !== undefined && !errors.limit ? Number(limitText) : undefined;
  if (limit !== undefined && limit > EVENT_PAGE_MAX_LIMIT) errors.limit = 'too_long';

  if (!result.ok || Object.keys(errors).length > 0) return { ok: false, errors };
  const value = result.value;
  const query: EventQuery = { limit: limit ?? EVENT_PAGE_DEFAULT_LIMIT };
  if (from) query.from = from;
  if (to) query.to = to;
  if (value.actor !== undefined) query.actor = value.actor;
  if (value.subjectType !== undefined) query.subjectType = value.subjectType;
  if (value.subjectId !== undefined) query.subjectId = value.subjectId;
  if (value.name !== undefined) query.name = value.name;
  if (value.cursor !== undefined) query.cursor = Number(value.cursor);
  return { ok: true, value: query };
}
