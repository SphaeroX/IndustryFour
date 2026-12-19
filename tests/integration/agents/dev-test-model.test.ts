import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, signUp, type SignedUp } from '../../support/app.ts';

// Nacharbeiten zum Agentenkern (A2): the browser tests share one script of the
// test model across the server. A test holds the script lock until every step it
// wrote is used; it reads how many are left through the development route.

let app: App;
let model: TestModel;
let firm: SignedUp;

beforeAll(async () => {
  model = createTestModel();
  app = await createTestApp({
    devTestModelScript: true,
    modelConnectors: {
      claude: createTestModel({
        kind: 'claude',
        status: { available: false, reason: 'missing_key' },
      }),
      local: createTestModel({
        kind: 'local',
        status: { available: false, reason: 'missing_url' },
      }),
      test: model,
    },
  });
  firm = await signUp(app);
});

afterAll(async () => {
  await app.close();
});

describe('development route of the test model script', () => {
  it('reports the steps not used yet', async () => {
    model.reset();
    const empty = await app.inject({
      method: 'GET',
      url: '/api/dev/test-model/script',
      headers: { cookie: firm.cookie },
    });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({ remaining: 0 });

    const scripted = await app.inject({
      method: 'POST',
      url: '/api/dev/test-model/script',
      headers: { cookie: firm.cookie },
      payload: { steps: [{ text: 'eins' }, { text: 'zwei' }] },
    });
    expect(scripted.statusCode).toBe(200);

    const pending = await app.inject({
      method: 'GET',
      url: '/api/dev/test-model/script',
      headers: { cookie: firm.cookie },
    });
    expect(pending.json()).toEqual({ remaining: 2 });
    model.reset();
  });

  it('scripts only for the company of the session', async () => {
    model.reset();
    const other = await signUp(app);
    await app.inject({
      method: 'POST',
      url: '/api/dev/test-model/script',
      headers: { cookie: firm.cookie },
      payload: { steps: [{ text: 'nur für die erste Firma' }] },
    });
    const elsewhere = await app.inject({
      method: 'GET',
      url: '/api/dev/test-model/script',
      headers: { cookie: other.cookie },
    });
    expect(elsewhere.json()).toEqual({ remaining: 0 });
    expect(model.remaining(firm.session.tenant.id)).toBe(1);
    expect(model.remaining()).toBe(0);
    model.reset();
  });

  it('answers 401 without a session', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/dev/test-model/script' });
    expect(response.statusCode).toBe(401);
  });
});
