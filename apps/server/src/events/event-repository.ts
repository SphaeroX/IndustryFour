import { and, desc, eq, gte, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { EventDetailView, EventPage, EventQuery, EventView } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, events, goals, orgUnits, tasks, tenants } from '../db/schema.ts';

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
      >`coalesce(${subjectActor.displayName}, ${orgUnits.name}, ${tasks.title}, ${goals.title}, case when ${events.subjectType} = 'tenant' then ${tenants.name} end)`,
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
      tasks,
      and(
        eq(events.subjectType, 'task'),
        eq(tasks.tenantId, events.tenantId),
        eq(sql`${tasks.id}::text`, events.subjectId),
      ),
    )
    .leftJoin(
      goals,
      and(
        eq(events.subjectType, 'goal'),
        eq(goals.tenantId, events.tenantId),
        eq(sql`${goals.id}::text`, events.subjectId),
      ),
    )
    .leftJoin(
      tenants,
      and(eq(events.subjectType, 'tenant'), eq(sql`${tenants.id}::text`, events.subjectId)),
    )
    .where(and(eq(events.tenantId, scope.tenantId), where));
}

/**
 * Which events an actor may see (Task_06): all, or those whose originator or
 * subject lies in one of these org units (computed from the scopes of
 * `audit.read`, units below included). Applied in the query, so pages stay full.
 */
export type EventVisibility = { all: true } | { unitIds: readonly string[] };

export function eventVisibilityFilter(
  scope: TenantScope,
  visibility: EventVisibility,
): SQL | undefined {
  if ('all' in visibility) return undefined;
  const ids = [...visibility.unitIds];
  if (ids.length === 0) return sql`false`;
  const inUnits = and(eq(actors.tenantId, scope.tenantId), inArray(actors.orgUnitId, ids));
  return or(
    inArray(events.actorId, scope.tx.select({ id: actors.id }).from(actors).where(inUnits)),
    and(
      eq(events.subjectType, 'actor'),
      inArray(
        events.subjectId,
        scope.tx
          .select({ id: sql<string>`${actors.id}::text` })
          .from(actors)
          .where(inUnits),
      ),
    ),
    and(eq(events.subjectType, 'org_unit'), inArray(events.subjectId, ids)),
    // Tasks (Task_07) belong to the org unit they were created at.
    and(
      eq(events.subjectType, 'task'),
      inArray(
        events.subjectId,
        scope.tx
          .select({ id: sql<string>`${tasks.id}::text` })
          .from(tasks)
          .where(and(eq(tasks.tenantId, scope.tenantId), inArray(tasks.orgUnitId, ids))),
      ),
    ),
  );
}

const ALL: EventVisibility = { all: true };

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
export async function listEvents(
  scope: TenantScope,
  query: EventQuery,
  visibility: EventVisibility = ALL,
): Promise<EventPage> {
  const filters: (SQL | undefined)[] = [
    eventVisibilityFilter(scope, visibility),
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

async function findRow(
  scope: TenantScope,
  id: string,
  visibility: EventVisibility = ALL,
): Promise<Row | undefined> {
  if (!UUID_PATTERN.test(id)) return undefined;
  const [row] = await selectEvents(
    scope,
    and(eq(events.id, id.toLowerCase()), eventVisibilityFilter(scope, visibility)),
  );
  return row;
}

/** One event; outside the visible part it is as unknown as a missing one. */
export async function findEvent(
  scope: TenantScope,
  id: string,
  visibility: EventVisibility = ALL,
): Promise<EventDetailView | null> {
  const row = await findRow(scope, id, visibility);
  if (!row) return null;
  const view = toView(row);
  const cause = view.causedBy ? await findRow(scope, view.causedBy, visibility) : undefined;
  return {
    ...view,
    payload: row.event.payload,
    details: row.event.details,
    prevHash: row.event.prevHash,
    hash: row.event.hash,
    cause: cause ? toView(cause) : null,
  };
}
