import type {
  AssistantPart,
  ConnectorStatus,
  ModelConnectorKind,
  ModelError,
  ModelMessage,
  ModelTool,
  StopReason,
  TokenUsage,
} from '@industryfour/core';

/**
 * What a connector gets from the model layer: the chosen model and the request
 * in the common shape. The connector translates it for its provider and the
 * answer back. It never sees the tenant, the data class or the settings.
 */
export interface ConnectorCall {
  model: string;
  system: string;
  messages: ModelMessage[];
  tools: ModelTool[];
  maxOutputTokens: number;
  /** Aborted by the caller or by the timeout of the model layer. */
  signal: AbortSignal;
}

export type ConnectorOutcome =
  | { ok: true; content: AssistantPart[]; stopReason: StopReason; usage: TokenUsage }
  | {
      ok: false;
      error: ModelError;
      retryAfterMs?: number;
      /** Tokens the provider counted for the failed attempt, if it said so. */
      usage?: TokenUsage;
    };

/** One connection to a kind of model (Claude, self-hosted, test). */
export interface ModelConnector {
  readonly kind: ModelConnectorKind;
  /** Whether the environment provides what the connector needs (key, address). */
  status(): ConnectorStatus;
  complete(call: ConnectorCall): Promise<ConnectorOutcome>;
}

export type ModelConnectors = Record<ModelConnectorKind, ModelConnector>;
