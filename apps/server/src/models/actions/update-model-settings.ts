import {
  modelSettingsInputSchema,
  placeholdersFromInput,
  settingsFromInput,
  type JsonObject,
  type PlaceholderSettings,
} from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { modelSettings } from '../../db/schema.ts';
import { loadModelSettings, loadPlaceholderSettings } from '../model-settings-repository.ts';

/**
 * Action "KI-Modelle festlegen" (Task_09, concept 5.7): which model may see
 * which data class, and the model names for the decision AI and for work. It
 * decides where company data goes, so it is reserved: agents ask a human first.
 * Since Task_10 also whether each connector gets placeholders (missing: the
 * default, on for Claude only). The event keeps before and after.
 */
export const updateModelSettingsAction = defineAction({
  name: 'model_settings.update',
  description:
    'Sets which AI model may see which data class (Claude, DeepSeek, self-hosted, test model) and the ' +
    'model names for the decision AI and for work.',
  input: modelSettingsInputSchema,
  permission: 'model_settings.update',
  events: ['model_settings.updated'],
  effect: 'write',
  external: false,
  approval: 'for_agents',
  approvalClass: 'permissions',
  async handler(ctx, input) {
    if (ctx.actor.kind === 'system') throw new InvalidInputError({ claudeCeiling: 'not_allowed' });
    const before = await loadModelSettings(ctx.scope);
    const after = settingsFromInput(input);
    const placeholdersBefore = await loadPlaceholderSettings(ctx.scope);
    const placeholders = placeholdersFromInput(input);
    const row = {
      claudeCeiling: after.claude.ceiling,
      localCeiling: after.local.ceiling,
      deepseekCeiling: after.deepseek.ceiling,
      testCeiling: after.test.ceiling,
      claudeDecisionModel: after.claude.decisionModel,
      claudeWorkModel: after.claude.workModel,
      deepseekDecisionModel: after.deepseek.decisionModel,
      deepseekWorkModel: after.deepseek.workModel,
      localDecisionModel: after.local.decisionModel,
      localWorkModel: after.local.workModel,
      claudePlaceholders: placeholders.claude,
      deepseekPlaceholders: placeholders.deepseek,
      localPlaceholders: placeholders.local,
      testPlaceholders: placeholders.test,
      updatedBy: ctx.actor.id,
      updatedAt: ctx.clock.now(),
    };
    await ctx.scope.tx
      .insert(modelSettings)
      .values({ tenantId: ctx.scope.tenantId, ...row })
      .onConflictDoUpdate({ target: modelSettings.tenantId, set: row });
    await ctx.record({
      subject: { type: 'model_settings', id: ctx.scope.tenantId },
      payload: {
        before: { ...ceilings(before), placeholders: switches(placeholdersBefore) },
        after: { ...ceilings(after), placeholders: switches(placeholders) },
      },
      // Model names may contain characters the payload does not allow (`/`).
      details: { before: names(before), after: names(after) },
    });
    return after;
  },
});

function ceilings(settings: ReturnType<typeof settingsFromInput>): JsonObject {
  return {
    claude: settings.claude.ceiling,
    deepseek: settings.deepseek.ceiling,
    local: settings.local.ceiling,
    test: settings.test.ceiling,
  };
}

function switches(placeholders: PlaceholderSettings): JsonObject {
  return {
    claude: placeholders.claude,
    deepseek: placeholders.deepseek,
    local: placeholders.local,
    test: placeholders.test,
  };
}

function names(settings: ReturnType<typeof settingsFromInput>): JsonObject {
  return {
    claude: { decision: settings.claude.decisionModel, work: settings.claude.workModel },
    deepseek: { decision: settings.deepseek.decisionModel, work: settings.deepseek.workModel },
    local: { decision: settings.local.decisionModel, work: settings.local.workModel },
  };
}
