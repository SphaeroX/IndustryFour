import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SessionView } from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, signUp } from '../../support/app.ts';

// Nacharbeiten zum Agentenkern (B5): the page shows dates and times in the time
// zone of the company (tenants.time_zone); the session carries it.

let app: App;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});

describe('time zone of the company', () => {
  it('comes with the session', async () => {
    const firm = await signUp(app);
    expect(firm.session.tenant.timeZone).toBe('Europe/Berlin');
    const reply = await app.inject({
      method: 'GET',
      url: '/api/session',
      headers: { cookie: firm.cookie },
    });
    expect(reply.json<SessionView>().tenant.timeZone).toBe('Europe/Berlin');
  });
});
