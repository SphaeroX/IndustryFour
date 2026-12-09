import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock, type ModelRequest } from '@industryfour/core';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { createModelLayer, type ModelGuard } from '../../../apps/server/src/models/model-layer.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestApp, signUp, type SignedUp } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf } from '../../support/events.ts';

// Task_10 (repairs a Task_09 weakness): every attempt costs tokens, the failed
// ones as well. The result, the event and the guard (Task_11 budget) get the
// sum over all attempts, not only the counts of the last one.

const clock = manualClock('2026-12-09T08:00:00.000Z');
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

async function useTestModel(firm: SignedUp) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/model-settings',
    headers: { cookie: firm.cookie },
    payload: {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'strictly_confidential',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    },
  });
  expect(response.statusCode).toBe(200);
}

function request(firm: SignedUp): ModelRequest {
  return {
    purpose: 'work',
    caller: { kind: 'human', id: firm.session.actor.id },
    reason: { code: 'test.call' },
    instructions: { type: 'text', text: 'Be brief.', dataClass: 'public' },
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi', dataClass: 'public' }] }],
  };
}

function setup(model: ReturnType<typeof createTestModel>, guard?: ModelGuard) {
  return createModelLayer({
    db: database.db,
    catalog,
    connectors: {
      claude: createTestModel({ kind: 'claude' }),
      local: createTestModel({ kind: 'local' }),
      test: model,
    },
    sleep: async () => {},
    ...(guard ? { guard } : {}),
  });
}

const usageOf = async (firm: SignedUp) =>
  (await eventsOf(firm.session.tenant.id))
    .filter((event) => event.name.startsWith('model_call.'))
    .map((event) => (event.payload as { usage: unknown }).usage);

describe('model layer: token counts over all attempts', () => {
  it('adds the tokens of failed attempts to those of the successful one', async () => {
    const firm = await signUp(app);
    await useTestModel(firm);
    const model = createTestModel();
    model.script(
      { error: 'overloaded', usage: [100, 0] },
      { error: 'timeout', usage: [100, 40] },
      { text: 'Done.', usage: [100, 7] },
    );
    const settled: unknown[] = [];
    const guard: ModelGuard = {
      before: async () => ({ ok: true }),
      after: async (info) => void settled.push(info.usage),
    };
    const result = await setup(model, guard).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({
      status: 'completed',
      attempts: 3,
      usage: { inputTokens: 300, outputTokens: 47 },
    });
    expect(settled).toEqual([{ inputTokens: 300, outputTokens: 47 }]);
    expect(await usageOf(firm)).toEqual([{ input: 300, output: 47 }]);
  });

  it('reports the tokens of a call that failed in the end', async () => {
    const firm = await signUp(app);
    await useTestModel(firm);
    const model = createTestModel();
    model.script(
      { error: 'server_error', usage: [80, 2] },
      { error: 'server_error' },
      { error: 'server_error', usage: [80, null] },
    );
    const result = await setup(model).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({
      status: 'failed',
      attempts: 3,
      usage: { inputTokens: 160, outputTokens: 2 },
    });
    expect(await usageOf(firm)).toEqual([{ input: 160, output: 2 }]);
  });

  it('keeps the counts unknown when no attempt reported any', async () => {
    const firm = await signUp(app);
    await useTestModel(firm);
    const model = createTestModel();
    model.script({ error: 'bad_request' });
    const result = await setup(model).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({
      status: 'failed',
      usage: { inputTokens: null, outputTokens: null },
    });
    expect(await usageOf(firm)).toEqual([{ input: null, output: null }]);
  });
});
