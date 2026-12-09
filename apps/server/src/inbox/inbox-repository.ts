import { and, asc, desc, eq, inArray, isNotNull, or } from 'drizzle-orm';
import {
  DECISION_SETTINGS_DEFAULTS,
  isUnitWithin,
  type DecisionSettings,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import {
  actors,
  decisionSettings,
  mailGroups,
  messageCategories,
  messageClassifications,
  messages,
  tenants,
} from '../db/schema.ts';
import { listUnitNodes } from '../permissions/permission-repository.ts';

/** Repository of the mailbox (Task_14). Reads only; writing goes through actions. */

export type MailGroupRow = typeof mailGroups.$inferSelect;
export type MessageCategoryRow = typeof messageCategories.$inferSelect;
export type ClassificationRow = typeof messageClassifications.$inferSelect;

export async function mailDomainOf(scope: TenantScope): Promise<string> {
  const [row] = await scope.tx
    .select({ mailDomain: tenants.mailDomain })
    .from(tenants)
    .where(eq(tenants.id, scope.tenantId));
  if (!row) throw new Error('Tenant of the scope not found');
  return row.mailDomain;
}

export async function listMailGroups(scope: TenantScope): Promise<MailGroupRow[]> {
  return scope.tx
    .select()
    .from(mailGroups)
    .where(eq(mailGroups.tenantId, scope.tenantId))
    .orderBy(asc(mailGroups.createdSeq));
}

export async function findMailGroup(scope: TenantScope, id: string): Promise<MailGroupRow | null> {
  const [row] = await scope.tx
    .select()
    .from(mailGroups)
    .where(and(eq(mailGroups.tenantId, scope.tenantId), eq(mailGroups.id, id)));
  return row ?? null;
}

/** Every address in use in the company: actors (deactivated included) and collective addresses. */
export async function groupAddresses(scope: TenantScope): Promise<Set<string>> {
  const rows = await scope.tx
    .select({ email: mailGroups.email })
    .from(mailGroups)
    .where(eq(mailGroups.tenantId, scope.tenantId));
  return new Set(rows.map((row) => row.email));
}

/** Who an address belongs to: an actor or a collective address of the company. */
export async function resolveAddress(
  scope: TenantScope,
  address: string,
): Promise<
  | { kind: 'actor'; id: string; actorKind: 'human' | 'agent'; active: boolean }
  | { kind: 'group'; group: MailGroupRow }
  | null
> {
  const email = address.trim().toLowerCase();
  const [actor] = await scope.tx
    .select({ id: actors.id, kind: actors.kind, status: actors.status })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.email, email)));
  if (actor) {
    return {
      kind: 'actor',
      id: actor.id,
      actorKind: actor.kind,
      active: actor.status === 'active',
    };
  }
  const [group] = await scope.tx
    .select()
    .from(mailGroups)
    .where(and(eq(mailGroups.tenantId, scope.tenantId), eq(mailGroups.email, email)));
  return group ? { kind: 'group', group } : null;
}

export async function listCategories(
  scope: TenantScope,
  groupId?: string,
): Promise<MessageCategoryRow[]> {
  return scope.tx
    .select()
    .from(messageCategories)
    .where(
      and(
        eq(messageCategories.tenantId, scope.tenantId),
        groupId ? eq(messageCategories.groupId, groupId) : undefined,
      ),
    )
    .orderBy(asc(messageCategories.createdSeq));
}

/**
 * Collective addresses an actor reads: those of its org unit and of the units
 * above it (the unit of the address contains the actor's unit).
 */
export async function memberGroupIds(scope: TenantScope, actorId: string): Promise<Set<string>> {
  const [actor] = await scope.tx
    .select({ orgUnitId: actors.orgUnitId, status: actors.status })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, actorId)));
  if (!actor?.orgUnitId || actor.status !== 'active') return new Set();
  const units = await listUnitNodes(scope);
  const groups = await listMailGroups(scope);
  return new Set(
    groups
      .filter((group) => isUnitWithin(units, group.orgUnitId, actor.orgUnitId!))
      .map((group) => group.id),
  );
}

export type MessageRow = typeof messages.$inferSelect;

export async function findMessage(scope: TenantScope, id: string): Promise<MessageRow | null> {
  const [row] = await scope.tx
    .select()
    .from(messages)
    .where(and(eq(messages.tenantId, scope.tenantId), eq(messages.id, id)));
  return row ?? null;
}

/** Messages attached to a task (the original of a classified message). */
export async function messagesOfTask(scope: TenantScope, taskId: string): Promise<MessageRow[]> {
  return scope.tx
    .select()
    .from(messages)
    .where(and(eq(messages.tenantId, scope.tenantId), eq(messages.taskId, taskId)))
    .orderBy(asc(messages.createdSeq));
}

/**
 * The mailbox of an actor: what it sent, what came to it, and what came to a
 * collective address it reads. Nothing else; there is no permission to read
 * the mailbox of somebody else.
 */
export async function mailboxRows(
  scope: TenantScope,
  actorId: string,
  groupIds: ReadonlySet<string>,
  limit = 100,
): Promise<MessageRow[]> {
  return scope.tx
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.tenantId, scope.tenantId),
        or(
          eq(messages.recipientId, actorId),
          eq(messages.senderId, actorId),
          groupIds.size > 0 ? inArray(messages.groupId, [...groupIds]) : undefined,
        ),
      ),
    )
    .orderBy(desc(messages.createdSeq))
    .limit(limit);
}

export async function classificationsOf(
  scope: TenantScope,
  messageIds: string[],
): Promise<Map<string, ClassificationRow>> {
  if (messageIds.length === 0) return new Map();
  const rows = await scope.tx
    .select()
    .from(messageClassifications)
    .where(
      and(
        eq(messageClassifications.tenantId, scope.tenantId),
        inArray(messageClassifications.messageId, messageIds),
      ),
    );
  return new Map(rows.map((row) => [row.messageId, row]));
}

/** Messages to a collective address that are not routed yet, oldest first. */
export async function pendingGroupMessages(scope: TenantScope, limit = 20): Promise<MessageRow[]> {
  const rows = await scope.tx
    .select({ message: messages, classified: messageClassifications.messageId })
    .from(messages)
    .leftJoin(
      messageClassifications,
      and(
        eq(messageClassifications.tenantId, messages.tenantId),
        eq(messageClassifications.messageId, messages.id),
      ),
    )
    .where(and(eq(messages.tenantId, scope.tenantId), isNotNull(messages.groupId)))
    .orderBy(asc(messages.createdSeq));
  return rows
    .filter((row) => row.classified === null)
    .slice(0, limit)
    .map((row) => row.message);
}

export async function loadDecisionSettings(scope: TenantScope): Promise<DecisionSettings> {
  const [row] = await scope.tx
    .select()
    .from(decisionSettings)
    .where(eq(decisionSettings.tenantId, scope.tenantId));
  if (!row) return { ...DECISION_SETTINGS_DEFAULTS, riskActions: [] };
  return {
    toolLoopThreshold: row.toolLoopThreshold,
    burnFactor: row.burnFactor,
    burnMinimumMicros: row.burnMinimumMicros,
    handoffThreshold: row.handoffThreshold,
    riskActions: [...row.riskActions],
  };
}

/**
 * The next active human above an actor in the line (Task_14 assumption, like
 * the escalation of approvals); the top when there is none.
 */
export async function nextHumanAbove(scope: TenantScope, actorId: string): Promise<string | null> {
  const rows = await scope.tx
    .select({
      id: actors.id,
      kind: actors.kind,
      status: actors.status,
      supervisorId: actors.supervisorId,
    })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));
  const byId = new Map(rows.map((row) => [row.id, row]));
  let current = byId.get(actorId)?.supervisorId ?? null;
  for (let step = 0; current && step <= rows.length; step++) {
    const row = byId.get(current);
    if (!row) break;
    if (row.kind === 'human' && row.status === 'active') return row.id;
    current = row.supervisorId;
  }
  const [tenant] = await scope.tx
    .select({ masterActorId: tenants.masterActorId })
    .from(tenants)
    .where(eq(tenants.id, scope.tenantId));
  return tenant?.masterActorId ?? null;
}
