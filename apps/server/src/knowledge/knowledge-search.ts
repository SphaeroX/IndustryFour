import { and, desc, eq, inArray, isNotNull, notInArray, or, sql, type SQL } from 'drizzle-orm';
import {
  baseChatSight,
  eventModule,
  externalContentBlock,
  isPersonnelEvent,
  MODULES,
  type ModuleCode,
  KNOWLEDGE_HIT_LIMIT,
  searchTermsOf,
  type DataClass,
  type KnowledgeHit,
} from '@industryfour/core';
import { tenantTimeZone } from '../costs/cost-repository.ts';
import type { TenantScope } from '../db/database.ts';
import {
  actors,
  documents,
  documentVersions,
  events,
  machineFaults,
  machineLogEntries,
  machines,
  messages,
  orgUnits,
  projectMessages,
  projects,
  tasks,
} from '../db/schema.ts';
import { eventVisibilityFilter } from '../events/event-repository.ts';
import { memberGroupIds } from '../inbox/inbox-repository.ts';
import { listGrants } from '../permissions/permission-repository.ts';
import { auditVisibility } from '../permissions/permission-views.ts';
import { visibleMachines } from '../production/production-repository.ts';
import { visibleProjectIds } from '../projects/project-repository.ts';
import { actorRefs, taskVisibility, taskVisibilityFilter } from '../tasks/task-repository.ts';

/**
 * The knowledge search of the chat (Task_13) behind its own interface, so a
 * later version can swap the technique (vectors, another index) without
 * touching the chat. It reads through the normal read paths with the rights of
 * the asker: tasks as `taskVisibility` allows (own ones and `task.read`),
 * events as `auditVisibility` allows (`audit.read`), the org chart for
 * everybody. There is no second permission check beside these.
 */
export interface KnowledgeSearch {
  search(scope: TenantScope, actorId: string, query: string): Promise<KnowledgeHit[]>;
}

/** One source of knowledge; later tasks add theirs (Roadmap/README.md, Task_13). */
export type KnowledgeSource = (
  scope: TenantScope,
  actorId: string,
  match: TextMatch,
  limit: number,
) => Promise<KnowledgeHit[]>;

/** Full-text match of a document expression against the question, German and English. */
export interface TextMatch {
  where(document: SQL): SQL;
  rank(document: SQL): SQL<number>;
}

function textMatch(terms: string[]): TextMatch {
  const text = terms.join(' ');
  // Any of the words (or), not all of them: questions are sentences, not filters.
  const query = (config: 'german' | 'english') =>
    sql`replace(plainto_tsquery(${sql.raw(`'${config}'`)}, ${text})::text, '&', '|')::tsquery`;
  const vector = (config: 'german' | 'english', document: SQL) =>
    sql`to_tsvector(${sql.raw(`'${config}'`)}, ${document})`;
  return {
    where: (document) =>
      sql`(${vector('german', document)} @@ ${query('german')} or ${vector('english', document)} @@ ${query('english')})`,
    rank: (document) =>
      sql<number>`greatest(ts_rank(${vector('german', document)}, ${query('german')}), ts_rank(${vector('english', document)}, ${query('english')}))`,
  };
}

/**
 * The calendar day (YYYY-MM-DD) in the time zone of the company, as the people
 * there say it (B5: a UTC day put events after midnight on the day before).
 */
async function companyDay(scope: TenantScope): Promise<(date: Date) => string> {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone: await tenantTimeZone(scope),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (date) => format.format(date);
}

/** The time of day (HH:MM) in the time zone of the company. */
async function companyTime(scope: TenantScope): Promise<(date: Date) => string> {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: await tenantTimeZone(scope),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return (date) => format.format(date);
}

/** Tasks the asker may see, in every state (as the task view shows them). */
export const taskKnowledge: KnowledgeSource = async (scope, actorId, match, limit) => {
  const document = sql`${tasks.title} || ' ' || coalesce(${tasks.description}, '') || ' ' || coalesce(${tasks.documentation}, '')`;
  const visibility = await taskVisibility(scope, actorId);
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({ task: tasks, rank })
    .from(tasks)
    .where(
      and(
        eq(tasks.tenantId, scope.tenantId),
        taskVisibilityFilter(actorId, visibility),
        match.where(document),
      ),
    )
    .orderBy(desc(rank))
    .limit(limit);
  if (rows.length === 0) return [];
  const names = await actorRefs(scope);
  const day = await companyDay(scope);
  return rows.map(({ task, rank }) => {
    const assignee = task.assigneeId ? (names.get(task.assigneeId)?.displayName ?? null) : null;
    const lines = [
      `State: ${task.state}${assignee ? `; assignee: ${assignee}` : ''}${task.dueOn ? `; due: ${task.dueOn}` : ''}; created: ${day(task.createdAt)}`,
      task.description ? `Description: ${task.description}` : null,
      task.documentation ? `Documentation: ${task.documentation}` : null,
    ];
    return {
      kind: 'task' as const,
      id: task.id,
      title: task.title,
      meta: [task.state, assignee].filter(Boolean).join(' · '),
      text: lines.filter(Boolean).join('\n'),
      // Task text is internal (as for the agents, Task_12).
      dataClass: 'internal' as DataClass,
      rank: Number(rank),
      module: 'tasks' as const,
    };
  });
};

/** Events of the audit trail the asker may see (`audit.read` with its scopes). */
export const eventKnowledge: KnowledgeSource = async (scope, actorId, match, limit) => {
  const document = sql`replace(${events.name}, '.', ' ') || ' ' || (${events.details}::text)`;
  const visibility = await auditVisibility(scope, actorId);
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({ event: events, rank })
    .from(events)
    .where(
      and(
        eq(events.tenantId, scope.tenantId),
        eventVisibilityFilter(scope, visibility),
        match.where(document),
      ),
    )
    .orderBy(desc(rank))
    .limit(limit);
  if (rows.length === 0) return [];
  const names = await actorRefs(scope);
  const day = await companyDay(scope);
  const time = await companyTime(scope);
  return rows.map(({ event, rank }) => {
    const by = event.actorId ? (names.get(event.actorId)?.displayName ?? event.actorId) : 'system';
    return {
      kind: 'event' as const,
      id: event.id,
      title: event.name,
      meta: by,
      at: event.occurredAt.toISOString(),
      text:
        `Event ${event.name} on ${day(event.occurredAt)} at ${time(event.occurredAt)} (company time) by ${by}; ` +
        `about ${event.subjectType} ${event.subjectId}. Details: ${JSON.stringify(event.details)}`,
      dataClass: event.dataClass,
      rank: Number(rank),
      about: `${event.subjectType}:${event.subjectId}`,
      module: eventModule(event.name),
      personnel: isPersonnelEvent(event.name, event.details),
    };
  });
};

/** People and agents of the org chart (readable by everybody, Task_05). */
export const actorKnowledge: KnowledgeSource = async (scope, _actorId, match, limit) => {
  const document = sql`${actors.displayName} || ' ' || ${actors.roleTitle}`;
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({ actor: actors, unit: orgUnits.name, rank })
    .from(actors)
    .leftJoin(
      orgUnits,
      and(eq(orgUnits.tenantId, actors.tenantId), eq(orgUnits.id, actors.orgUnitId)),
    )
    .where(and(eq(actors.tenantId, scope.tenantId), match.where(document)))
    .orderBy(desc(rank))
    .limit(limit);
  return rows.map(({ actor, unit, rank }) => ({
    kind: 'actor' as const,
    id: actor.id,
    title: actor.displayName,
    meta: [actor.roleTitle, unit].filter(Boolean).join(' · '),
    text:
      `${actor.kind === 'agent' ? 'AI agent' : 'Person'} ${actor.displayName}, role: ` +
      `${actor.roleTitle}; org unit: ${unit ?? 'company level'}; status: ${actor.status}`,
    dataClass: 'internal' as DataClass,
    rank: Number(rank),
  }));
};

/** Org units of the org chart. */
export const orgUnitKnowledge: KnowledgeSource = async (scope, _actorId, match, limit) => {
  const document = sql`${orgUnits.name}`;
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({ unit: orgUnits, rank })
    .from(orgUnits)
    .where(and(eq(orgUnits.tenantId, scope.tenantId), match.where(document)))
    .orderBy(desc(rank))
    .limit(limit);
  return rows.map(({ unit, rank }) => ({
    kind: 'org_unit' as const,
    id: unit.id,
    title: unit.name,
    meta: '',
    text: `Org unit ${unit.name}`,
    dataClass: 'internal' as DataClass,
    rank: Number(rank),
  }));
};

/**
 * Messages of the own mailbox (Task_14 visibility: sent, received, and those of
 * the collective addresses one reads); nobody finds the mail of somebody else.
 * A message from outside is a hit from outside: marked as data, confidential,
 * and it taints an agent run that reads it (rule of two).
 */
export const messageKnowledge: KnowledgeSource = async (scope, actorId, match, limit) => {
  const document = sql`${messages.body}`;
  const groups = await memberGroupIds(scope, actorId);
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({ message: messages, rank })
    .from(messages)
    .where(
      and(
        eq(messages.tenantId, scope.tenantId),
        or(
          eq(messages.recipientId, actorId),
          eq(messages.senderId, actorId),
          groups.size > 0 ? inArray(messages.groupId, [...groups]) : undefined,
        ),
        match.where(document),
      ),
    )
    .orderBy(desc(rank))
    .limit(limit);
  if (rows.length === 0) return [];
  const names = await actorRefs(scope);
  const day = await companyDay(scope);
  return rows.map(({ message, rank }) => {
    const from = message.senderId
      ? (names.get(message.senderId)?.displayName ?? message.senderId)
      : (message.senderAddress ?? 'system');
    const external = message.origin === 'external';
    return {
      kind: 'message' as const,
      id: message.id,
      title: from,
      meta: '',
      at: message.sentAt.toISOString(),
      text: external
        ? `Message from outside (${from}) on ${day(message.sentAt)}:
` + externalContentBlock(`message:${message.id}`, message.body)
        : `Message from ${from} on ${day(message.sentAt)}: ${message.body}`,
      dataClass: (external ? 'confidential' : 'internal') as DataClass,
      rank: Number(rank),
      // Task_35: the own mailbox is always the asker's own (no module bar); the
      // collective addresses belong to the module "Postfach".
      module:
        message.recipientId === actorId || message.senderId === actorId ? null : ('inbox' as const),
      ...(external ? { origin: 'external' as const } : {}),
    };
  });
};

/**
 * Task_16: messages of the project rooms the asker sees (taking part or
 * `project.read`); nobody else finds them.
 */
export const projectMessageKnowledge: KnowledgeSource = async (scope, actorId, match, limit) => {
  const visible = await visibleProjectIds(scope, actorId);
  if (visible.length === 0) return [];
  const document = sql`${projectMessages.body}`;
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({ message: projectMessages, project: projects.name, rank })
    .from(projectMessages)
    .innerJoin(
      projects,
      and(
        eq(projects.tenantId, projectMessages.tenantId),
        eq(projects.id, projectMessages.projectId),
      ),
    )
    .where(
      and(
        eq(projectMessages.tenantId, scope.tenantId),
        inArray(projectMessages.projectId, visible),
        match.where(document),
      ),
    )
    .orderBy(desc(rank))
    .limit(limit);
  if (rows.length === 0) return [];
  const names = await actorRefs(scope);
  const day = await companyDay(scope);
  return rows.map(({ message, project, rank }) => {
    const from = names.get(message.authorId)?.displayName ?? message.authorId;
    return {
      kind: 'project_message' as const,
      id: message.id,
      title: project,
      meta: from,
      at: message.createdAt.toISOString(),
      text: `Room of project ${project} (projectId ${message.projectId}), ${from} on ${day(message.createdAt)}: ${message.body}`,
      dataClass: 'internal' as DataClass,
      rank: Number(rank),
      about: `project:${message.projectId}`,
      module: 'projects' as const,
    };
  });
};

/**
 * Task_16: the current version of the handoff documents of visible projects,
 * with the data class of the document (it decides which model may read it).
 */
export const documentKnowledge: KnowledgeSource = async (scope, actorId, match, limit) => {
  const visible = await visibleProjectIds(scope, actorId);
  if (visible.length === 0) return [];
  const document = sql`${documents.title} || ' ' || ${documentVersions.body}`;
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({ document: documents, body: documentVersions.body, rank })
    .from(documents)
    .innerJoin(
      documentVersions,
      and(
        eq(documentVersions.tenantId, documents.tenantId),
        eq(documentVersions.documentId, documents.id),
        eq(documentVersions.version, documents.currentVersion),
      ),
    )
    .where(
      and(
        eq(documents.tenantId, scope.tenantId),
        inArray(documents.projectId, visible),
        match.where(document),
      ),
    )
    .orderBy(desc(rank))
    .limit(limit);
  return rows.map(({ document: row, body, rank }) => ({
    kind: 'document' as const,
    id: row.id,
    title: row.title,
    meta: `${row.typeCode} · v${row.currentVersion}`,
    text:
      `Document ${row.title} (type ${row.typeCode}, version ${row.currentVersion}` +
      `${row.approvedVersion ? `, approved version ${row.approvedVersion}` : ''}):
${body}`,
    dataClass: row.dataClass,
    rank: Number(rank),
    module: 'projects' as const,
  }));
};

/**
 * Task_21: logbook entries of machines the asker may read (`machine.read`):
 * what was found and done, by a person or an agent, and on which machine.
 */
export const machineLogKnowledge: KnowledgeSource = async (scope, actorId, match, limit) => {
  const visible = await visibleMachines(scope, await knowledgeActor(scope, actorId));
  if (visible.length === 0) return [];
  const document = sql`${machineLogEntries.text} || ' ' || ${machines.name} || ' ' || coalesce(${machineFaults.modeName}, '')`;
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({
      entry: machineLogEntries,
      machine: machines.name,
      fault: machineFaults.modeName,
      rank,
    })
    .from(machineLogEntries)
    .innerJoin(
      machines,
      and(
        eq(machines.tenantId, machineLogEntries.tenantId),
        eq(machines.id, machineLogEntries.machineId),
      ),
    )
    .leftJoin(
      machineFaults,
      and(
        eq(machineFaults.tenantId, machineLogEntries.tenantId),
        eq(machineFaults.id, machineLogEntries.faultId),
      ),
    )
    .where(
      and(
        eq(machineLogEntries.tenantId, scope.tenantId),
        inArray(
          machineLogEntries.machineId,
          visible.map((machine) => machine.id),
        ),
        match.where(document),
      ),
    )
    .orderBy(desc(rank))
    .limit(limit);
  if (rows.length === 0) return [];
  const names = await actorRefs(scope);
  return rows.map(({ entry, machine, fault, rank }) => {
    const author = names.get(entry.authorId)?.displayName ?? entry.authorId;
    const origin = entry.authorKind === 'agent' ? 'Agent' : 'Mensch';
    const about = fault ? `Störung: ${fault}` : 'Wartung';
    return {
      kind: 'machine_log' as const,
      id: entry.id,
      title: `Logbuch ${machine}: ${about}`,
      meta: `${author} (${origin})`,
      at: entry.createdAt.toISOString(),
      text: [
        `Maschine: ${machine}`,
        about,
        `Eingetragen von: ${author} (${origin})`,
        entry.text,
      ].join('\n'),
      dataClass: 'internal' as DataClass,
      rank: Number(rank),
      about: `machine:${entry.machineId}`,
      module: 'machines' as const,
    };
  });
};

/** The asker as actor reference (human or agent) for the checks of rights. */
async function knowledgeActor(scope: TenantScope, actorId: string) {
  const [row] = await scope.tx
    .select({ kind: actors.kind })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, actorId)));
  return { kind: row?.kind === 'agent' ? ('agent' as const) : ('human' as const), id: actorId };
}

// ---------------------------------------------------------------- Task_35: overview

/**
 * Task_35 (docs/research/Task_35-basis-chat.md, section 3): approved documents
 * of projects the asker does not see, internal or public: released company
 * knowledge (instructions, test characteristics, product data). Drafts never.
 */
export const documentOverview: KnowledgeSource = async (scope, actorId, match, limit) => {
  const visible = await visibleProjectIds(scope, actorId);
  const document = sql`${documents.title} || ' ' || ${documentVersions.body}`;
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({ document: documents, body: documentVersions.body, rank })
    .from(documents)
    .innerJoin(
      documentVersions,
      and(
        eq(documentVersions.tenantId, documents.tenantId),
        eq(documentVersions.documentId, documents.id),
        eq(documentVersions.version, documents.approvedVersion),
      ),
    )
    .where(
      and(
        eq(documents.tenantId, scope.tenantId),
        isNotNull(documents.approvedVersion),
        inArray(documents.dataClass, ['public', 'internal']),
        visible.length > 0 ? notInArray(documents.projectId, visible) : undefined,
        match.where(document),
      ),
    )
    .orderBy(desc(rank))
    .limit(limit);
  return rows.map(({ document: row, body, rank }) => ({
    kind: 'document' as const,
    id: row.id,
    title: row.title,
    meta: `${row.typeCode} · v${row.approvedVersion}`,
    text: `Document ${row.title} (type ${row.typeCode}, approved version ${row.approvedVersion}):\n${body}`,
    dataClass: row.dataClass,
    rank: Number(rank),
    module: 'projects' as const,
    sight: 'overview' as const,
  }));
};

/** Task_35: logbook entries of machines the asker does not read; no author name. */
export const machineLogOverview: KnowledgeSource = async (scope, actorId, match, limit) => {
  const visible = await visibleMachines(scope, await knowledgeActor(scope, actorId));
  const document = sql`${machineLogEntries.text} || ' ' || ${machines.name} || ' ' || coalesce(${machineFaults.modeName}, '')`;
  const rank = match.rank(document);
  const rows = await scope.tx
    .select({
      entry: machineLogEntries,
      machine: machines.name,
      fault: machineFaults.modeName,
      rank,
    })
    .from(machineLogEntries)
    .innerJoin(
      machines,
      and(
        eq(machines.tenantId, machineLogEntries.tenantId),
        eq(machines.id, machineLogEntries.machineId),
      ),
    )
    .leftJoin(
      machineFaults,
      and(
        eq(machineFaults.tenantId, machineLogEntries.tenantId),
        eq(machineFaults.id, machineLogEntries.faultId),
      ),
    )
    .where(
      and(
        eq(machineLogEntries.tenantId, scope.tenantId),
        visible.length > 0
          ? notInArray(
              machineLogEntries.machineId,
              visible.map((machine) => machine.id),
            )
          : undefined,
        match.where(document),
      ),
    )
    .orderBy(desc(rank))
    .limit(limit);
  return rows.map(({ entry, machine, fault, rank }) => {
    const origin = entry.authorKind === 'agent' ? 'Agent' : 'Mensch';
    const about = fault ? `Störung: ${fault}` : 'Wartung';
    return {
      kind: 'machine_log' as const,
      id: entry.id,
      title: `Logbuch ${machine}: ${about}`,
      meta: origin,
      at: entry.createdAt.toISOString(),
      text: [`Maschine: ${machine}`, about, `Eingetragen von: ${origin}`, entry.text].join('\n'),
      dataClass: 'internal' as DataClass,
      rank: Number(rank),
      about: `machine:${entry.machineId}`,
      module: 'machines' as const,
      sight: 'overview' as const,
    };
  });
};

/**
 * Task_35: the rule of the base chat on every hit, before the model: personnel
 * data and strictly confidential sources never, confidential ones only with a
 * right of "view" of their module, sources not seen only in overview.
 */
export async function baseChatFilter(
  scope: TenantScope,
  actorId: string,
  hits: KnowledgeHit[],
): Promise<KnowledgeHit[]> {
  const held = new Set((await listGrants(scope, actorId)).map((grant) => grant.permission));
  const access = (module: ModuleCode | null | undefined): boolean | null => {
    if (!module) return null;
    const definition = MODULES.find((entry) => entry.code === module);
    return definition ? definition.view.some((permission) => held.has(permission)) : null;
  };
  return hits.filter(
    (hit) =>
      baseChatSight({
        personnel: hit.personnel === true,
        dataClass: hit.dataClass,
        seen: hit.sight !== 'overview',
        moduleAccess: access(hit.module),
        overview: hit.sight === 'overview',
      }) !== 'none',
  );
}

export const OVERVIEW_KNOWLEDGE_SOURCES: KnowledgeSource[] = [documentOverview, machineLogOverview];

export const DEFAULT_KNOWLEDGE_SOURCES: KnowledgeSource[] = [
  taskKnowledge,
  eventKnowledge,
  actorKnowledge,
  orgUnitKnowledge,
  messageKnowledge,
  projectMessageKnowledge,
  documentKnowledge,
  machineLogKnowledge,
];

/** V1: PostgreSQL full-text search over the sources, best hits first. */
export function createPostgresKnowledgeSearch(
  options: { sources?: KnowledgeSource[]; limit?: number } = {},
): KnowledgeSearch {
  const sources = options.sources ?? [...DEFAULT_KNOWLEDGE_SOURCES, ...OVERVIEW_KNOWLEDGE_SOURCES];
  const limit = options.limit ?? KNOWLEDGE_HIT_LIMIT;
  return {
    async search(scope, actorId, query) {
      const terms = searchTermsOf(query);
      if (terms.length === 0) return [];
      const match = textMatch(terms);
      const hits: KnowledgeHit[] = [];
      for (const source of sources) hits.push(...(await source(scope, actorId, match, limit)));
      // The history of a task found itself repeats its text: the task is enough.
      const tasksFound = new Set(
        hits.flatMap((hit) => (hit.kind === 'task' ? [`task:${hit.id}`] : [])),
      );
      const allowed = await baseChatFilter(scope, actorId, hits);
      return allowed
        .filter((hit) => !hit.about || !tasksFound.has(hit.about))
        .sort((a, b) => b.rank - a.rank)
        .slice(0, limit);
    },
  };
}
