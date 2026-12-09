import { and, desc, eq } from 'drizzle-orm';
import type {
  ChatOverviewView,
  ChatPartnerView,
  DirectConversationView,
  KnowledgeConversationView,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { chatEntries } from '../db/schema.ts';
import {
  entryViews,
  findPartner,
  listOwnEntries,
  listPartners,
  messagesBetween,
  messageView,
  ownMessages,
} from './chat-repository.ts';

/** Views of the chat (Task_13); each one only of the logged-in actor's own chat. */

export async function knowledgeConversationView(
  scope: TenantScope,
  viewerId: string,
  canAsk: boolean,
): Promise<KnowledgeConversationView> {
  return { entries: await entryViews(scope, await listOwnEntries(scope, viewerId)), canAsk };
}

export async function directConversationView(
  scope: TenantScope,
  viewerId: string,
  partnerId: string,
  canSend: boolean,
): Promise<DirectConversationView | null> {
  if (partnerId === viewerId) return null;
  const partner = await findPartner(scope, partnerId);
  if (!partner) return null;
  const kinds = new Map([[partner.id, partner.kind]]);
  const rows = await messagesBetween(scope, viewerId, partnerId);
  return {
    partner,
    messages: rows.map((row) => messageView(row, viewerId, kinds)),
    canSend,
  };
}

export async function chatOverviewView(
  scope: TenantScope,
  viewerId: string,
  can: { canAsk: boolean; canSend: boolean },
): Promise<ChatOverviewView> {
  const [lastQuestion] = await scope.tx
    .select({ body: chatEntries.body, at: chatEntries.createdAt })
    .from(chatEntries)
    .where(
      and(
        eq(chatEntries.tenantId, scope.tenantId),
        eq(chatEntries.ownerId, viewerId),
        eq(chatEntries.role, 'question'),
      ),
    )
    .orderBy(desc(chatEntries.createdSeq))
    .limit(1);
  const partners = await listPartners(scope, viewerId);
  const byId = new Map<string, ChatPartnerView>(partners.map((partner) => [partner.id, partner]));
  const conversations: ChatOverviewView['conversations'] = [];
  const seen = new Set<string>();
  for (const row of await ownMessages(scope, viewerId)) {
    const otherId = row.senderId === viewerId ? row.recipientId : row.senderId;
    if (!otherId || otherId === viewerId || seen.has(otherId)) continue;
    seen.add(otherId);
    const partner = byId.get(otherId) ?? (await findPartner(scope, otherId));
    if (!partner) continue;
    conversations.push({
      partner,
      last: row.body,
      at: row.sentAt.toISOString(),
      fromMe: row.senderId === viewerId,
    });
  }
  return {
    ...can,
    knowledge: {
      last: lastQuestion?.body ?? null,
      at: lastQuestion ? lastQuestion.at.toISOString() : null,
    },
    conversations,
    partners,
  };
}
