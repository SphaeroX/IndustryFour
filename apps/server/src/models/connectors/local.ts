import type { AssistantPart, JsonObject, ModelMessage, StopReason } from '@industryfour/core';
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
 * A self-hosted model over the OpenAI-compatible chat completions interface
 * (Task_09): `POST {base}/chat/completions`. Ollama (`http://127.0.0.1:11434/v1`),
 * llama.cpp server, vLLM and LM Studio all offer it, so the connector assumes no
 * particular server or model. Tool calls: `tools[].function` in the request,
 * `message.tool_calls` (arguments as a JSON string) in the answer, `role: tool`
 * for results. Token counts from `usage.prompt_tokens` / `completion_tokens`.
 *
 * Tested against a fake server only; the first real call happens with the user.
 */
export interface LocalOptions {
  /** From the environment (`LOCAL_MODEL_URL`), including the `/v1` prefix. */
  baseUrl: string;
  /** Optional (`LOCAL_MODEL_API_KEY`); some servers want a bearer key. */
  apiKey?: string;
}

export function createLocalConnector(options: LocalOptions): ModelConnector {
  return {
    kind: 'local',
    status() {
      return options.baseUrl ? { available: true } : { available: false, reason: 'missing_url' };
    },
    async complete(call: ConnectorCall): Promise<ConnectorOutcome> {
      const body: JsonObject = {
        model: call.model,
        max_tokens: call.maxOutputTokens,
        stream: false,
        messages: [
          { role: 'system', content: call.system },
          ...call.messages.flatMap(toChatMessages),
        ],
      };
      if (call.tools.length > 0) {
        body.tools = call.tools.map((tool) => ({
          type: 'function',
          function: {
            name: toWireToolName(tool.name),
            description: tool.description,
            parameters: tool.inputSchema,
          },
        }));
      }
      const headers: Record<string, string> = options.apiKey
        ? { authorization: `Bearer ${options.apiKey}` }
        : {};
      const outcome = await postJson(
        `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`,
        headers,
        body,
        call.signal,
        errorForStatus,
      );
      if (!outcome.ok) return outcome;
      return fromCompletion(outcome.json);
    },
  };
}

function toChatMessages(message: ModelMessage): JsonObject[] {
  if (message.role === 'user') {
    // Tool answers must follow the assistant turn directly.
    const results: JsonObject[] = [];
    const texts: string[] = [];
    for (const part of message.content) {
      if (part.type === 'tool_result') {
        results.push({ role: 'tool', tool_call_id: part.toolCallId, content: part.content });
      } else texts.push(part.text);
    }
    return texts.length > 0 ? [...results, { role: 'user', content: texts.join('\n\n') }] : results;
  }
  const texts: string[] = [];
  const calls: JsonObject[] = [];
  for (const part of message.content) {
    if (part.type === 'text') texts.push(part.text);
    else if (part.type === 'tool_call') {
      calls.push({
        id: part.id,
        type: 'function',
        function: { name: toWireToolName(part.name), arguments: JSON.stringify(part.input) },
      });
    }
    // Provider parts of other connectors mean nothing here.
  }
  const assistant: JsonObject = {
    role: 'assistant',
    content: texts.length > 0 ? texts.join('\n\n') : null,
  };
  if (calls.length > 0) assistant.tool_calls = calls;
  return [assistant];
}

const FINISH_REASONS: Record<string, StopReason> = {
  stop: 'end',
  length: 'max_tokens',
  tool_calls: 'tool_use',
  content_filter: 'refusal',
};

function fromCompletion(json: unknown): ConnectorOutcome {
  if (!isObject(json) || !Array.isArray(json.choices) || !isObject(json.choices[0])) {
    return { ok: false, error: 'bad_response' };
  }
  const choice = json.choices[0];
  if (!isObject(choice.message)) return { ok: false, error: 'bad_response' };
  const message = choice.message;
  const content: AssistantPart[] = [];
  if (typeof message.content === 'string' && message.content !== '') {
    content.push({ type: 'text', text: message.content });
  }
  if (Array.isArray(message.tool_calls)) {
    for (const item of message.tool_calls) {
      if (!isObject(item) || typeof item.id !== 'string' || !isObject(item.function)) {
        return { ok: false, error: 'bad_response' };
      }
      const { name, arguments: args } = item.function;
      if (typeof name !== 'string') return { ok: false, error: 'bad_response' };
      let input: unknown;
      try {
        input = typeof args === 'string' ? JSON.parse(args || '{}') : args;
      } catch {
        return { ok: false, error: 'bad_response' };
      }
      if (!isObject(input)) return { ok: false, error: 'bad_response' };
      content.push({
        type: 'tool_call',
        id: item.id,
        name: fromWireToolName(name),
        input: input as JsonObject,
      });
    }
  }
  const usage = isObject(json.usage) ? json.usage : {};
  return {
    ok: true,
    content,
    stopReason: FINISH_REASONS[String(choice.finish_reason)] ?? 'other',
    usage: {
      inputTokens: tokenCount(usage.prompt_tokens),
      outputTokens: tokenCount(usage.completion_tokens),
    },
  };
}
