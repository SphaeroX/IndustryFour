import type { ConnectorCall, ConnectorOutcome, ModelConnector } from '../connector.ts';
import { errorForStatus, postJson } from './http.ts';
import {
  chatRequest,
  fromCompletion,
  OPENAI_FINISH_REASONS,
  type ChatFormat,
} from './openai-chat.ts';

const FORMAT: ChatFormat = {
  kind: 'local',
  keepsReasoning: false,
  finishReasons: OPENAI_FINISH_REASONS,
};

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
      const body = chatRequest(call, FORMAT);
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
      return fromCompletion(outcome.json, FORMAT);
    },
  };
}
