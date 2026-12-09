import { and, desc, eq, inArray } from 'drizzle-orm';
import type {
  AnomalyListView,
  ClassificationView,
  MailboxView,
  MailItemView,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, anomalies, tasks, projects } from '../db/schema.ts';
import {
  classificationsOf,
  listCategories,
  listMailGroups,
  mailboxRows,
  memberGroupIds,
} from './inbox-repository.ts';

/** The mailbox of the viewer (Task_14): own messages and those of its collective addresses. */
export async function mailboxView(
  scope: TenantScope,
  viewerId: string,
  permissions: MailboxView['permissions'],
): Promise<MailboxView> {
  const groups = await listMailGroups(scope);
  const member = await memberGroupIds(scope, viewerId);
  const rows = await mailboxRows(scope, viewerId, member);
  const people = await scope.tx
    .select({ id: actors.id, displayName: actors.displayName, email: actors.email })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));
  const byId = new Map(people.map((person) => [person.id, person]));
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const classified = await classificationsOf(
    scope,
    rows.filter((row) => row.groupId !== null).map((row) => row.id),
  );
  const categories = await listCategories(scope);

  const items: MailItemView[] = rows.map((row) => {
    const sender = row.senderId ? byId.get(row.senderId) : undefined;
    const recipient = row.recipientId ? byId.get(row.recipientId) : undefined;
    const group = row.groupId ? groupById.get(row.groupId) : undefined;
    let classification: ClassificationView | null = null;
    if (group) {
      const stored = classified.get(row.id);
      if (!stored) classification = { status: 'pending' };
      else if (stored.status === 'classified') {
        classification = {
          status: 'classified',
          categoryCode: stored.categoryCode!,
          categoryName:
            categories.find(
              (category) => category.groupId === group.id && category.code === stored.categoryCode,
            )?.name ?? null,
          reason: stored.reason,
          fields: stored.fields,
          model: stored.model,
          taskId: stored.taskId,
        };
      } else {
        classification = {
          status: 'fallback',
          fallbackReason: stored.fallbackReason!,
          taskId: stored.taskId,
        };
      }
    }
    return {
      id: row.id,
      origin: row.origin,
      from: {
        actorId: row.senderId,
        name: sender?.displayName ?? null,
        address: sender?.email ?? row.senderAddress,
      },
      to: {
        actorId: row.recipientId,
        groupId: row.groupId,
        name: group?.name ?? recipient?.displayName ?? '',
        address: group?.email ?? recipient?.email ?? '',
      },
      direction: row.senderId === viewerId ? 'out' : 'in',
      body: row.body,
      sentAt: row.sentAt.toISOString(),
      taskId: row.taskId,
      classification,
    };
  });
  return {
    address: byId.get(viewerId)?.email ?? '',
    items,
    groups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      email: group.email,
      orgUnitId: group.orgUnitId,
      member: member.has(group.id),
    })),
    permissions,
  };
}

/** Anomalies reported to the viewer, newest first. Nobody sees those of others. */
export async function anomalyListView(
  scope: TenantScope,
  viewerId: string,
): Promise<AnomalyListView> {
  const rows = await scope.tx
    .select()
    .from(anomalies)
    .where(and(eq(anomalies.tenantId, scope.tenantId), eq(anomalies.recipientId, viewerId)))
    .orderBy(desc(anomalies.createdSeq))
    .limit(100);
  const agentIds = [...new Set(rows.flatMap((row) => (row.agentId ? [row.agentId] : [])))];
  const taskIds = [...new Set(rows.flatMap((row) => (row.taskId ? [row.taskId] : [])))];
  const names =
    agentIds.length > 0
      ? await scope.tx
          .select({ id: actors.id, displayName: actors.displayName })
          .from(actors)
          .where(and(eq(actors.tenantId, scope.tenantId), inArray(actors.id, agentIds)))
      : [];
  const titles =
    taskIds.length > 0
      ? await scope.tx
          .select({ id: tasks.id, title: tasks.title })
          .from(tasks)
          .where(and(eq(tasks.tenantId, scope.tenantId), inArray(tasks.id, taskIds)))
      : [];
  const projectIds = [...new Set(rows.flatMap((row) => (row.projectId ? [row.projectId] : [])))];
  const projectNames =
    projectIds.length > 0
      ? await scope.tx
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(and(eq(projects.tenantId, scope.tenantId), inArray(projects.id, projectIds)))
      : [];
  return {
    items: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      agentId: row.agentId,
      agentName: names.find((name) => name.id === row.agentId)?.displayName ?? null,
      taskId: row.taskId,
      taskTitle: titles.find((task) => task.id === row.taskId)?.title ?? null,
      runId: row.runId,
      projectId: row.projectId,
      projectName: projectNames.find((project) => project.id === row.projectId)?.name ?? null,
      figures: row.figures as Record<string, number | string>,
      detectedAt: row.detectedAt.toISOString(),
    })),
  };
}
