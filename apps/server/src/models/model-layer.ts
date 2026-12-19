import { randomUUID } from 'node:crypto';
import {
  addTokenUsage,
  chooseModel,
  NO_TOKEN_USAGE,
  MODEL_CONNECTORS,
  RETRYABLE_MODEL_ERRORS,
  requestDataClass,
  type AssistantPart,
  type ConnectorStatus,
  type DataClass,
  type JsonObject,
  type ModelConnectorKind,
  type ModelError,
  type ModelRequest,
  type ModelResult,
  type TokenUsage,
  type ToolCallPart,
} from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import { withTenant, type Database } from '../db/database.ts';
import type { ConnectorCall, ConnectorOutcome, ModelConnectors } from './connector.ts';
import type { ModelCallRecord } from './actions/record-model-call.ts';
import { loadModelSettings } from './model-settings-repository.ts';

/**
 * The model layer (Task_09, concept 5.7): the one way of the application to an
 * AI model. It works out the data class of the inputs (the highest counts, a
 * missing label counts as confidential), picks the model from the settings of
 * the company, refuses without contacting anybody when no model may see the
 * class, calls the connector with a timeout and a bounded number of retries, and
 * records exactly one event per call (`model_call.record`). The duration is
 * measured in real time, not by the clock of the company (simulation).
 *
 * Docking points for later tasks, without a rebuild:
 * - `filters` (Task_10 placeholders): change what the model sees after the
 *   choice and restore the answer before it goes back;
 * - `guard` (Task_11 budget): asked after the outbound filters with model,
 *   class and the size of the call, may refuse (no contact) or reserve; told
 *   the real token counts afterwards, exactly once, whatever happened;
 * - `ModelRequest.tools` and the tool parts (Task_12 agent runtime).
 */

export interface RetryPolicy {
  /** Attempts in all, the first included. */
  maxAttempts: number;
  /** Pause before the second attempt; doubles each time up to `maxDelayMs`. */
  baseDelayMs: number;
  maxDelayMs: number;
}

export const DEFAULT_RETRY: RetryPolicy = { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30_000 };
export const DEFAULT_TIMEOUT_MS = 120_000;
export const DEFAULT_MAX_OUTPUT_TOKENS = 4096;

/** What a guard or filter learns about a call (never the key, never the tenant's data). */
export interface ModelCallInfo {
  tenantId: string;
  callId: string;
  request: ModelRequest;
  connector: ModelConnectorKind;
  model: string;
  dataClass: DataClass;
}

/**
 * Size of the call as it leaves the server (after the filters), so a guard can
 * work out an upper bound of its cost without knowing the connector.
 */
export interface GuardCallSize {
  system: string;
  messages: ConnectorCall['messages'];
  tools: ConnectorCall['tools'];
  maxOutputTokens: number;
  /** Highest number of attempts; every attempt may cost tokens. */
  maxAttempts: number;
}

/**
 * Task_11: budget check before the call, settlement after it. `before` runs
 * after the choice of the model and the outbound filters, before any contact;
 * `after` runs exactly once for every call `before` let through, also when the
 * call failed or something in the layer threw.
 */
export interface ModelGuard {
  before(
    info: ModelCallInfo,
    size: GuardCallSize,
  ): Promise<{ ok: true; reservation?: string } | { ok: false; code: string }>;
  after?(
    info: ModelCallInfo & {
      reservation?: string;
      outcome: 'completed' | 'failed';
      usage: TokenUsage;
      /** Why the call failed; missing when it completed. */
      error?: ModelError;
      attempts: number;
    },
  ): Promise<void>;
}

/**
 * Thrown by a filter on the way back when the answer cannot be passed on
 * (Task_10: an unknown or damaged placeholder). The call fails with this error
 * instead of handing on a guess; it is not retried.
 */
export class ModelFilterError extends Error {
  readonly code: 'bad_placeholder';
  constructor(code: 'bad_placeholder') {
    super(`model answer refused by a filter: ${code}`);
    this.code = code;
    this.name = 'ModelFilterError';
  }
}

/** Task_10: placeholders for personal data on the way out, real names on the way back. */
export interface ModelFilter {
  outbound(call: ConnectorCall, info: ModelCallInfo): Promise<ConnectorCall>;
  inbound(content: AssistantPart[], info: ModelCallInfo): Promise<AssistantPart[]>;
}

/** A line for the server log: figures only, never wording, keys or provider texts. */
export interface ModelLogEntry {
  callId: string;
  outcome: 'completed' | 'failed' | 'refused';
  connector: ModelConnectorKind | null;
  dataClass: DataClass;
  error?: ModelError;
  attempts: number;
}

export interface ModelLayerOptions {
  db: Database;
  catalog: ActionCatalog;
  connectors: ModelConnectors;
  /** Waits between attempts; tests pass one that does not wait. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  retry?: RetryPolicy;
  /** Per attempt. */
  timeoutMs?: number;
  guard?: ModelGuard;
  filters?: ModelFilter[];
  log?: (entry: ModelLogEntry) => void;
  /**
   * Nachtrag des Nutzers (15.12.2026): companies that may never reach a real
   * provider (the public demo company in production). For them Claude and the
   * local model count as unavailable; only the test model is left.
   */
  testModelOnly?: (tenantId: string) => boolean;
}

export interface ModelLayer {
  call(
    tenantId: string,
    request: ModelRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ModelResult>;
  /** Which connectors the environment provides for a company (settings page). */
  status(tenantId?: string): Record<ModelConnectorKind, ConnectorStatus>;
}

const REASON_CODE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function createModelLayer(options: ModelLayerOptions): ModelLayer {
  const retry = options.retry ?? DEFAULT_RETRY;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const sleep = options.sleep ?? abortableSleep;
  const filters = options.filters ?? [];

  function status(tenantId?: string) {
    const locked = tenantId !== undefined && (options.testModelOnly?.(tenantId) ?? false);
    return Object.fromEntries(
      MODEL_CONNECTORS.map((kind) => [
        kind,
        locked && kind !== 'test'
          ? { available: false, reason: 'demo_company' }
          : (options.connectors[kind]?.status() ?? { available: false, reason: 'missing_key' }),
      ]),
    ) as Record<ModelConnectorKind, ConnectorStatus>;
  }

  async function record(tenantId: string, entry: ModelCallRecord): Promise<void> {
    const outcome = await options.catalog.run(
      options.db,
      tenantId,
      { actor: { kind: 'system' } },
      'model_call.record',
      entry,
    );
    if (outcome.status !== 'done') throw new Error(`model call not recorded: ${outcome.status}`);
    options.log?.({
      callId: entry.callId,
      outcome: entry.outcome,
      connector: entry.connector,
      dataClass: entry.inputClass,
      ...(entry.errorCode ? { error: entry.errorCode as ModelError } : {}),
      attempts: entry.attempts,
    });
  }

  async function call(
    tenantId: string,
    request: ModelRequest,
    callOptions: { signal?: AbortSignal } = {},
  ): Promise<ModelResult> {
    if (!REASON_CODE.test(request.reason.code)) {
      throw new Error('ModelRequest.reason.code must look like `chat.answer`');
    }
    if (request.conversationId !== undefined && !UUID.test(request.conversationId)) {
      throw new Error('ModelRequest.conversationId must be a UUID');
    }
    const callId = randomUUID();
    const started = performance.now();
    const dataClass = requestDataClass(request);
    const settings = await withTenant(options.db, tenantId, loadModelSettings);
    const choice = chooseModel(settings, status(tenantId), request.purpose, dataClass);
    const base = {
      callId,
      caller: request.caller,
      purpose: request.purpose,
      reason: request.reason,
      inputClass: dataClass,
      guardCode: null,
      refusal: null,
      errorCode: null,
      stopReason: null,
      usage: { inputTokens: null, outputTokens: null },
      attempts: 0,
      transcript: null,
    };

    const refuse = async (
      reason: 'no_model_for_class' | 'no_model_available' | 'guard',
      connector: ModelConnectorKind | null,
      model: string | null,
      detail?: string,
    ): Promise<ModelResult> => {
      await record(tenantId, {
        ...base,
        outcome: 'refused',
        connector,
        model,
        refusal: reason,
        guardCode: detail ?? null,
        durationMs: Math.round(performance.now() - started),
      });
      return detail === undefined
        ? { status: 'refused', callId, reason, dataClass }
        : { status: 'refused', callId, reason, dataClass, detail };
    };

    if (!choice.ok) return refuse(choice.reason, null, null);
    const { connector: kind, model } = choice;
    const info: ModelCallInfo = { tenantId, callId, request, connector: kind, model, dataClass };

    let connectorCall: ConnectorCall = {
      model,
      system: request.instructions.text,
      messages: request.messages,
      tools: request.tools ?? [],
      maxOutputTokens: request.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      signal: callOptions.signal ?? new AbortController().signal,
      tenantId,
    };
    // Filters first: the guard sizes the call as the model would receive it.
    for (const filter of filters) connectorCall = await filter.outbound(connectorCall, info);
    const permit = options.guard
      ? await options.guard.before(info, {
          system: connectorCall.system,
          messages: connectorCall.messages,
          tools: connectorCall.tools,
          maxOutputTokens: connectorCall.maxOutputTokens,
          maxAttempts: retry.maxAttempts,
        })
      : { ok: true as const };
    if (!permit.ok) return refuse('guard', kind, model, permit.code);

    let outcome: ConnectorOutcome = { ok: false, error: 'unavailable' };
    let attempts = 0;
    // Every attempt costs tokens, the failed ones as well: the sum is reported.
    let usage: TokenUsage = NO_TOKEN_USAGE;
    let settled = false;
    const settle = async (result: 'completed' | 'failed', error?: ModelError) => {
      settled = true;
      await options.guard?.after?.({
        ...info,
        ...reservationOf(permit),
        outcome: result,
        usage,
        ...(error === undefined ? {} : { error }),
        attempts,
      });
    };
    try {
      while (attempts < retry.maxAttempts) {
        attempts += 1;
        outcome = await attempt(kind, connectorCall, callOptions.signal);
        if (outcome.usage) usage = addTokenUsage(usage, outcome.usage);
        if (outcome.ok || callOptions.signal?.aborted) break;
        if (!RETRYABLE_MODEL_ERRORS.includes(outcome.error) || attempts >= retry.maxAttempts) break;
        const backoff = Math.min(retry.baseDelayMs * 2 ** (attempts - 1), retry.maxDelayMs);
        const pause = Math.min(outcome.retryAfterMs ?? backoff, retry.maxDelayMs);
        await sleep(pause, callOptions.signal ?? new AbortController().signal);
        if (callOptions.signal?.aborted) {
          outcome = { ok: false, error: 'cancelled' };
          break;
        }
      }

      const sent: JsonObject = {
        system: connectorCall.system,
        messages: connectorCall.messages as unknown as JsonObject[],
        tools: connectorCall.tools.map((tool) => tool.name),
        maxOutputTokens: connectorCall.maxOutputTokens,
      };
      const durationMs = () => Math.round(performance.now() - started);

      const fail = async (error: ModelError, response: JsonObject): Promise<ModelResult> => {
        await settle('failed', error);
        await record(tenantId, {
          ...base,
          outcome: 'failed',
          connector: kind,
          model,
          errorCode: error,
          usage,
          attempts,
          durationMs: durationMs(),
          transcript: { request: sent, response },
        });
        return {
          status: 'failed',
          callId,
          connector: kind,
          model,
          dataClass,
          error,
          usage,
          attempts,
        };
      };

      if (!outcome.ok) return await fail(outcome.error, { error: outcome.error });

      let content = outcome.content;
      try {
        for (const filter of [...filters].reverse()) content = await filter.inbound(content, info);
      } catch (error) {
        if (!(error instanceof ModelFilterError)) throw error;
        // The raw answer is kept as it came (with placeholders, never plain text).
        return await fail(error.code, {
          error: error.code,
          content: outcome.content as unknown as JsonObject[],
        });
      }
      const toolCalls = content.filter((part): part is ToolCallPart => part.type === 'tool_call');
      const text = content
        .map((part) => (part.type === 'text' ? part.text : ''))
        .filter(Boolean)
        .join('\n\n');
      await settle('completed');
      await record(tenantId, {
        ...base,
        outcome: 'completed',
        connector: kind,
        model,
        stopReason: outcome.stopReason,
        usage,
        attempts,
        durationMs: durationMs(),
        transcript: {
          request: sent,
          response: {
            content: outcome.content as unknown as JsonObject[],
            stopReason: outcome.stopReason,
          },
        },
      });
      return {
        status: 'completed',
        callId,
        connector: kind,
        model,
        dataClass,
        text,
        content,
        toolCalls,
        stopReason: outcome.stopReason,
        usage,
        attempts,
      };
    } finally {
      // Something threw before the settlement: the reservation must not stay
      // blocked. Whatever was used so far is booked; the error goes on.
      if (!settled) await settle('failed', outcome.ok ? 'bad_response' : outcome.error);
    }
  }

  /** One attempt with its own timeout; the caller's abort ends it as well. */
  async function attempt(
    kind: ModelConnectorKind,
    call: ConnectorCall,
    callerSignal: AbortSignal | undefined,
  ): Promise<ConnectorOutcome> {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), timeoutMs);
    const signal = callerSignal ? AbortSignal.any([callerSignal, timeout.signal]) : timeout.signal;
    try {
      const connector = options.connectors[kind];
      if (!connector) return { ok: false, error: 'unavailable' };
      const outcome = await connector.complete({ ...call, signal });
      if (!outcome.ok && outcome.error === 'cancelled' && !callerSignal?.aborted) {
        return { ok: false, error: 'timeout' };
      }
      return outcome;
    } finally {
      clearTimeout(timer);
    }
  }

  return { call, status };
}

function reservationOf(permit: { ok: true; reservation?: string }): { reservation?: string } {
  return permit.reservation === undefined ? {} : { reservation: permit.reservation };
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
