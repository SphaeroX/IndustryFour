import type { DataClass, EventActor, JsonObject, JsonValue } from '../events/event-rules.ts';

/**
 * The one interface for calls to AI models (Task_09, concept 5.7). Every call
 * goes through the model layer of the server; it picks the model by the data
 * class of the inputs, never by a wish of the caller. Provider formats stay
 * inside the connectors: here everything is in one shape for all of them.
 */

/**
 * Connectors behind the interface: Claude (cloud), DeepSeek (cloud, Task_31),
 * a self-hosted model, the test model.
 */
export const MODEL_CONNECTORS = ['claude', 'deepseek', 'local', 'test'] as const;
export type ModelConnectorKind = (typeof MODEL_CONNECTORS)[number];

/** Decision AI (small, fast, cheap) or work model (strong); set apart per company. */
export const MODEL_PURPOSES = ['decision', 'work'] as const;
export type ModelPurpose = (typeof MODEL_PURPOSES)[number];

/** Text, labelled with its data class. Without a label it counts as confidential. */
export interface TextPart {
  type: 'text';
  text: string;
  dataClass?: DataClass;
}

/** A tool call of the model; `name` is the name of the tool as the caller gave it. */
export interface ToolCallPart {
  type: 'tool_call';
  id: string;
  name: string;
  input: JsonObject;
}

/** The answer of a tool to a call of the model, labelled like text. */
export interface ToolResultPart {
  type: 'tool_result';
  toolCallId: string;
  content: string;
  isError?: boolean;
  dataClass?: DataClass;
}

/**
 * A block only one connector understands (for Claude: thinking blocks, which
 * must be sent back unchanged in the next turn). Other connectors drop it.
 */
export interface ProviderPart {
  type: 'provider';
  connector: ModelConnectorKind;
  block: JsonValue;
}

export type AssistantPart = TextPart | ToolCallPart | ProviderPart;
export type UserPart = TextPart | ToolResultPart;

export type ModelMessage =
  { role: 'user'; content: UserPart[] } | { role: 'assistant'; content: AssistantPart[] };

/** A tool the model may call; Task_12 builds these from `catalog.describe()`. */
export interface ModelTool {
  /** Action name such as `task.accept`; connectors translate it for the provider and back. */
  name: string;
  description: string;
  /** JSON Schema of the input (an object schema). */
  inputSchema: JsonObject;
}

export interface ModelRequest {
  purpose: ModelPurpose;
  /** Who asks: the human or agent, or the system (decision AI). */
  caller: EventActor;
  /** What for: a code (`chat.answer`, `agent.step`) and the task, if there is one. */
  reason: { code: string; taskId?: string };
  /** The instruction (system prompt) with its data class. */
  instructions: TextPart;
  messages: ModelMessage[];
  tools?: ModelTool[];
  maxOutputTokens?: number;
  /**
   * Task_10: calls of one conversation (an agent run, a chat) share their
   * placeholders, so the same name keeps the same placeholder across turns.
   * Without it, every call has its own table.
   */
  conversationId?: string;
}

export type StopReason = 'end' | 'tool_use' | 'max_tokens' | 'refusal' | 'other';

/** Tokens as the provider reported them; null when it reported nothing. */
export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
}

export const NO_TOKEN_USAGE: TokenUsage = { inputTokens: null, outputTokens: null };

/**
 * Sum of two token counts (Task_10: a call reports the sum over all its
 * attempts, the failed ones included). A count stays unknown (`null`) only while
 * no attempt reported it.
 */
export function addTokenUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  const add = (x: number | null, y: number | null) => (x === null ? y : y === null ? x : x + y);
  return {
    inputTokens: add(a.inputTokens, b.inputTokens),
    outputTokens: add(a.outputTokens, b.outputTokens),
  };
}

/**
 * Errors are a result, not an exception. Timeouts, overload, rate limits and
 * server errors are retried a few times with a growing pause; the rest is not.
 */
export const MODEL_ERRORS = [
  'timeout',
  'overloaded',
  'rate_limited',
  'server_error',
  'unavailable',
  'auth_failed',
  'bad_request',
  'not_found',
  'too_large',
  'cancelled',
  'bad_response',
  /**
   * Task_10: the answer holds a placeholder that was never given or was
   * damaged; the layer refuses to guess a name. Not retried.
   */
  'bad_placeholder',
  /** Task_31: the account at the provider has no balance left (DeepSeek 402). Not retried. */
  'quota_exceeded',
] as const;
export type ModelError = (typeof MODEL_ERRORS)[number];

export const RETRYABLE_MODEL_ERRORS: readonly ModelError[] = [
  'timeout',
  'overloaded',
  'rate_limited',
  'server_error',
  'unavailable',
];

/** Why a call never reached a model. */
export type RefusalReason =
  /** No model of the company may see inputs of this class. */
  | 'no_model_for_class'
  /** Models are allowed, but none is ready (key, address or model name missing). */
  | 'no_model_available'
  /** A check before the call said no (budget, Task_11). */
  | 'guard';

export type ModelResult =
  | {
      status: 'completed';
      callId: string;
      connector: ModelConnectorKind;
      model: string;
      /** Class of the inputs; label the answer with it when it is sent again. */
      dataClass: DataClass;
      /** All text parts joined. */
      text: string;
      /** The answer as it goes back into the next request (with provider blocks). */
      content: AssistantPart[];
      toolCalls: ToolCallPart[];
      stopReason: StopReason;
      usage: TokenUsage;
      attempts: number;
    }
  | {
      status: 'refused';
      callId: string;
      reason: RefusalReason;
      dataClass: DataClass;
      /** Code of a guard (Task_11), e.g. `budget_exhausted`. */
      detail?: string;
    }
  | {
      status: 'failed';
      callId: string;
      connector: ModelConnectorKind;
      model: string;
      dataClass: DataClass;
      error: ModelError;
      usage: TokenUsage;
      attempts: number;
    };
