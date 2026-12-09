import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock, s } from '@industryfour/core';
import {
  ActionWithoutEventError,
  allowAll,
  createActionCatalog,
  defineAction,
} from '../../../apps/server/src/actions/catalog.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { createTestApp, signUp } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';

// Task_12: a read-only action (an agent tool such as `task.view`) records no
// event; the tool call itself is in the audit trail of the run. The run of an
// agent reaches the handler (message chains).

let app: App;
let database: DatabaseHandle;
beforeAll(async () => {
  app = await createTestApp();
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

const clock = fixedClock('2026-12-09T09:00:00.000Z');

function probe(effect: 'read' | 'write') {
  return defineAction({
    name: 'probe.look',
    description: 'Looks (test only).',
    input: s.object({ what: s.string({ maxLength: 20 }) }),
    permission: 'probe.look',
    events: ['probe.looked'],
    effect,
    external: false,
    approval: 'none',
    async handler(ctx, input) {
      return { saw: input.what, run: ctx.run ?? null };
    },
  });
}

describe('read-only actions', () => {
  it('finish without an event; a writing action without one still fails', async () => {
    const firm = await signUp(app);
    const reader = createActionCatalog({ clock, authorize: allowAll });
    reader.register(probe('read'));
    const actor = { kind: 'human' as const, id: firm.session.actor.id };
    const outcome = await reader.run(database.db, firm.session.tenant.id, { actor }, 'probe.look', {
      what: 'Lager',
    });
    expect(outcome).toEqual({ status: 'done', result: { saw: 'Lager', run: null }, events: [] });

    const writer = createActionCatalog({ clock, authorize: allowAll });
    writer.register(probe('write'));
    await expect(
      writer.run(database.db, firm.session.tenant.id, { actor }, 'probe.look', { what: 'x' }),
    ).rejects.toThrow(ActionWithoutEventError);
  });

  it('see the run of the agent that called them', async () => {
    const firm = await signUp(app);
    const reader = createActionCatalog({ clock, authorize: allowAll });
    reader.register(probe('read'));
    const run = { runId: '11111111-1111-4111-8111-111111111111', chainDepth: 2 };
    const outcome = await reader.run(
      database.db,
      firm.session.tenant.id,
      { actor: { kind: 'human', id: firm.session.actor.id }, run },
      'probe.look',
      { what: 'Lager' },
    );
    expect(outcome.status === 'done' && outcome.result).toEqual({ saw: 'Lager', run });
  });
});
