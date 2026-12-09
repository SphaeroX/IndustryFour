import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock, s } from '@industryfour/core';
import {
  allowAll,
  createActionCatalog,
  defineAction,
  InvalidInputError,
  type Authorizer,
} from '../../../apps/server/src/actions/catalog.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestApp, signUp } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf } from '../../support/events.ts';

// Follow-up actions (Task_07): an action may ask for a follow-up that the
// system runs in the same transaction, caused by the first event of the action
// (a rejected task goes to the next candidate, whoever rejected it: a human in
// the UI, an agent in Task_12, the deadline run). A failed follow-up undoes all.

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

const follow = (fail: boolean) =>
  defineAction({
    name: 'probe.follow',
    description: 'Follow-up of the probe (test only).',
    input: s.object({ note: s.string() }),
    permission: 'probe.follow',
    events: ['probe.followed'],
    effect: 'write',
    external: false,
    approval: 'none',
    async handler(ctx, input) {
      if (fail) throw new InvalidInputError({ note: 'no_candidate' });
      await ctx.record({ subject: { type: 'probe', id: input.note } });
      return {};
    },
  });

const main = defineAction({
  name: 'probe.start',
  description: 'Starts the probe and asks for a follow-up (test only).',
  input: s.object({ note: s.string() }),
  permission: 'probe.start',
  events: ['probe.started'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    await ctx.record({ subject: { type: 'probe', id: input.note } });
    ctx.followUp('probe.follow', { note: input.note });
    return { started: true };
  },
});

function catalogWith(fail: boolean, authorize: Authorizer = allowAll) {
  const catalog = createActionCatalog({ clock, authorize });
  catalog.register(main);
  catalog.register(follow(fail));
  return catalog;
}

describe('follow-up actions', () => {
  it('runs the follow-up as the system, caused by the first event, in the same step', async () => {
    const { session } = await signUp(app);
    const tenantId = session.tenant.id;
    const outcome = await catalogWith(false).run(
      database.db,
      tenantId,
      { actor: { kind: 'human', id: session.actor.id } },
      'probe.start',
      { note: 'p1' },
    );
    expect(outcome.status).toBe('done');
    const rows = await eventsOf(tenantId);
    const started = rows.find((row) => row.name === 'probe.started')!;
    const followed = rows.find((row) => row.name === 'probe.followed')!;
    expect(started.actor_kind).toBe('human');
    expect(followed.actor_kind).toBe('system');
    expect(followed.actor_id).toBeNull();
    expect(followed.caused_by).toBe(started.id);
    expect(outcome.status === 'done' && outcome.events.map((event) => event.name)).toEqual([
      'probe.started',
      'probe.followed',
    ]);
  });

  it('undoes the whole action when the follow-up fails', async () => {
    const { session } = await signUp(app);
    const tenantId = session.tenant.id;
    const before = (await eventsOf(tenantId)).length;
    await expect(
      catalogWith(true).run(
        database.db,
        tenantId,
        { actor: { kind: 'human', id: session.actor.id } },
        'probe.start',
        { note: 'p2' },
      ),
    ).rejects.toThrow(/follow-up probe.follow/);
    expect((await eventsOf(tenantId)).length).toBe(before);
  });
});

describe('permissions of the system', () => {
  const dispatch = defineAction({
    name: 'probe.dispatch',
    description: 'Runs with a permission of the system (test only).',
    input: s.object({ note: s.string() }),
    permission: 'task.dispatch',
    events: ['probe.dispatched'],
    effect: 'write',
    external: false,
    approval: 'none',
    async handler(ctx, input) {
      await ctx.record({ subject: { type: 'probe', id: input.note } });
      return {};
    },
  });

  it('lets only the system run them, not even the top of the company', async () => {
    const { session } = await signUp(app);
    const catalog = createActionCatalog({ clock, authorize: rightsAuthorizer });
    catalog.register(dispatch);
    const run = (actor: Parameters<typeof catalog.run>[2]['actor']) =>
      catalog.run(database.db, session.tenant.id, { actor }, 'probe.dispatch', { note: 'p3' });
    expect(await run({ kind: 'human', id: session.actor.id })).toEqual({
      status: 'denied',
      reason: 'system_only',
    });
    expect((await run({ kind: 'system' })).status).toBe('done');
  });

  it('refuses the system the permissions of humans and agents', async () => {
    const { session } = await signUp(app);
    const catalog = createActionCatalog({ clock, authorize: rightsAuthorizer });
    catalog.register({ ...dispatch, name: 'probe.goal', permission: 'goal.create' });
    expect(
      await catalog.run(
        database.db,
        session.tenant.id,
        { actor: { kind: 'system' } },
        'probe.goal',
        {
          note: 'p4',
        },
      ),
    ).toEqual({ status: 'denied', reason: 'unknown_actor' });
  });
});
