import { s, type Infer } from '../validation/schema.ts';
import type { ModelConnectorKind } from './model-call.ts';
import { MODEL_CEILINGS, type ConnectorStatus, type ModelSettings } from './routing.ts';

/** Model names as providers write them (`vendor-model-1`, `name:8b`, `org/model`). */
export const MODEL_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/;

const ceiling = (description: string) => s.string({ oneOf: MODEL_CEILINGS, description });
const modelName = (description: string) =>
  s.optional(s.string({ maxLength: 100, pattern: MODEL_NAME_PATTERN, description }));

/**
 * Input of the action `model_settings.update` (Task_09): the whole routing of a
 * company at once. A missing model name clears it; a missing DeepSeek ceiling
 * (Task_31) means none.
 */
export const modelSettingsInputSchema = s.object({
  claudeCeiling: ceiling('Highest data class Claude (cloud) may see, or none.'),
  localCeiling: ceiling('Highest data class the self-hosted model may see, or none.'),
  testCeiling: ceiling('Highest data class the test model may see, or none.'),
  claudeDecisionModel: modelName('Claude model for the decision AI.'),
  claudeWorkModel: modelName('Claude model for work.'),
  deepseekCeiling: s.optional(
    ceiling('Highest data class DeepSeek (cloud) may see, or none (default none).'),
  ),
  deepseekDecisionModel: modelName('DeepSeek model for the decision AI.'),
  deepseekWorkModel: modelName('DeepSeek model for work.'),
  localDecisionModel: modelName('Self-hosted model for the decision AI.'),
  localWorkModel: modelName('Self-hosted model for work.'),
  claudePlaceholders: s.optional(
    s.boolean({
      description: 'Replace names and figures by placeholders for Claude (default on).',
    }),
  ),
  deepseekPlaceholders: s.optional(
    s.boolean({ description: 'Placeholders for DeepSeek (default on).' }),
  ),
  localPlaceholders: s.optional(
    s.boolean({ description: 'Placeholders for the self-hosted model (default off).' }),
  ),
  testPlaceholders: s.optional(
    s.boolean({ description: 'Placeholders for the test model (default off).' }),
  ),
});

export type ModelSettingsInput = Infer<typeof modelSettingsInputSchema>;

export function settingsFromInput(input: ModelSettingsInput): ModelSettings {
  return {
    claude: {
      ceiling: input.claudeCeiling,
      decisionModel: input.claudeDecisionModel ?? null,
      workModel: input.claudeWorkModel ?? null,
    },
    deepseek: {
      ceiling: input.deepseekCeiling ?? 'none',
      decisionModel: input.deepseekDecisionModel ?? null,
      workModel: input.deepseekWorkModel ?? null,
    },
    local: {
      ceiling: input.localCeiling,
      decisionModel: input.localDecisionModel ?? null,
      workModel: input.localWorkModel ?? null,
    },
    test: { ceiling: input.testCeiling, decisionModel: null, workModel: null },
  };
}

/**
 * Task_10: whether a connector gets placeholders instead of names and figures.
 * Kept apart from `ModelSettings`, which holds the routing.
 */
export type PlaceholderSettings = Record<ModelConnectorKind, boolean>;

export const DEFAULT_PLACEHOLDER_SETTINGS: PlaceholderSettings = {
  claude: true,
  deepseek: true,
  local: false,
  test: false,
};

export function placeholdersFromInput(input: ModelSettingsInput): PlaceholderSettings {
  return {
    claude: input.claudePlaceholders ?? DEFAULT_PLACEHOLDER_SETTINGS.claude,
    deepseek: input.deepseekPlaceholders ?? DEFAULT_PLACEHOLDER_SETTINGS.deepseek,
    local: input.localPlaceholders ?? DEFAULT_PLACEHOLDER_SETTINGS.local,
    test: input.testPlaceholders ?? DEFAULT_PLACEHOLDER_SETTINGS.test,
  };
}

/** GET /api/model-settings: the routing, what the environment provides, and what one may change. */
export interface ModelSettingsView {
  settings: ModelSettings;
  placeholders: PlaceholderSettings;
  connectors: Record<ModelConnectorKind, ConnectorStatus>;
  mayUpdate: boolean;
}
