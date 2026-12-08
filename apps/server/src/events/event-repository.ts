import { and, desc, eq, gte, isNull, lt, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { EventDetailView, EventPage, EventQuery, EventView } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, events, orgUnits, tenants } from '../db/schema.ts';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const originator = alias(actors, 'originator');
const subjectActor = alias(actors, 'subject_actor');

/** Events with the names of originator and subject joined in (names are never in the event's hashed part). */
function selectEvents(scope: TenantScope, where: SQL | undefined) {
  return scope.tx
    .select({
      event: events,
      originatorName: originator.displayName,
      subjectLabel: sql<
        string | null
      >`coalesce(${subjectActor.displayName}, ${orgUnits.name}, case when ${events.subjectType} = 'tenant' then ${tenants.name} end)`,
    })
    .from(events)
    .leftJoin(
      originator,
      and(eq(originator.tenantId, events.tenantId), eq(originator.id, events.actorId)),
    )
    .leftJoin(
      subjectActor,
      and(
        eq(events.subjectType, 'actor'),
        eq(subjectActor.tenantId, events.tenantId),
        eq(sql`${subjectActor.id}::text`, events.subjectId),
      ),
    )
    .leftJoin(
      orgUnits,
      and(
        eq(events.subjectType, 'org_unit'),
        eq(orgUnits.tenantId, events.tenantId),
        eq(sql`${orgUnits.id}::text`, events.subjectId),
      ),
    )
    .leftJoin(
      tenants,
      and(eq(events.subjectType, 'tenant'), eq(sql`${tenants.id}::text`, events.subjectId)),
    )
    .where(and(eq(events.tenantId, scope.tenantId), where));
}

type Row = Awaited<ReturnType<typeof selectEvents>>[number];

function toView({ event, originatorName, subjectLabel }: Row): EventView {
  const action = event.payload.action;
  return {
    id: event.id,
    seq: event.seq,
    name: event.name,
    occurredAt: event.occurredAt.toISOString(),
    simulatedAt: event.simulatedAt ? event.simulatedAt.toISOString() : null,
    actor: { kind: event.actorKind, id: event.actorId, displayName: originatorName },
    subject: { type: event.subjectType, id: event.subjectId, label: subjectLabel },
    causedBy: event.causedBy,
    dataClass: event.dataClass,
    action: typeof action === 'string' ? action : null,
  };
}

/** Audit trail: newest first, filtered, in pages that never repeat an event. */
export async function listEvents(scope: TenantScope, query: EventQuery): Promise<EventPage> {
  const filters: (SQL | undefined)[] = [
    query.from ? gte(events.occurredAt, query.from) : undefined,
    query.to ? lt(events.occurredAt, query.to) : undefined,
    query.actor === 'system'
      ? isNull(events.actorId)
      : query.actor
        ? eq(events.actorId, query.actor)
        : undefined,
    query.subjectType ? eq(events.subjectType, query.subjectType) : undefined,
    query.subjectId ? eq(events.subjectId, query.subjectId) : undefined,
    query.name ? eq(events.name, query.name) : undefined,
    query.cursor ? lt(events.seq, query.cursor) : undefined,
  ];
  const rows = await selectEvents(scope, and(...filters))
    .orderBy(desc(events.seq))
    .limit(query.limit + 1);
  const items = rows.slice(0, query.limit).map(toView);
  const nextCursor = rows.length > query.limit ? String(items.at(-1)!.seq) : null;
  return { items, nextCursor };
}

async function findRow(scope: TenantScope, id: string): Promise<Row | undefined> {
  if (!UUID_PATTERN.test(id)) return undefined;
  const [row] = await selectEvents(scope, eq(events.id, id.toLowerCase()));
  return row;
}

export async function findEvent(scope: TenantScope, id: string): Promise<EventDetailView | null> {
  const row = await findRow(scope, id);
  if (!row) return null;
  const view = toView(row);
  const cause = view.causedBy ? await findRow(scope, view.causedBy) : undefined;
  return {
    ...view,
    payload: row.event.payload,
    details: row.event.details,
    prevHash: row.event.prevHash,
    hash: row.event.hash,
    cause: cause ? toView(cause) : null,
  };
}
