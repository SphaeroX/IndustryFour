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
 * - `guard` (Task_11 budget): asked before the call with model and class, may
 *   refuse (no contact) or reserve; told the real token counts afterwards;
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

/** Task_11: budget check before the call, settlement after it. */
export interface ModelGuard {
  before(
    info: ModelCallInfo,
  ): Promise<{ ok: true; reservation?: string } | { ok: false; code: string }>;
  after?(
    info: ModelCallInfo & {
      reservation?: string;
      outcome: 'completed' | 'failed';
      usage: TokenUsage;
    },
  ): Promise<void>;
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
}

export interface ModelLayer {
  call(
    tenantId: string,
    request: ModelRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ModelResult>;
  /** Which connectors the environment provides (for the settings page). */
  status(): Record<ModelConnectorKind, ConnectorStatus>;
}

const REASON_CODE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;

export function createModelLayer(options: ModelLayerOptions): ModelLayer {
  const retry = options.retry ?? DEFAULT_RETRY;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const sleep = options.sleep ?? abortableSleep;
  const filters = options.filters ?? [];

  function status() {
    return Object.fromEntries(
      MODEL_CONNECTORS.map((kind) => [kind, options.connectors[kind].status()]),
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
    const callId = randomUUID();
    const started = performance.now();
    const dataClass = requestDataClass(request);
    const settings = await withTenant(options.db, tenantId, loadModelSettings);
    const choice = chooseModel(settings, status(), request.purpose, dataClass);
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
    const permit = options.guard ? await options.guard.before(info) : { ok: true as const };
    if (!permit.ok) return refuse('guard', kind, model, permit.code);

    let connectorCall: ConnectorCall = {
      model,
      system: request.instructions.text,
      messages: request.messages,
      tools: request.tools ?? [],
      maxOutputTokens: request.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      signal: callOptions.signal ?? new AbortController().signal,
    };
    for (const filter of filters) connectorCall = await filter.outbound(connectorCall, info);

    let outcome: ConnectorOutcome = { ok: false, error: 'unavailable' };
    let attempts = 0;
    // Every attempt costs tokens, the failed ones as well: the sum is reported.
    let usage: TokenUsage = NO_TOKEN_USAGE;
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

    if (!outcome.ok) {
      await options.guard?.after?.({ ...info, ...reservationOf(permit), outcome: 'failed', usage });
      await record(tenantId, {
        ...base,
        outcome: 'failed',
        connector: kind,
        model,
        errorCode: outcome.error,
        usage,
        attempts,
        durationMs: durationMs(),
        transcript: { request: sent, response: { error: outcome.error } },
      });
      return {
        status: 'failed',
        callId,
        connector: kind,
        model,
        dataClass,
        error: outcome.error,
        usage,
        attempts,
      };
    }

    let content = outcome.content;
    for (const filter of [...filters].reverse()) content = await filter.inbound(content, info);
    const toolCalls = content.filter((part): part is ToolCallPart => part.type === 'tool_call');
    const text = content
      .map((part) => (part.type === 'text' ? part.text : ''))
      .filter(Boolean)
      .join('\n\n');
    await options.guard?.after?.({
      ...info,
      ...reservationOf(permit),
      outcome: 'completed',
      usage,
    });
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
      const outcome = await options.connectors[kind].complete({ ...call, signal });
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
