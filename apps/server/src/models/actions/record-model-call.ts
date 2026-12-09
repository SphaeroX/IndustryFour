import type {
  DataClass,
  EventActor,
  JsonObject,
  ModelConnectorKind,
  ModelPurpose,
  TokenUsage,
} from '@industryfour/core';
import { defineAction, type InputSchema } from '../../actions/catalog.ts';
import { modelTranscripts } from '../../db/schema.ts';

/**
 * What the model layer knows about a finished call (Task_09). It comes from the
 * server itself, never from a request: only the system holds `model_call.record`.
 */
export interface ModelCallRecord {
  callId: string;
  caller: EventActor;
  purpose: ModelPurpose;
  reason: { code: string; taskId?: string };
  inputClass: DataClass;
  outcome: 'completed' | 'failed' | 'refused';
  connector: ModelConnectorKind | null;
  model: string | null;
  refusal: string | null;
  guardCode: string | null;
  errorCode: string | null;
  stopReason: string | null;
  usage: TokenUsage;
  attempts: number;
  durationMs: number;
  /** Wording of the call; none for a refused call, which never left the server. */
  transcript: { request: JsonObject; response: JsonObject } | null;
}

/** The record is built by the server, so the check only guards against mistakes. */
const recordSchema: InputSchema<ModelCallRecord> = {
  parse(raw) {
    const value = raw as ModelCallRecord;
    const ok =
      typeof raw === 'object' &&
      raw !== null &&
      typeof value.callId === 'string' &&
      ['completed', 'failed', 'refused'].includes(value.outcome);
    return ok ? { ok: true, value } : { ok: false, errors: { callId: 'invalid_format' } };
  },
  toJsonSchema: () => ({
    type: 'object',
    description: 'Built by the model layer of the server; not for agents.',
  }),
  sensitiveFields: () => [],
};

const EVENT_OF = {
  completed: 'model_call.completed',
  failed: 'model_call.failed',
  refused: 'model_call.refused',
} as const;

/**
 * Action "KI-Aufruf festhalten", run only by the model layer: one event per call
 * with who asked, what for, which model, the data class, the token counts and
 * the outcome. The wording goes into a transcript labelled with the data class;
 * the event only refers to it, so the audit trail shows the figures without the
 * content. Provider texts and keys never get here.
 */
export const recordModelCallAction = defineAction({
  name: 'model_call.record',
  description: 'Records a call to an AI model with its figures (model layer only).',
  input: recordSchema,
  permission: 'model_call.record',
  events: ['model_call.completed', 'model_call.failed', 'model_call.refused'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    let transcriptId: string | null = null;
    if (input.transcript && input.connector && input.model) {
      transcriptId = input.callId;
      await ctx.scope.tx.insert(modelTranscripts).values({
        id: input.callId,
        tenantId: ctx.scope.tenantId,
        dataClass: input.inputClass,
        connector: input.connector,
        model: input.model,
        request: input.transcript.request,
        response: input.transcript.response,
        createdAt: ctx.clock.now(),
      });
    }
    await ctx.record({
      name: EVENT_OF[input.outcome],
      subject: { type: 'model_call', id: input.callId },
      dataClass: 'internal',
      payload: {
        callerKind: input.caller.kind,
        callerId: input.caller.kind === 'system' ? null : input.caller.id,
        purpose: input.purpose,
        reasonCode: input.reason.code,
        taskId: input.reason.taskId ?? null,
        outcome: input.outcome,
        connector: input.connector,
        inputClass: input.inputClass,
        refusal: input.refusal,
        guardCode: input.guardCode,
        errorCode: input.errorCode,
        stopReason: input.stopReason,
        usage: { input: input.usage.inputTokens, output: input.usage.outputTokens },
        attempts: input.attempts,
        durationMs: input.durationMs,
        transcriptId,
      },
      // Model names may contain `/`, which the payload does not allow.
      details: { model: input.model },
    });
    return { transcriptId };
  },
});
