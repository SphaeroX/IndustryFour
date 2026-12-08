import { randomUUID } from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import {
  checkEventDetails,
  checkEventPayload,
  DEFAULT_DATA_CLASS,
  isEventName,
  type Clock,
  type DataClass,
  type EventActor,
  type JsonObject,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { events } from '../db/schema.ts';
import { eventHash, GENESIS_HASH } from './event-hash.ts';

export { GENESIS_HASH } from './event-hash.ts';

export interface NewEvent {
  /** Object and past-tense verb: `tenant.created`. */
  name: string;
  actor: EventActor;
  /** The object the event is about. */
  subject: { type: string; id: string };
  /** The triggering event of the same tenant (later of a task, run or approval). */
  causedBy?: string | null;
  dataClass?: DataClass;
  /** Hashed: references, codes and safe integers only. */
  payload?: JsonObject;
  /** Not hashed: names, addresses, free text. Never secrets. */
  details?: JsonObject;
  /** Simulation time (Task_17); null in live operation. */
  simulatedAt?: Date | null;
}

export interface StoredEvent {
  tenantId: string;
  seq: number;
  id: string;
  name: string;
  actor: EventActor;
  subject: { type: string; id: string };
  causedBy: string | null;
  dataClass: DataClass;
  payload: JsonObject;
  details: JsonObject;
  occurredAt: Date;
  simulatedAt: Date | null;
  prevHash: string;
  hash: string;
}

export class InvalidEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidEventError';
  }
}

/**
 * The one function that writes events (Roadmap/README.md, rule 2). Runs inside
 * the transaction of the change it records, so change and event succeed or fail
 * together. Continues the hash chain of the tenant; a transaction-scoped lock per
 * tenant makes concurrent writers queue, so no two events share a predecessor.
 */
export async function appendEvent(
  scope: TenantScope,
  clock: Clock,
  event: NewEvent,
): Promise<StoredEvent> {
  if (!isEventName(event.name)) throw new InvalidEventError(`Invalid event name: ${event.name}`);
  const payload = event.payload ?? {};
  const details = event.details ?? {};
  for (const [part, result] of [
    ['payload', checkEventPayload(payload)],
    ['details', checkEventDetails(details)],
  ] as const) {
    if (!result.ok) {
      throw new InvalidEventError(`Event ${part} rejected (${result.problem} at ${result.path})`);
    }
  }

  await scope.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${'events:' + scope.tenantId}, 0))`,
  );
  const [last] = await scope.tx
    .select({ seq: events.seq, hash: events.hash })
    .from(events)
    .where(eq(events.tenantId, scope.tenantId))
    .orderBy(desc(events.seq))
    .limit(1);

  const stored: Omit<StoredEvent, 'hash'> = {
    tenantId: scope.tenantId,
    seq: (last?.seq ?? 0) + 1,
    id: randomUUID(),
    name: event.name,
    actor:
      event.actor.kind === 'system' ? event.actor : { ...event.actor, id: lower(event.actor.id) },
    subject: { type: event.subject.type, id: event.subject.id },
    causedBy: event.causedBy ? lower(event.causedBy) : null,
    dataClass: event.dataClass ?? DEFAULT_DATA_CLASS,
    payload,
    details,
    occurredAt: clock.now(),
    simulatedAt: event.simulatedAt ?? null,
    prevHash: last?.hash ?? GENESIS_HASH,
  };
  const actorId = stored.actor.kind === 'system' ? null : stored.actor.id;
  const hash = eventHash({
    ...stored,
    actorKind: stored.actor.kind,
    actorId,
    subjectType: stored.subject.type,
    subjectId: stored.subject.id,
  });

  await scope.tx.insert(events).values({
    tenantId: stored.tenantId,
    seq: stored.seq,
    id: stored.id,
    name: stored.name,
    actorKind: stored.actor.kind,
    actorId,
    subjectType: stored.subject.type,
    subjectId: stored.subject.id,
    causedBy: stored.causedBy,
    dataClass: stored.dataClass,
    payload: stored.payload,
    details: stored.details,
    occurredAt: stored.occurredAt,
    simulatedAt: stored.simulatedAt,
    prevHash: stored.prevHash,
    hash,
  });
  return { ...stored, hash };
}

/** Identifiers are hashed as the database returns them: lower case. */
function lower(id: string): string {
  return id.toLowerCase();
}
