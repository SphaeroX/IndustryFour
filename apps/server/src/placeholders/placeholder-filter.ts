import { and, eq } from 'drizzle-orm';
import {
  applyPlaceholders,
  createDetector,
  defusePlaceholders,
  restorePlaceholders,
  type AssistantPart,
  type Detection,
  type GlossaryEntry,
  type JsonValue,
  type ModelMessage,
  type PlaceholderEntry,
} from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import { withTenant, type Database, type TenantScope } from '../db/database.ts';
import { actors, tenants } from '../db/schema.ts';
import type { ConnectorCall } from '../models/connector.ts';
import { ModelFilterError, type ModelCallInfo, type ModelFilter } from '../models/model-layer.ts';
import { loadPlaceholderSettings } from '../models/model-settings-repository.ts';
import { loadPlaceholderTable } from './placeholder-repository.ts';

/**
 * The placeholder filter (Task_10, concept 5.7) on the `filters` hook of the
 * model layer. On the way out it replaces names, companies, amounts, numbers
 * and contact data by placeholders (`[KUNDE_1]`) in every text a model sees:
 * instructions, messages, tool results and the tool call inputs of earlier
 * turns. On the way back it puts the plain text into text parts and tool call
 * inputs. A placeholder the table does not know, or a damaged one, fails the
 * call (`bad_placeholder`): a guess could write a wrong name.
 *
 * The table lives in `placeholder_entries` (strictly confidential), per company
 * and conversation; it never goes into an event, a transcript or a model call.
 * It is a protective layer with known gaps (docs/research/Task_10-…), not a
 * promise: what the detection misses reaches the model in plain text.
 */

/** Master data the detection knows by name; later tasks add customers, suppliers, articles. */
export type GlossarySource = (scope: TenantScope) => Promise<GlossaryEntry[]>;

/** The company itself and its people (Task_10); agents carry no personal names. */
export const defaultGlossarySources: GlossarySource[] = [
  async (scope) => {
    const [tenant] = await scope.tx
      .select({ name: tenants.name })
      .from(tenants)
      .where(eq(tenants.id, scope.tenantId));
    return tenant ? [{ id: `tenant:${scope.tenantId}`, kind: 'FIRMA', name: tenant.name }] : [];
  },
  async (scope) => {
    const rows = await scope.tx
      .select({ id: actors.id, name: actors.displayName })
      .from(actors)
      .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.kind, 'human')));
    return rows.map((row) => ({ id: `actor:${row.id}`, kind: 'PERSON' as const, name: row.name }));
  },
];

export interface PlaceholderFilterOptions {
  db: Database;
  catalog: ActionCatalog;
  glossary?: GlossarySource[];
}

interface CallState {
  table: PlaceholderEntry[];
}

export function createPlaceholderFilter(options: PlaceholderFilterOptions): ModelFilter {
  const sources = options.glossary ?? defaultGlossarySources;
  // Carries the table from the way out to the way back of the same call.
  const calls = new WeakMap<ModelCallInfo, CallState>();

  async function prepare(info: ModelCallInfo, conversationId: string) {
    return withTenant(options.db, info.tenantId, async (scope) => {
      const enabled = (await loadPlaceholderSettings(scope))[info.connector];
      if (!enabled) return null;
      const glossary = (await Promise.all(sources.map((source) => source(scope)))).flat();
      return {
        detector: createDetector(glossary),
        table: await loadPlaceholderTable(scope, conversationId),
      };
    });
  }

  /** Gives new items their placeholder through the system action; returns the whole table. */
  async function extend(
    info: ModelCallInfo,
    conversationId: string,
    table: PlaceholderEntry[],
    detections: Detection[],
  ): Promise<PlaceholderEntry[]> {
    const known = new Set(table.map((entry) => entry.key));
    const requests = detections
      .filter((item) => !known.has(item.key))
      .map(({ kind, key, value }) => ({ kind, key, value }));
    if (requests.length === 0) return table;
    const outcome = await options.catalog.run(
      options.db,
      info.tenantId,
      { actor: { kind: 'system' } },
      'placeholder_map.extend',
      { conversationId, requests },
    );
    if (outcome.status === 'done') return outcome.result as PlaceholderEntry[];
    // Another call of the conversation gave them first: read its table.
    const reloaded = await withTenant(options.db, info.tenantId, (scope) =>
      loadPlaceholderTable(scope, conversationId),
    );
    if (requests.every((request) => reloaded.some((entry) => entry.key === request.key))) {
      return reloaded;
    }
    throw new Error(`placeholder map not extended: ${outcome.status}`);
  }

  return {
    async outbound(call, info) {
      const conversationId = info.request.conversationId ?? info.callId;
      const prepared = await prepare(info, conversationId);
      if (!prepared) return call;
      const { detector } = prepared;

      // Collect every text first, so one action gives all new placeholders.
      const texts: { safe: string; found: Detection[] }[] = [];
      const take = (text: string) => {
        const safe = defusePlaceholders(text);
        texts.push({ safe, found: detector.detect(safe) });
        return texts.length - 1;
      };
      const plan = planCall(call, take);
      const detections = texts.flatMap((text) => text.found);
      const table = await extend(info, conversationId, prepared.table, detections);
      calls.set(info, { table });
      const replaced = texts.map((text) => applyPlaceholders(text.safe, text.found, table));
      return plan((index) => replaced[index]!);
    },

    async inbound(content, info) {
      const state = calls.get(info);
      if (!state) return content;
      return content.map((part) => restorePart(part, state.table));
    },
  };
}

/**
 * Walks the call once to register its texts (`take` returns an index) and
 * gives back a builder that puts the replaced texts in the same places.
 * Provider blocks and tool descriptions stay as they are.
 */
function planCall(
  call: ConnectorCall,
  take: (text: string) => number,
): (replaced: (index: number) => string) => ConnectorCall {
  const system = take(call.system);
  const messages = call.messages.map((message) => planMessage(message, take));
  return (replaced) => ({
    ...call,
    system: replaced(system),
    messages: messages.map((build) => build(replaced)),
  });
}

type Build<T> = (replaced: (index: number) => string) => T;

function planMessage(message: ModelMessage, take: (text: string) => number): Build<ModelMessage> {
  if (message.role === 'user') {
    const parts = message.content.map((part) => {
      if (part.type === 'text') {
        const index = take(part.text);
        return (replaced: (index: number) => string) => ({ ...part, text: replaced(index) });
      }
      const index = take(part.content);
      return (replaced: (index: number) => string) => ({ ...part, content: replaced(index) });
    });
    return (replaced) => ({ role: 'user', content: parts.map((build) => build(replaced)) });
  }
  const parts = message.content.map((part): Build<AssistantPart> => {
    if (part.type === 'text') {
      const index = take(part.text);
      return (replaced) => ({ ...part, text: replaced(index) });
    }
    if (part.type === 'tool_call') {
      const input = planJson(part.input, take);
      return (replaced) => ({ ...part, input: input(replaced) as typeof part.input });
    }
    return () => part;
  });
  return (replaced) => ({ role: 'assistant', content: parts.map((build) => build(replaced)) });
}

function planJson(value: JsonValue, take: (text: string) => number): Build<JsonValue> {
  if (typeof value === 'string') {
    const index = take(value);
    return (replaced) => replaced(index);
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => planJson(item, take));
    return (replaced) => items.map((build) => build(replaced));
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).map(
      ([key, item]) => [key, planJson(item as JsonValue, take)] as const,
    );
    return (replaced) => Object.fromEntries(entries.map(([key, build]) => [key, build(replaced)]));
  }
  return () => value;
}

function restoreText(text: string, table: readonly PlaceholderEntry[]): string {
  const result = restorePlaceholders(text, table);
  if (!result.ok) throw new ModelFilterError('bad_placeholder');
  return result.text;
}

function restoreJson(value: JsonValue, table: readonly PlaceholderEntry[]): JsonValue {
  if (typeof value === 'string') return restoreText(value, table);
  if (Array.isArray(value)) return value.map((item) => restoreJson(item, table));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, restoreJson(item as JsonValue, table)]),
    );
  }
  return value;
}

function restorePart(part: AssistantPart, table: readonly PlaceholderEntry[]): AssistantPart {
  if (part.type === 'text') return { ...part, text: restoreText(part.text, table) };
  if (part.type === 'tool_call') {
    return { ...part, input: restoreJson(part.input, table) as typeof part.input };
  }
  return part;
}
