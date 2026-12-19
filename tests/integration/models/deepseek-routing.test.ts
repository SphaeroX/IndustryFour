import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock, type ModelRequest, type ModelSettingsView } from '@industryfour/core';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { createModelLayer } from '../../../apps/server/src/models/model-layer.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestApp, signUp, type SignedUp } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';

// Task_31: DeepSeek as a second cloud provider. The company decides in its model
// settings whether DeepSeek replaces Claude; a new company stays with Claude and
// DeepSeek sees nothing. Placeholders are on for DeepSeek as for Claude. The test
// model stands in for every provider.

const clock = manualClock('2026-12-19T08:00:00.000Z');
let app: App;
let database: DatabaseHandle;
beforeAll(async () => {
  app = await createTestApp({ clock });
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });

async function setRouting(firm: SignedUp, body: Record<string, unknown>) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/model-settings',
    headers: { cookie: firm.cookie },
    payload: body,
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<ModelSettingsView>();
}

function ask(firm: SignedUp, text: string, dataClass: 'public' | 'confidential'): ModelRequest {
  return {
    purpose: 'decision',
    caller: { kind: 'human', id: firm.session.actor.id },
    reason: { code: 'test.call' },
    instructions: { type: 'text', text: 'Be brief.', dataClass: 'public' },
    messages: [{ role: 'user', content: [{ type: 'text', text, dataClass }] }],
  };
}

const DEEPSEEK_ONLY = {
  claudeCeiling: 'none',
  deepseekCeiling: 'internal',
  localCeiling: 'none',
  testCeiling: 'none',
  claudeDecisionModel: 'claude-haiku-5-5',
  deepseekDecisionModel: 'deepseek-flash',
  deepseekWorkModel: 'deepseek-v4-pro',
};

describe('DeepSeek in the model settings', () => {
  it('sees nothing in a new company and keeps the placeholders on', async () => {
    const firm = await signUp(app);
    const response = await app.inject({
      method: 'GET',
      url: '/api/model-settings',
      headers: { cookie: firm.cookie },
    });
    const view = response.json<ModelSettingsView>();
    expect(view.settings.deepseek).toEqual({
      ceiling: 'none',
      decisionModel: null,
      workModel: null,
    });
    expect(view.placeholders.deepseek).toBe(true);
    expect(view.connectors.deepseek).toEqual({ available: false, reason: 'missing_key' });
  });

  it('stores ceiling, models and placeholders of DeepSeek', async () => {
    const firm = await signUp(app);
    const view = await setRouting(firm, { ...DEEPSEEK_ONLY, deepseekPlaceholders: false });
    expect(view.settings.deepseek).toEqual({
      ceiling: 'internal',
      decisionModel: 'deepseek-flash',
      workModel: 'deepseek-v4-pro',
    });
    expect(view.settings.claude.ceiling).toBe('none');
    expect(view.placeholders.deepseek).toBe(false);
  });

  it('leaves DeepSeek off when an update does not name it', async () => {
    const firm = await signUp(app);
    await setRouting(firm, DEEPSEEK_ONLY);
    const view = await setRouting(firm, {
      claudeCeiling: 'internal',
      localCeiling: 'confidential',
      testCeiling: 'none',
    });
    expect(view.settings.deepseek.ceiling).toBe('none');
  });

  it('replaces Claude completely, but never sees confidential inputs', async () => {
    const firm = await signUp(app);
    await setRouting(firm, DEEPSEEK_ONLY);
    const claude = createTestModel({ kind: 'claude' });
    const deepseek = createTestModel({ kind: 'deepseek' });
    const layer = createModelLayer({
      db: database.db,
      catalog,
      connectors: {
        claude,
        deepseek,
        local: createTestModel({ kind: 'local' }),
        test: createTestModel(),
      },
      sleep: async () => {},
    });
    deepseek.script({ text: 'ok' });
    const result = await layer.call(
      firm.session.tenant.id,
      ask(firm, 'Wie spät ist es?', 'public'),
    );
    expect(result).toMatchObject({
      status: 'completed',
      connector: 'deepseek',
      model: 'deepseek-flash',
    });
    expect(claude.calls).toHaveLength(0);

    const refused = await layer.call(
      firm.session.tenant.id,
      ask(firm, 'Vertrauliche Kalkulation', 'confidential'),
    );
    expect(refused).toMatchObject({ status: 'refused', reason: 'no_model_for_class' });
    expect(deepseek.calls).toHaveLength(1);
  });
});
