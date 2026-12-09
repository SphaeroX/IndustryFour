import { sql } from 'drizzle-orm';
import {
  assignPlaceholders,
  PLACEHOLDER_KINDS,
  type PlaceholderEntry,
  type PlaceholderRequest,
} from '@industryfour/core';
import { defineAction, InvalidInputError, type InputSchema } from '../../actions/catalog.ts';
import { placeholderEntries } from '../../db/schema.ts';
import { loadPlaceholderTable } from '../placeholder-repository.ts';

export interface ExtendPlaceholderMapInput {
  conversationId: string;
  requests: PlaceholderRequest[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Built by the placeholder filter of the server; the check only guards against mistakes. */
const extendSchema: InputSchema<ExtendPlaceholderMapInput> = {
  parse(raw) {
    const value = raw as ExtendPlaceholderMapInput;
    const ok =
      typeof raw === 'object' &&
      raw !== null &&
      typeof value.conversationId === 'string' &&
      UUID.test(value.conversationId) &&
      Array.isArray(value.requests) &&
      value.requests.every(
        (request) =>
          (PLACEHOLDER_KINDS as readonly string[]).includes(request.kind) &&
          typeof request.key === 'string' &&
          typeof request.value === 'string',
      );
    return ok ? { ok: true, value } : { ok: false, errors: { conversationId: 'invalid_format' } };
  },
  toJsonSchema: () => ({
    type: 'object',
    description: 'Built by the placeholder filter of the server; not for agents.',
  }),
  // The values are the protected plain text: never shown, never logged.
  sensitiveFields: () => ['requests'],
};

/**
 * System action "Platzhalter vergeben" (Task_10), run only by the placeholder
 * filter of the model layer: gives new protected items of a conversation their
 * placeholder. Under a lock per conversation, so parallel calls never give two
 * placeholders to one item or one placeholder to two. The event holds only
 * counts per kind, never the plain text or the placeholder table.
 */
export const extendPlaceholderMapAction = defineAction({
  name: 'placeholder_map.extend',
  description: 'Gives new protected items of a conversation their placeholder (model layer only).',
  input: extendSchema,
  permission: 'placeholder_map.extend',
  events: ['placeholder_map.extended'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input): Promise<PlaceholderEntry[]> {
    const lockKey = `${ctx.scope.tenantId}:${input.conversationId}`;
    await ctx.scope.tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
    const table = await loadPlaceholderTable(ctx.scope, input.conversationId);
    const { table: next, added } = assignPlaceholders(table, input.requests);
    // Another call of the conversation was quicker: nothing to add, nothing to record.
    if (added.length === 0) throw new InvalidInputError({ requests: 'taken' });
    const now = ctx.clock.now();
    await ctx.scope.tx.insert(placeholderEntries).values(
      added.map((entry) => ({
        tenantId: ctx.scope.tenantId,
        conversationId: input.conversationId,
        placeholder: entry.placeholder,
        kind: entry.kind,
        entityKey: entry.key,
        value: entry.value,
        dataClass: 'strictly_confidential' as const,
        createdAt: now,
      })),
    );
    const kinds: Record<string, number> = {};
    for (const entry of added) kinds[entry.kind] = (kinds[entry.kind] ?? 0) + 1;
    await ctx.record({
      subject: { type: 'placeholder_map', id: input.conversationId },
      dataClass: 'internal',
      payload: { added: added.length, kinds },
    });
    return next;
  },
});
