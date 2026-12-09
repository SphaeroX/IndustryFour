import type {
  AssistantPart,
  JsonObject,
  JsonValue,
  ModelMessage,
  StopReason,
} from '@industryfour/core';
import type { ConnectorCall, ConnectorOutcome, ModelConnector } from '../connector.ts';
import {
  errorForStatus,
  fromWireToolName,
  isObject,
  postJson,
  tokenCount,
  toWireToolName,
} from './http.ts';

/**
 * Claude over the Messages API (Task_09), plain HTTP without the SDK. Built after
 * the documentation (Claude API skill, 09.12.2026): `POST {base}/v1/messages`
 * with `x-api-key` and `anthropic-version: 2026-10-21`; on that version sampling
 * parameters are refused, so none are sent. Content blocks: `text`, `tool_use`
 * (answer) and `tool_result` (request); thinking blocks come back and must be
 * sent back unchanged in the next turn, so they travel as provider parts.
 *
 * Tested against a fake server only; the first real call happens with the user.
 */
export const CLAUDE_API_VERSION = '2026-10-21';

export interface ClaudeOptions {
  /** From the environment (`ANTHROPIC_API_KEY`); never logged, never in an event. */
  apiKey: string;
  /** From the environment (`CLAUDE_API_URL`), e.g. the public API address. */
  baseUrl: string;
}

export function createClaudeConnector(options: ClaudeOptions): ModelConnector {
  return {
    kind: 'claude',
    status() {
      if (!options.apiKey) return { available: false, reason: 'missing_key' };
      if (!options.baseUrl) return { available: false, reason: 'missing_url' };
      return { available: true };
    },
    async complete(call: ConnectorCall): Promise<ConnectorOutcome> {
      const body: JsonObject = {
        model: call.model,
        max_tokens: call.maxOutputTokens,
        system: call.system,
        messages: call.messages.map(toClaudeMessage),
      };
      if (call.tools.length > 0) {
        body.tools = call.tools.map((tool) => ({
          name: toWireToolName(tool.name),
          description: tool.description,
          input_schema: tool.inputSchema,
        }));
      }
      const outcome = await postJson(
        `${options.baseUrl.replace(/\/+$/, '')}/v1/messages`,
        { 'x-api-key': options.apiKey, 'anthropic-version': CLAUDE_API_VERSION },
        body,
        call.signal,
        errorForStatus,
      );
      if (!outcome.ok) return outcome;
      return fromClaudeMessage(outcome.json);
    },
  };
}

function toClaudeMessage(message: ModelMessage): JsonObject {
  const content: JsonValue[] = [];
  for (const part of message.content) {
    if (part.type === 'text') content.push({ type: 'text', text: part.text });
    else if (part.type === 'tool_call') {
      content.push({
        type: 'tool_use',
        id: part.id,
        name: toWireToolName(part.name),
        input: part.input,
      });
    } else if (part.type === 'tool_result') {
      const result: JsonObject = {
        type: 'tool_result',
        tool_use_id: part.toolCallId,
        content: part.content,
      };
      if (part.isError) result.is_error = true;
      content.push(result);
    } else if (part.connector === 'claude') content.push(part.block);
  }
  return { role: message.role, content };
}

const STOP_REASONS: Record<string, StopReason> = {
  end_turn: 'end',
  stop_sequence: 'end',
  tool_use: 'tool_use',
  max_tokens: 'max_tokens',
  refusal: 'refusal',
};

function fromClaudeMessage(json: unknown): ConnectorOutcome {
  if (!isObject(json) || !Array.isArray(json.content)) return { ok: false, error: 'bad_response' };
  const content: AssistantPart[] = [];
  for (const block of json.content) {
    if (!isObject(block)) return { ok: false, error: 'bad_response' };
    if (block.type === 'text' && typeof block.text === 'string') {
      content.push({ type: 'text', text: block.text });
    } else if (block.type === 'tool_use') {
      if (typeof block.id !== 'string' || typeof block.name !== 'string' || !isObject(block.input))
        return { ok: false, error: 'bad_response' };
      content.push({
        type: 'tool_call',
        id: block.id,
        name: fromWireToolName(block.name),
        input: block.input as JsonObject,
      });
    } else {
      // Thinking and other blocks go back unchanged in the next request.
      content.push({ type: 'provider', connector: 'claude', block: block as JsonObject });
    }
  }
  const usage = isObject(json.usage) ? json.usage : {};
  return {
    ok: true,
    content,
    stopReason: STOP_REASONS[String(json.stop_reason)] ?? 'other',
    usage: {
      inputTokens: tokenCount(usage.input_tokens),
      outputTokens: tokenCount(usage.output_tokens),
    },
  };
}
