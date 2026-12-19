import type { ModelError } from '@industryfour/core';
import type { ConnectorCall, ConnectorOutcome, ModelConnector } from '../connector.ts';
import { errorForStatus, postJson } from './http.ts';
import {
  chatRequest,
  fromCompletion,
  OPENAI_FINISH_REASONS,
  type ChatFormat,
} from './openai-chat.ts';

/**
 * DeepSeek as a second cloud provider (Task_31) over its OpenAI-compatible
 * chat completions: `POST {base}/chat/completions`, `Authorization: Bearer`
 * (api-docs.deepseek.com, read 19.12.2026). Thinking is on by default; the
 * answer carries `reasoning_content`, which must go back with the assistant
 * message of the next turn when tools are used (otherwise 400). It travels as a
 * provider part of this connector. Prompt tokens served from DeepSeek's cache
 * count as full input (the cautious price).
 *
 * Tested against a fake server only; the first real call happens with the user.
 */
export interface DeepSeekOptions {
  /** From the environment (`DEEPSEEK_API_KEY`); empty means not set up. */
  apiKey: string;
  /** From the environment (`DEEPSEEK_API_URL`, public: `https://api.deepseek.com`). */
  baseUrl: string;
}

const FORMAT: ChatFormat = {
  kind: 'deepseek',
  keepsReasoning: true,
  finishReasons: OPENAI_FINISH_REASONS,
};

function errorFor(status: number): ModelError {
  // 402: the account has no balance left; retrying does not help.
  return status === 402 ? 'quota_exceeded' : errorForStatus(status);
}

export function createDeepSeekConnector(options: DeepSeekOptions): ModelConnector {
  return {
    kind: 'deepseek',
    status() {
      if (!options.apiKey) return { available: false, reason: 'missing_key' };
      if (!options.baseUrl) return { available: false, reason: 'missing_url' };
      return { available: true };
    },
    async complete(call: ConnectorCall): Promise<ConnectorOutcome> {
      const outcome = await postJson(
        `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`,
        { authorization: `Bearer ${options.apiKey}` },
        chatRequest(call, FORMAT),
        call.signal,
        errorFor,
      );
      if (!outcome.ok) return outcome;
      return fromCompletion(outcome.json, FORMAT);
    },
  };
}
