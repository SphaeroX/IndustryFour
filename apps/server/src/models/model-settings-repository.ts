import { eq } from 'drizzle-orm';
import {
  DEFAULT_MODEL_SETTINGS,
  DEFAULT_PLACEHOLDER_SETTINGS,
  type ModelSettings,
  type PlaceholderSettings,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { modelSettings } from '../db/schema.ts';

/**
 * The routing of a company (Task_09): which connector may see which data class
 * and the model names. Without a row the cautious default of the concept holds.
 * Written only by the action `model_settings.update`.
 */
export async function loadModelSettings(scope: TenantScope): Promise<ModelSettings> {
  const [row] = await scope.tx
    .select()
    .from(modelSettings)
    .where(eq(modelSettings.tenantId, scope.tenantId));
  if (!row) return DEFAULT_MODEL_SETTINGS;
  return {
    claude: {
      ceiling: row.claudeCeiling,
      decisionModel: row.claudeDecisionModel,
      workModel: row.claudeWorkModel,
    },
    deepseek: {
      ceiling: row.deepseekCeiling,
      decisionModel: row.deepseekDecisionModel,
      workModel: row.deepseekWorkModel,
    },
    local: {
      ceiling: row.localCeiling,
      decisionModel: row.localDecisionModel,
      workModel: row.localWorkModel,
    },
    test: { ceiling: row.testCeiling, decisionModel: null, workModel: null },
  };
}

/** Task_10: which connectors get placeholders; without a row the default holds. */
export async function loadPlaceholderSettings(scope: TenantScope): Promise<PlaceholderSettings> {
  const [row] = await scope.tx
    .select({
      claude: modelSettings.claudePlaceholders,
      deepseek: modelSettings.deepseekPlaceholders,
      local: modelSettings.localPlaceholders,
      test: modelSettings.testPlaceholders,
    })
    .from(modelSettings)
    .where(eq(modelSettings.tenantId, scope.tenantId));
  return row ?? DEFAULT_PLACEHOLDER_SETTINGS;
}
