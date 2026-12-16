import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  SELECTABLE_AGENT_TOOLS,
  type Connector,
  type SessionView,
} from '@industryfour/core';
import { allowAll } from '../../../apps/server/src/actions/catalog.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, sessionCookieOf, tenantInput } from '../../support/app.ts';

// Task_17: a simulated company can load no real connection and store no
// credentials: not through the UI (which only has the API), not through the
// API, not through a tool of an agent. Even a server that has a real variant
// registered hands it to no simulated company.

const realBank: Connector = { kind: 'bank', variant: 'real' };
const simulatedMarket: Connector = { kind: 'market', variant: 'simulated' };
const CREDENTIALS = /credential|secret|connector|api[-_]?key|zugang|password-store|token/i;

let app: App;
beforeAll(async () => {
  app = await createTestApp({
    connectors: { simulated: { market: simulatedMarket }, real: { bank: realBank } },
  });
});
afterAll(async () => {
  await app.close();
});

async function scenarioCompany() {
  const reply = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: tenantInput({ scenario: 'schraubenhersteller' }),
  });
  expect(reply.statusCode).toBe(201);
  return {
    session: reply.json<SessionView>(),
    cookie: sessionCookieOf(reply.headers['set-cookie']),
  };
}

describe('connector lock of a simulated company', () => {
  it('gets only simulated variants, never the real one', async () => {
    const { session } = await scenarioCompany();
    expect(session.tenant.operatingMode).toBe('simulation');
    expect(app.connectors.forCompany(session.tenant, 'market')).toEqual(simulatedMarket);
    expect(app.connectors.forCompany(session.tenant, 'bank')).toBeNull();
    // Counter-check: a live company would get the real one.
    expect(app.connectors.forCompany({ operatingMode: 'live' }, 'bank')).toEqual(realBank);
  });

  it('has no route that loads a connection or stores credentials', async () => {
    const { cookie } = await scenarioCompany();
    const offending = app.routeCatalog.filter((route) => CREDENTIALS.test(route.url));
    expect(offending).toEqual([]);
    for (const url of ['/api/connectors', '/api/credentials', '/api/connectors/bank']) {
      const reply = await app.inject({
        method: 'POST',
        url,
        headers: { cookie },
        payload: { kind: 'bank', variant: 'real', apiKey: 'x' },
      });
      expect(reply.statusCode, url).toBe(404);
    }
  });

  it('has no action and no agent tool for connections or credentials', () => {
    // Every write runs through the catalog: no action of it touches connections or secrets.
    const catalog = buildActionCatalog({
      clock: manualClock('2026-12-16T08:00:00.000Z'),
      authorize: allowAll,
    });
    const names = catalog.describe().map((action) => action.name);
    expect(names.length).toBeGreaterThan(50);
    expect(names.filter((name) => CREDENTIALS.test(name))).toEqual([]);
    expect(SELECTABLE_AGENT_TOOLS.filter((tool) => CREDENTIALS.test(tool))).toEqual([]);
  });
});
