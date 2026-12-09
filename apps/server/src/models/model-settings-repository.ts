import { eq } from 'drizzle-orm';
import { DEFAULT_MODEL_SETTINGS, type ModelSettings } from '@industryfour/core';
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
    local: {
      ceiling: row.localCeiling,
      decisionModel: row.localDecisionModel,
      workModel: row.localWorkModel,
    },
    test: { ceiling: row.testCeiling, decisionModel: null, workModel: null },
  };
}
