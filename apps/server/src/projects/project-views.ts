import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  BOARD_COLUMNS,
  boardColumnOf,
  type BoardCardView,
  type BoardColumn,
  type DocumentDetailView,
  type DocumentSummaryView,
  type DocumentVersionView,
  type EventActor,
  type ProjectBoardView,
  type ProjectMessageView,
  type ProjectRoomView,
  type ProjectSummaryView,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, agentRuns, approvals, events, goals, tasks } from '../db/schema.ts';
import { findActorPlace } from '../permissions/permission-repository.ts';
import {
  findDocument,
  findVersion,
  listDocumentSummaries,
  listVersions,
  loadDocumentTypes,
  summaries,
} from './document-repository.ts';
import {
  actorMay,
  findVisibleProject,
  listParticipants,
  listProjects,
  listRoomMessages,
  projectLocation,
  visibleProjectIds,
  type ProjectRow,
} from './project-repository.ts';

/** Views of the project rooms (Task_16) for the logged-in viewer. */

async function namesOf(scope: TenantScope, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, { displayName: string; kind: 'human' | 'agent' }>();
  const rows = await scope.tx
    .select({ id: actors.id, displayName: actors.displayName, kind: actors.kind })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), inArray(actors.id, [...new Set(ids)])));
  return new Map(rows.map((row) => [row.id, row]));
}

async function summaryOf(
  scope: TenantScope,
  project: ProjectRow,
  viewerId: string,
): Promise<ProjectSummaryView> {
  const participants = await listParticipants(scope, project.id);
  const names = await namesOf(scope, [project.leadId]);
  return {
    id: project.id,
    name: project.name,
    objective: project.objective,
    state: project.state,
    leadId: project.leadId,
    leadName: names.get(project.leadId)?.displayName ?? '',
    orgUnitId: project.orgUnitId,
    participantCount: participants.length,
    participating: participants.some((person) => person.id === viewerId),
    createdAt: project.createdAt.toISOString(),
  };
}

export async function projectListView(
  scope: TenantScope,
  viewerId: string,
): Promise<ProjectSummaryView[]> {
  const visible = new Set(await visibleProjectIds(scope, viewerId));
  const rows = (await listProjects(scope)).filter((row) => visible.has(row.id));
  return Promise.all(rows.map((row) => summaryOf(scope, row, viewerId)));
}

async function viewerActor(scope: TenantScope, viewerId: string): Promise<EventActor | null> {
  const place = await findActorPlace(scope, viewerId);
  return place ? { kind: place.kind, id: place.id } : null;
}

export async function projectRoomView(
  scope: TenantScope,
  viewerId: string,
  projectId: string,
): Promise<ProjectRoomView | null> {
  const project = await findVisibleProject(scope, viewerId, projectId);
  if (!project) return null;
  const viewer = await viewerActor(scope, viewerId);
  const at = [projectLocation(project.id)];
  const may = async (permission: string) =>
    viewer !== null && (await actorMay(scope, viewer, permission, at)).allowed;
  const participants = await listParticipants(scope, project.id);
  const [goal] = await scope.tx
    .select({ title: goals.title })
    .from(goals)
    .where(and(eq(goals.tenantId, scope.tenantId), eq(goals.id, project.goalId)));
  const names = await namesOf(scope, [project.createdBy]);
  const open = project.state === 'active';
  return {
    ...(await summaryOf(scope, project, viewerId)),
    goalId: project.goalId,
    goalTitle: goal?.title ?? '',
    createdById: project.createdBy,
    createdByName: names.get(project.createdBy)?.displayName ?? '',
    agentReplyLimit: project.agentReplyLimit,
    agentStreak: project.agentStreak,
    // The lead first, then in the order they joined.
    participants: [
      ...participants.filter((person) => person.id === project.leadId),
      ...participants.filter((person) => person.id !== project.leadId),
    ].map((person) => ({
      id: person.id,
      displayName: person.displayName,
      kind: person.kind,
      roleTitle: person.roleTitle,
      lead: person.id === project.leadId,
    })),
    may: {
      post: open && (await may('project.post')),
      manage: await may('project.manage'),
      writeDocuments: open && (await may('document.write')),
      createTask: open && (await may('task.create')),
    },
  };
}

export async function projectMessagesView(
  scope: TenantScope,
  viewerId: string,
  projectId: string,
): Promise<ProjectMessageView[] | null> {
  const project = await findVisibleProject(scope, viewerId, projectId);
  if (!project) return null;
  const rows = await listRoomMessages(scope, project.id);
  const names = await namesOf(
    scope,
    rows.map((row) => row.authorId),
  );
  return rows.map((row) => ({
    id: row.id,
    authorId: row.authorId,
    authorName: names.get(row.authorId)?.displayName ?? '',
    authorKind: row.authorKind,
    body: row.body,
    mentions: row.mentions,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function projectBoardView(
  scope: TenantScope,
  viewerId: string,
  projectId: string,
): Promise<ProjectBoardView | null> {
  const project = await findVisibleProject(scope, viewerId, projectId);
  if (!project) return null;
  const rows = await scope.tx
    .select({
      id: tasks.id,
      title: tasks.title,
      state: tasks.state,
      assigneeId: tasks.assigneeId,
    })
    .from(tasks)
    .where(and(eq(tasks.tenantId, scope.tenantId), eq(tasks.projectId, project.id)))
    .orderBy(tasks.createdSeq);
  // An agent whose run waits for a human decision on this task: "waiting for approval".
  const waiting = new Set(
    rows.length === 0
      ? []
      : (
          await scope.tx
            .select({ taskId: agentRuns.taskId })
            .from(agentRuns)
            .where(
              and(
                eq(agentRuns.tenantId, scope.tenantId),
                eq(agentRuns.endReason, 'waiting_approval'),
                inArray(
                  agentRuns.taskId,
                  rows.map((row) => row.id),
                ),
              ),
            )
        ).flatMap((row) => (row.taskId ? [row.taskId] : [])),
  );
  const pendingRequests = new Set(
    (
      await scope.tx
        .select({ requesterId: approvals.requesterId })
        .from(approvals)
        .where(and(eq(approvals.tenantId, scope.tenantId), eq(approvals.state, 'pending')))
    ).map((row) => row.requesterId),
  );
  const names = await namesOf(
    scope,
    rows.flatMap((row) => (row.assigneeId ? [row.assigneeId] : [])),
  );
  const columns = Object.fromEntries(
    BOARD_COLUMNS.map((column) => [column, [] as BoardCardView[]]),
  ) as Record<BoardColumn, BoardCardView[]>;
  for (const row of rows) {
    const awaiting =
      waiting.has(row.id) && row.assigneeId !== null && pendingRequests.has(row.assigneeId);
    const column = boardColumnOf(row.state, awaiting);
    if (!column) continue;
    const assignee = row.assigneeId ? names.get(row.assigneeId) : undefined;
    columns[column].push({
      id: row.id,
      title: row.title,
      state: row.state,
      assigneeId: row.assigneeId,
      assigneeName: assignee?.displayName ?? null,
      assigneeKind: assignee?.kind ?? null,
    });
  }
  return { columns };
}

export async function projectDocumentsView(
  scope: TenantScope,
  viewerId: string,
  projectId: string,
  typesDir?: string,
): Promise<DocumentSummaryView[] | null> {
  const project = await findVisibleProject(scope, viewerId, projectId);
  if (!project) return null;
  return listDocumentSummaries(scope, project.id, (await loadDocumentTypes(typesDir)).types);
}

export async function documentDetailView(
  scope: TenantScope,
  viewerId: string,
  documentId: string,
  typesDir?: string,
): Promise<DocumentDetailView | null> {
  const document = await findDocument(scope, documentId);
  if (!document) return null;
  const project = await findVisibleProject(scope, viewerId, document.projectId);
  if (!project) return null;
  const types = (await loadDocumentTypes(typesDir)).types;
  const names = await namesOf(scope, [document.createdBy]);
  const [summary] = await summaries(
    scope,
    [{ ...document, createdByName: names.get(document.createdBy)?.displayName ?? '' }],
    types,
  );
  const viewer = await viewerActor(scope, viewerId);
  const write =
    viewer !== null &&
    project.state === 'active' &&
    (await actorMay(scope, viewer, 'document.write', [projectLocation(project.id)])).allowed;
  return {
    ...summary!,
    type: types.find((type) => type.code === document.typeCode) ?? null,
    versions: await listVersions(scope, document.id),
    may: { write },
    approvedByTopHerself:
      document.approvedVersion !== null && (await approvedByTopHerself(scope, document.id)),
  };
}

/** Whether the last approval of the document was the top's own (event payload). */
async function approvedByTopHerself(scope: TenantScope, documentId: string): Promise<boolean> {
  const [last] = await scope.tx
    .select({ payload: events.payload })
    .from(events)
    .where(
      and(
        eq(events.tenantId, scope.tenantId),
        eq(events.name, 'document.approved'),
        eq(events.subjectType, 'document'),
        eq(events.subjectId, documentId),
      ),
    )
    .orderBy(desc(events.seq))
    .limit(1);
  return last?.payload.selfApprovedByTop === true;
}

export async function documentVersionView(
  scope: TenantScope,
  viewerId: string,
  documentId: string,
  number: number,
): Promise<DocumentVersionView | null> {
  const document = await findDocument(scope, documentId);
  if (!document) return null;
  if (!(await findVisibleProject(scope, viewerId, document.projectId))) return null;
  const version = await findVersion(scope, document.id, number);
  if (!version) return null;
  const names = await namesOf(scope, [version.authorId]);
  return {
    documentId: document.id,
    version: version.version,
    contentHash: version.contentHash,
    authorId: version.authorId,
    authorName: names.get(version.authorId)?.displayName ?? '',
    authorKind: version.authorKind,
    createdAt: version.createdAt.toISOString(),
    fields: version.fields,
  };
}
