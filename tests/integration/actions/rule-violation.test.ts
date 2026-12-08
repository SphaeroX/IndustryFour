import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock, s } from '@industryfour/core';
import {
  allowAll,
  createActionCatalog,
  defineAction,
  InvalidInputError,
} from '../../../apps/server/src/actions/catalog.ts';
import type { App } from '../../../apps/server/src/app.ts';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import { actors } from '../../../apps/server/src/db/schema.ts';
import { createTestApp, signUp } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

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

const clock = fixedClock('2026-12-08T09:00:00.000Z');

/** Writes a change, records its event and only then finds that a business rule is broken. */
const lateRuleAction = defineAction({
  name: 'probe.create_late',
  description: 'Creates a probe agent and then refuses (test only).',
  input: s.object({ displayName: s.string({ maxLength: 50 }) }),
  permission: 'probe.create',
  events: ['probe.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const id = randomUUID();
    await ctx.scope.tx.insert(actors).values({
      id,
      tenantId: ctx.scope.tenantId,
      kind: 'agent',
      displayName: input.displayName,
      email: `${id}@probe.sim`,
      roleTitle: 'Probe',
      createdAt: ctx.clock.now(),
    });
    await ctx.record({ subject: { type: 'actor', id }, payload: { kind: 'agent' } });
    throw new InvalidInputError({ displayName: 'taken' });
  },
});

describe('business rule broken inside an action', () => {
  it('answers invalid and undoes change and event, also in a shared transaction', async () => {
    const { session } = await signUp(app);
    const tenantId = session.tenant.id;
    const before = (await eventsOf(tenantId)).length;
    const catalog = createActionCatalog({ clock, authorize: allowAll });
    catalog.register(lateRuleAction);

    const afterwards = await withTenant(database.db, tenantId, async (scope) => {
      const outcome = await catalog.execute(
        scope,
        { actor: { kind: 'human', id: session.actor.id } },
        'probe.create_late',
        { displayName: 'Zu spät' },
      );
      // The shared transaction is still usable after the refusal.
      const rows = await scope.tx.select({ id: actors.id }).from(actors);
      return { outcome, actorsSeen: rows.length };
    });

    expect(afterwards).toEqual({
      outcome: { status: 'invalid', errors: { displayName: 'taken' } },
      actorsSeen: 1,
    });
    const leftovers = await withOwnerConnection((client) =>
      client.query("select 1 from actors where tenant_id = $1 and display_name = 'Zu spät'", [
        tenantId,
      ]),
    );
    expect(leftovers.rowCount).toBe(0);
    expect(await eventsOf(tenantId)).toHaveLength(before);
  });
});
