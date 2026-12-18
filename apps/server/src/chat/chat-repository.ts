import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import type {
  ChatEntryView,
  ChatMessageView,
  ChatPartnerView,
  ChatProposalView,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, chatEntries, messages, type StoredChatProposal } from '../db/schema.ts';

/**
 * Reads of the chat (Task_13). A chat history is private: every read names the
 * owner, and nobody reads another's questions and answers.
 */

export type ChatEntryRow = typeof chatEntries.$inferSelect;

export async function findOwnEntry(
  scope: TenantScope,
  ownerId: string,
  id: string,
  options: { lock?: boolean } = {},
): Promise<ChatEntryRow | null> {
  const query = scope.tx
    .select()
    .from(chatEntries)
    .where(
      and(
        eq(chatEntries.tenantId, scope.tenantId),
        eq(chatEntries.ownerId, ownerId),
        eq(chatEntries.id, id),
      ),
    );
  const [row] = options.lock ? await query.for('update') : await query;
  return row ?? null;
}

/** The latest entries of the asker, oldest first (at most `limit`). */
export async function listOwnEntries(
  scope: TenantScope,
  ownerId: string,
  limit = 100,
): Promise<ChatEntryRow[]> {
  const rows = await scope.tx
    .select()
    .from(chatEntries)
    .where(and(eq(chatEntries.tenantId, scope.tenantId), eq(chatEntries.ownerId, ownerId)))
    .orderBy(desc(chatEntries.createdSeq))
    .limit(limit);
  return rows.reverse();
}

export function partnerOf(row: typeof actors.$inferSelect): ChatPartnerView {
  return { id: row.id, kind: row.kind, displayName: row.displayName, roleTitle: row.roleTitle };
}

export async function findPartner(scope: TenantScope, id: string): Promise<ChatPartnerView | null> {
  const [row] = await scope.tx
    .select()
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, id)));
  return row ? partnerOf(row) : null;
}

export async function listPartners(scope: TenantScope, ownId: string): Promise<ChatPartnerView[]> {
  const rows = await scope.tx
    .select()
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.status, 'active')))
    .orderBy(asc(actors.displayName));
  return rows.filter((row) => row.id !== ownId).map(partnerOf);
}

export function proposalView(
  proposal: StoredChatProposal | null,
  names: Map<string, string>,
): ChatProposalView | null {
  if (!proposal) return null;
  return {
    action: proposal.action,
    title: proposal.title,
    description: proposal.description,
    assignee: proposal.assigneeId
      ? { id: proposal.assigneeId, displayName: names.get(proposal.assigneeId) ?? '' }
      : null,
    state: proposal.state,
    taskId: proposal.taskId,
    productKind: proposal.productKind ?? null,
    ventureId: proposal.ventureId ?? null,
  };
}

export async function entryViews(
  scope: TenantScope,
  rows: ChatEntryRow[],
): Promise<ChatEntryView[]> {
  const ids = rows.flatMap((row) => (row.proposal?.assigneeId ? [row.proposal.assigneeId] : []));
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const found = await scope.tx
      .select({ id: actors.id, name: actors.displayName })
      .from(actors)
      .where(and(eq(actors.tenantId, scope.tenantId), inArray(actors.id, ids)));
    for (const row of found) names.set(row.id, row.name);
  }
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    at: row.createdAt.toISOString(),
    body: row.body,
    status: row.status,
    segments: row.segments,
    sources: row.sources,
    proposal: proposalView(row.proposal, names),
  }));
}

type MessageRow = typeof messages.$inferSelect;

/** Messages between the viewer and one partner (both directions), oldest first. */
export async function messagesBetween(
  scope: TenantScope,
  viewerId: string,
  partnerId: string,
  limit = 100,
): Promise<MessageRow[]> {
  const rows = await scope.tx
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.tenantId, scope.tenantId),
        or(
          and(eq(messages.senderId, viewerId), eq(messages.recipientId, partnerId)),
          and(eq(messages.senderId, partnerId), eq(messages.recipientId, viewerId)),
        ),
      ),
    )
    .orderBy(desc(messages.createdSeq))
    .limit(limit);
  return rows.reverse();
}

/** Every message the viewer sent or received, newest first (for the list of conversations). */
export async function ownMessages(
  scope: TenantScope,
  viewerId: string,
  limit = 500,
): Promise<MessageRow[]> {
  return scope.tx
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.tenantId, scope.tenantId),
        or(eq(messages.senderId, viewerId), eq(messages.recipientId, viewerId)),
      ),
    )
    .orderBy(desc(messages.createdSeq))
    .limit(limit);
}

export function messageView(
  row: MessageRow,
  viewerId: string,
  kinds: Map<string, 'human' | 'agent'>,
): ChatMessageView {
  return {
    id: row.id,
    fromMe: row.senderId === viewerId,
    senderKind: row.senderId ? (kinds.get(row.senderId) ?? 'human') : 'system',
    body: row.body,
    at: row.sentAt.toISOString(),
  };
}
