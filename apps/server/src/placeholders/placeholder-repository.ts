import { and, asc, eq } from 'drizzle-orm';
import type { PlaceholderEntry } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { placeholderEntries } from '../db/schema.ts';

/**
 * The placeholder table of a conversation (Task_10). Read under row level
 * security; written only by the system action `placeholder_map.extend`. The
 * plain text in it never goes into an event, a transcript or a model call.
 */
export async function loadPlaceholderTable(
  scope: TenantScope,
  conversationId: string,
): Promise<PlaceholderEntry[]> {
  const rows = await scope.tx
    .select({
      placeholder: placeholderEntries.placeholder,
      kind: placeholderEntries.kind,
      key: placeholderEntries.entityKey,
      value: placeholderEntries.value,
    })
    .from(placeholderEntries)
    .where(
      and(
        eq(placeholderEntries.tenantId, scope.tenantId),
        eq(placeholderEntries.conversationId, conversationId),
      ),
    )
    .orderBy(asc(placeholderEntries.createdAt), asc(placeholderEntries.placeholder));
  return rows;
}
