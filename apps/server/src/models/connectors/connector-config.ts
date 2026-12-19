import type { ModelConnector, ModelConnectors } from '../connector.ts';
import { createTestModel } from '../test-model.ts';
import { createClaudeConnector } from './claude.ts';
import { createDeepSeekConnector } from './deepseek.ts';
import { createLocalConnector } from './local.ts';

/**
 * Builds the connectors from the environment (Task_09). Keys and addresses come
 * only from here (`.env`), model names only from the settings of a company.
 * Without a key or an address the connector reports itself as not set up and
 * the application runs on: with the test model, or without a cloud model.
 *
 * - `ANTHROPIC_API_KEY`: key for Claude; empty means no cloud model.
 * - `CLAUDE_API_URL`: address of the Messages API (`.env.example` names the
 *   public one); empty means no Claude, like a missing key.
 * - `DEEPSEEK_API_KEY`: key for DeepSeek (Task_31); empty means no DeepSeek.
 * - `DEEPSEEK_API_URL`: address of its API (`.env.example` names the public one).
 * - `LOCAL_MODEL_URL`: OpenAI-compatible address of the self-hosted model,
 *   e.g. `http://127.0.0.1:11434/v1` for Ollama; empty means none.
 * - `LOCAL_MODEL_API_KEY`: optional bearer key of that server.
 */
export function connectorsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): ModelConnectors & { deepseek: ModelConnector } {
  return {
    claude: createClaudeConnector({
      apiKey: env.ANTHROPIC_API_KEY ?? '',
      baseUrl: env.CLAUDE_API_URL ?? '',
    }),
    deepseek: createDeepSeekConnector({
      apiKey: env.DEEPSEEK_API_KEY ?? '',
      baseUrl: env.DEEPSEEK_API_URL ?? '',
    }),
    local: createLocalConnector({
      baseUrl: env.LOCAL_MODEL_URL ?? '',
      ...(env.LOCAL_MODEL_API_KEY ? { apiKey: env.LOCAL_MODEL_API_KEY } : {}),
    }),
    test: createTestModel(),
  };
}
