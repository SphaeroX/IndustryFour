import { and, asc, desc, eq, gt, gte, inArray, isNotNull, or } from 'drizzle-orm';
import {
  checkPermission,
  commissionState,
  effectivePaths,
  mayCommission,
  type CommissionEntryView,
  type CommissionPathView,
  type Commissioner,
  type CommissionsView,
  type EventActor,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, approvals, commissionPaths, messages, tasks } from '../db/schema.ts';
import { listRoles, loadHolder } from '../permissions/permission-repository.ts';
import { placeTree } from '../projects/project-repository.ts';

/** Read side of commission paths (Task_36). Writes happen only in ./actions. */

export async function listCommissionPaths(scope: TenantScope): Promise<CommissionPathView[]> {
  const rows = await scope.tx
    .select()
    .from(commissionPaths)
    .where(eq(commissionPaths.tenantId, scope.tenantId))
    .orderBy(asc(commissionPaths.createdAt), asc(commissionPaths.id));
  return rows.map((row) => ({
    id: row.id,
    fromRoleId: row.fromRoleId,
    fromActorId: row.fromActorId,
    toRoleId: row.toRoleId,
  }));
}

/** The person with role and CEO mark; null for an unknown or inactive actor. */
export async function commissionerOf(
  scope: TenantScope,
  actorId: string,
): Promise<(Commissioner & { kind: 'human' | 'agent' }) | null> {
  const [row] = await scope.tx
    .select({ id: actors.id, kind: actors.kind, roleId: actors.roleId, status: actors.status })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, actorId)));
  if (!row || row.status !== 'active') return null;
  const roles = await listRoles(scope);
  const isCeo = roles.some((role) => role.id === row.roleId && role.isCeo);
  return { id: row.id, kind: row.kind, roleId: row.roleId, isCeo };
}

/**
 * The check of the central permission check (`rightsAuthorizer`): with a target
 * role, whether a path leads there; without one (`check()`), whether the actor
 * may commission anybody at all (an agent without a path can run nothing).
 */
export async function commissionAllowed(
  scope: TenantScope,
  actor: EventActor,
  toRoleId: string | null,
): Promise<boolean> {
  if (actor.kind === 'system') return false;
  const who = await commissionerOf(scope, actor.id);
  if (!who) return false;
  const paths = await listCommissionPaths(scope);
  if (toRoleId === null) return who.isCeo || effectivePaths(paths, who).length > 0;
  return mayCommission(paths, who, toRoleId);
}

/** The role of an actor (null: none, or unknown). */
export async function roleOfActor(scope: TenantScope, actorId: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(actorId)) return null;
  const [row] = await scope.tx
    .select({ roleId: actors.roleId })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, actorId.toLowerCase())));
  return row?.roleId ?? null;
}

const RECENT_LIMIT = 8;

/**
 * GET /api/commissions: every path (like the roles, readable for everybody
 * logged in) and, for a role, the latest tasks and messages given along a path
 * to it or by its holders. Who manages roles sees them all, everybody else
 * only those they gave or got; the text of a message only those involved.
 */
export async function commissionsView(
  scope: TenantScope,
  viewerId: string,
  roleId: string | null,
): Promise<CommissionsView> {
  const paths = await listCommissionPaths(scope);
  const viewer = await loadHolder(scope, { kind: 'human', id: viewerId });
  const units = await placeTree(scope);
  const mayManage =
    !!viewer && checkPermission(viewer, 'role.manage', [{ type: 'tenant' }], units).allowed;
  if (!roleId || !/^[0-9a-f-]{36}$/i.test(roleId)) return { paths, recent: [], mayManage };

  const holders = (
    await scope.tx
      .select({ id: actors.id })
      .from(actors)
      .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.roleId, roleId)))
  ).map((row) => row.id);
  const byHolders = (column: typeof tasks.creatorId | typeof messages.senderId) =>
    holders.length > 0 ? [inArray(column, holders)] : [];

  const taskRows = await scope.tx
    .select({
      id: tasks.id,
      title: tasks.title,
      creatorId: tasks.creatorId,
      assigneeId: tasks.assigneeId,
      toRoleId: tasks.commissionRoleId,
      state: tasks.state,
      createdAt: tasks.createdAt,
    })
    .from(tasks)
    .where(
      and(
        eq(tasks.tenantId, scope.tenantId),
        isNotNull(tasks.commissionRoleId),
        or(eq(tasks.commissionRoleId, roleId), ...byHolders(tasks.creatorId)),
      ),
    )
    .orderBy(desc(tasks.createdSeq))
    .limit(RECENT_LIMIT);
  const messageRows = await scope.tx
    .select({
      id: messages.id,
      body: messages.body,
      senderId: messages.senderId,
      recipientId: messages.recipientId,
      toRoleId: messages.commissionRoleId,
      sentAt: messages.sentAt,
    })
    .from(messages)
    .where(
      and(
        eq(messages.tenantId, scope.tenantId),
        isNotNull(messages.commissionRoleId),
        or(eq(messages.commissionRoleId, roleId), ...byHolders(messages.senderId)),
      ),
    )
    .orderBy(desc(messages.createdSeq))
    .limit(RECENT_LIMIT);

  const entries: CommissionEntryView[] = [];
  for (const row of taskRows) {
    const involved = row.creatorId === viewerId || row.assigneeId === viewerId;
    if (!mayManage && !involved) continue;
    entries.push({
      kind: 'task',
      id: row.id,
      title: row.title,
      fromId: row.creatorId,
      toId: row.assigneeId,
      toRoleId: row.toRoleId!,
      at: row.createdAt.toISOString(),
      state: commissionState({
        kind: 'task',
        state: row.state,
        waitingApproval:
          row.assigneeId !== null && (await waitsForApproval(scope, row.assigneeId, row.createdAt)),
      }),
    });
  }
  for (const row of messageRows) {
    const involved = row.senderId === viewerId || row.recipientId === viewerId;
    if (!mayManage && !involved) continue;
    entries.push({
      kind: 'message',
      id: row.id,
      title: involved ? firstLine(row.body) : null,
      fromId: row.senderId,
      toId: row.recipientId,
      toRoleId: row.toRoleId!,
      at: row.sentAt.toISOString(),
      state: commissionState({
        kind: 'message',
        answered: await answered(scope, row.senderId, row.recipientId, row.sentAt),
      }),
    });
  }
  entries.sort((a, b) => b.at.localeCompare(a.at));
  return { paths, recent: entries.slice(0, RECENT_LIMIT), mayManage };
}

/** The assignee filed a request since the task came, which still waits for a human. */
async function waitsForApproval(scope: TenantScope, assigneeId: string, since: Date) {
  const [row] = await scope.tx
    .select({ id: approvals.id })
    .from(approvals)
    .where(
      and(
        eq(approvals.tenantId, scope.tenantId),
        eq(approvals.requesterId, assigneeId),
        inArray(approvals.state, ['pending', 'revision_requested']),
        gte(approvals.createdAt, since),
      ),
    )
    .limit(1);
  return !!row;
}

/** The recipient wrote back to the sender after the message. */
async function answered(
  scope: TenantScope,
  senderId: string | null,
  recipientId: string | null,
  sentAt: Date,
) {
  if (!senderId || !recipientId) return false;
  const [row] = await scope.tx
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.tenantId, scope.tenantId),
        eq(messages.senderId, recipientId),
        eq(messages.recipientId, senderId),
        gt(messages.sentAt, sentAt),
      ),
    )
    .limit(1);
  return !!row;
}

function firstLine(body: string): string {
  const line = body.split('\n')[0]!.trim();
  return line.length > 80 ? `${line.slice(0, 79)}…` : line;
}
