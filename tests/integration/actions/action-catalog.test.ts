import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock, s } from '@industryfour/core';
import {
  ActionWithoutEventError,
  allowAll,
  createActionCatalog,
  defineAction,
  type ActionCatalog,
  type Authorizer,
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

/** A probe action: creates an agent actor (a real change) and records `probe.created`. */
function probeAction(
  options: {
    failAfterInsert?: boolean;
    withoutEvent?: boolean;
    eventDetails?: Record<string, string>;
    approval?: 'none' | 'possible';
  } = {},
) {
  return defineAction({
    name: 'probe.create',
    description: 'Creates a probe agent (test only).',
    input: s.object({
      displayName: s.string({ maxLength: 50 }),
      code: s.string({ trim: false, sensitive: true }),
    }),
    permission: 'probe.create',
    events: ['probe.created'],
    effect: 'write',
    external: false,
    approval: options.approval ?? 'none',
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
      if (options.failAfterInsert) throw new Error('handler failed after the change');
      if (!options.withoutEvent) {
        await ctx.record({
          subject: { type: 'actor', id },
          payload: { kind: 'agent' },
          details: { displayName: input.displayName, ...options.eventDetails },
        });
      }
      return { id };
    },
  });
}

function catalogWith(action: ReturnType<typeof probeAction>, authorize: Authorizer = allowAll) {
  const catalog = createActionCatalog({ clock, authorize });
  catalog.register(action);
  return catalog;
}

async function newTenant() {
  const { session } = await signUp(app);
  return { tenantId: session.tenant.id, actorId: session.actor.id };
}

async function agentsNamed(tenantId: string, name: string): Promise<number> {
  return withOwnerConnection(async (client) => {
    const result = await client.query(
      "select 1 from actors where tenant_id = $1 and display_name = $2 and kind = 'agent'",
      [tenantId, name],
    );
    return result.rowCount ?? 0;
  });
}

async function run(catalog: ActionCatalog, tenantId: string, actorId: string, input: unknown) {
  return withTenant(database.db, tenantId, (scope) =>
    catalog.execute(scope, { actor: { kind: 'human', id: actorId } }, 'probe.create', input),
  );
}

describe('action catalog', () => {
  it('writes the change and its event in the same database step', async () => {
    const { tenantId, actorId } = await newTenant();
    const before = (await eventsOf(tenantId)).length;
    const outcome = await run(catalogWith(probeAction()), tenantId, actorId, {
      displayName: 'Prüf-Agent',
      code: 'probe-code-1',
    });

    expect(outcome.status).toBe('done');
    if (outcome.status !== 'done') return;
    expect(await agentsNamed(tenantId, 'Prüf-Agent')).toBe(1);
    const events = await eventsOf(tenantId);
    expect(events).toHaveLength(before + 1);
    expect(events.at(-1)).toMatchObject({
      id: outcome.events[0]!.id,
      name: 'probe.created',
      actor_kind: 'human',
      actor_id: actorId,
      subject_type: 'actor',
      subject_id: (outcome.result as { id: string }).id,
      payload: { action: 'probe.create', kind: 'agent' },
    });
    expect(events.at(-1)!.occurred_at.toISOString()).toBe('2026-12-08T09:00:00.000Z');
  });

  it('rejects invalid input and writes neither change nor event', async () => {
    const { tenantId, actorId } = await newTenant();
    const before = (await eventsOf(tenantId)).length;
    const outcome = await run(catalogWith(probeAction()), tenantId, actorId, {
      displayName: 'x'.repeat(51),
    });
    expect(outcome).toEqual({
      status: 'invalid',
      errors: { displayName: 'too_long', code: 'required' },
    });
    expect(await eventsOf(tenantId)).toHaveLength(before);
  });

  it('changes nothing when the permission check refuses', async () => {
    const { tenantId, actorId } = await newTenant();
    const before = (await eventsOf(tenantId)).length;
    const seen: unknown[] = [];
    const deny: Authorizer = async (request) => {
      seen.push(request);
      return { allowed: false, reason: 'missing_permission' };
    };
    const outcome = await run(catalogWith(probeAction(), deny), tenantId, actorId, {
      displayName: 'Abgelehnt',
      code: 'probe-code-1',
    });
    expect(outcome).toEqual({ status: 'denied', reason: 'missing_permission' });
    expect(seen).toEqual([
      {
        tenantId,
        actor: { kind: 'human', id: actorId },
        action: 'probe.create',
        permission: 'probe.create',
        input: { displayName: 'Abgelehnt', code: 'probe-code-1' },
      },
    ]);
    expect(await agentsNamed(tenantId, 'Abgelehnt')).toBe(0);
    expect(await eventsOf(tenantId)).toHaveLength(before);
  });

  it('leaves no event when the change fails, and no change when the event fails', async () => {
    const { tenantId, actorId } = await newTenant();
    const before = (await eventsOf(tenantId)).length;
    await expect(
      run(catalogWith(probeAction({ failAfterInsert: true })), tenantId, actorId, {
        displayName: 'Halb fertig',
        code: 'probe-code-1',
      }),
    ).rejects.toThrow(/handler failed/);
    await expect(
      run(catalogWith(probeAction({ eventDetails: { password: 'x' } })), tenantId, actorId, {
        displayName: 'Ohne Ereignis',
        code: 'probe-code-1',
      }),
    ).rejects.toThrow(/secret/);
    expect(await agentsNamed(tenantId, 'Halb fertig')).toBe(0);
    expect(await agentsNamed(tenantId, 'Ohne Ereignis')).toBe(0);
    expect(await eventsOf(tenantId)).toHaveLength(before);
  });

  it('refuses an action that does not write its event', async () => {
    const { tenantId, actorId } = await newTenant();
    await expect(
      run(catalogWith(probeAction({ withoutEvent: true })), tenantId, actorId, {
        displayName: 'Stumm',
        code: 'probe-code-1',
      }),
    ).rejects.toThrow(ActionWithoutEventError);
    expect(await agentsNamed(tenantId, 'Stumm')).toBe(0);
  });

  it('never writes the value of a sensitive input field into an event', async () => {
    const { tenantId, actorId } = await newTenant();
    await expect(
      run(
        catalogWith(probeAction({ eventDetails: { note: 'Code: geheim-4711' } })),
        tenantId,
        actorId,
        {
          displayName: 'Plaudertasche',
          code: 'geheim-4711',
        },
      ),
    ).rejects.toThrow(/sensitive/);
    expect(await agentsNamed(tenantId, 'Plaudertasche')).toBe(0);
  });

  it('does not run an action that may need approval (the approval flow follows in Task_08)', async () => {
    const { tenantId, actorId } = await newTenant();
    const outcome = await run(
      catalogWith(probeAction({ approval: 'possible' })),
      tenantId,
      actorId,
      {
        displayName: 'Wartet',
        code: 'probe-code-1',
      },
    );
    expect(outcome).toEqual({ status: 'approval_required' });
    expect(await agentsNamed(tenantId, 'Wartet')).toBe(0);
  });

  it('registers each name once and describes its actions with a machine-readable schema', () => {
    const catalog = catalogWith(probeAction());
    expect(() => catalog.register(probeAction())).toThrow(/already registered/);
    expect(catalog.describe()).toEqual([
      {
        name: 'probe.create',
        description: 'Creates a probe agent (test only).',
        permission: 'probe.create',
        events: ['probe.created'],
        effect: 'write',
        external: false,
        approval: 'none',
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['displayName', 'code'],
          properties: {
            displayName: { type: 'string', minLength: 1, maxLength: 50 },
            code: { type: 'string', minLength: 1, writeOnly: true },
          },
        },
      },
    ]);
    expect(catalog.get('probe.create')?.name).toBe('probe.create');
    expect(catalog.get('nothing.here')).toBeUndefined();
  });

  it('rejects names that do not follow the pattern object.verb', () => {
    const catalog = createActionCatalog({ clock, authorize: allowAll });
    expect(() => catalog.register({ ...probeAction(), name: 'Probe' })).toThrow(/name/);
    expect(() => catalog.register({ ...probeAction(), events: ['probe'] })).toThrow(/event/);
  });
});
