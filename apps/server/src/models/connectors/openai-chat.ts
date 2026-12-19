import type {
  AssistantPart,
  JsonObject,
  ModelConnectorKind,
  ModelMessage,
  StopReason,
} from '@industryfour/core';
import type { ConnectorCall, ConnectorOutcome } from '../connector.ts';
import { fromWireToolName, isObject, tokenCount, toWireToolName } from './http.ts';

/**
 * The OpenAI-compatible chat completions format (Task_09, shared since
 * Task_31): the self-hosted model and DeepSeek speak it. Tool calls:
 * `tools[].function` in the request, `message.tool_calls` (arguments as a JSON
 * string) in the answer, `role: tool` for results. Token counts from
 * `usage.prompt_tokens` / `completion_tokens`.
 *
 * `reasoningOf`: a connector whose provider returns `reasoning_content`
 * (DeepSeek) keeps it as a provider part and sends it back with the assistant
 * message of the next turn; other connectors drop it.
 */
export interface ChatFormat {
  kind: ModelConnectorKind;
  keepsReasoning: boolean;
  finishReasons: Record<string, StopReason>;
}

export const OPENAI_FINISH_REASONS: Record<string, StopReason> = {
  stop: 'end',
  length: 'max_tokens',
  tool_calls: 'tool_use',
  content_filter: 'refusal',
};

export function chatRequest(call: ConnectorCall, format: ChatFormat): JsonObject {
  const body: JsonObject = {
    model: call.model,
    max_tokens: call.maxOutputTokens,
    stream: false,
    messages: [
      { role: 'system', content: call.system },
      ...call.messages.flatMap((message) => toChatMessages(message, format)),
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
  return body;
}

function toChatMessages(message: ModelMessage, format: ChatFormat): JsonObject[] {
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
  let reasoning: string | null = null;
  for (const part of message.content) {
    if (part.type === 'text') texts.push(part.text);
    else if (part.type === 'provider') {
      const block = part.block;
      if (
        format.keepsReasoning &&
        part.connector === format.kind &&
        isObject(block) &&
        typeof block.reasoning_content === 'string'
      ) {
        reasoning = block.reasoning_content;
      }
    } else if (part.type === 'tool_call') {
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
  if (reasoning !== null) assistant.reasoning_content = reasoning;
  if (calls.length > 0) assistant.tool_calls = calls;
  return [assistant];
}

export function fromCompletion(json: unknown, format: ChatFormat): ConnectorOutcome {
  if (!isObject(json) || !Array.isArray(json.choices) || !isObject(json.choices[0])) {
    return { ok: false, error: 'bad_response' };
  }
  const choice = json.choices[0];
  if (!isObject(choice.message)) return { ok: false, error: 'bad_response' };
  const message = choice.message;
  const content: AssistantPart[] = [];
  if (
    format.keepsReasoning &&
    typeof message.reasoning_content === 'string' &&
    message.reasoning_content !== ''
  ) {
    content.push({
      type: 'provider',
      connector: format.kind,
      block: { reasoning_content: message.reasoning_content },
    });
  }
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
    stopReason: format.finishReasons[String(choice.finish_reason)] ?? 'other',
    usage: {
      inputTokens: tokenCount(usage.prompt_tokens),
      outputTokens: tokenCount(usage.completion_tokens),
    },
  };
}
