import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock, manualClock, type Clock } from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import {
  appendEvent,
  GENESIS_HASH,
  type NewEvent,
} from '../../../apps/server/src/events/event-store.ts';
import { createTestApp, signUp } from '../../support/app.ts';
import { testAppUrl, withAppConnection } from '../../support/database.ts';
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

const clock = fixedClock('2026-12-08T08:02:00.000Z');

function probe(overrides: Partial<NewEvent> = {}): NewEvent {
  return {
    name: 'probe.recorded',
    actor: { kind: 'system' },
    subject: { type: 'probe', id: 'p-1' },
    ...overrides,
  };
}

async function append(tenantId: string, event: NewEvent, withClock: Clock = clock) {
  return withTenant(database.db, tenantId, (scope) => appendEvent(scope, withClock, event));
}

describe('appendEvent', () => {
  it('stores all fields and gives every event the hash of its predecessor', async () => {
    const { session } = await signUp(app);
    const tenantId = session.tenant.id;
    const before = await eventsOf(tenantId);
    const first = await append(tenantId, probe({ payload: { step: 1 } }));
    const second = await append(
      tenantId,
      probe({
        name: 'probe.confirmed',
        actor: { kind: 'human', id: session.actor.id },
        subject: { type: 'actor', id: session.actor.id },
        causedBy: first.id,
        dataClass: 'internal',
        payload: { step: 2 },
        details: { note: 'Petra Lang hat bestätigt' },
      }),
    );

    const rows = await eventsOf(tenantId);
    expect(rows).toHaveLength(before.length + 2);
    const [rowFirst, rowSecond] = rows.slice(-2);
    expect(Number(rowFirst!.seq)).toBe(before.length + 1);
    expect(Number(rowSecond!.seq)).toBe(before.length + 2);
    expect(rowFirst!.prev_hash).toBe(before.at(-1)?.hash ?? GENESIS_HASH);
    expect(rowSecond!.prev_hash).toBe(rowFirst!.hash);
    expect(rowSecond).toMatchObject({
      id: second.id,
      name: 'probe.confirmed',
      actor_kind: 'human',
      actor_id: session.actor.id,
      subject_type: 'actor',
      subject_id: session.actor.id,
      caused_by: first.id,
      data_class: 'internal',
      payload: { step: 2 },
      details: { note: 'Petra Lang hat bestätigt' },
      simulated_at: null,
      hash: second.hash,
    });
    expect(rowFirst!.data_class).toBe('confidential');
  });

  it('starts the chain of a tenant with the fixed genesis value', async () => {
    const { session } = await signUp(app);
    const rows = await eventsOf(session.tenant.id);
    expect(rows[0]!.prev_hash).toBe(GENESIS_HASH);
    expect(GENESIS_HASH).toBe('0'.repeat(64));
  });

  it('takes the time exactly from the given clock', async () => {
    const { session } = await signUp(app);
    const testClock = manualClock('2031-02-03T04:05:06.789Z');
    const event = await append(session.tenant.id, probe(), testClock);
    testClock.advance(1_000);
    const later = await append(session.tenant.id, probe(), testClock);
    const rows = await eventsOf(session.tenant.id);
    expect(event.occurredAt.toISOString()).toBe('2031-02-03T04:05:06.789Z');
    expect(rows.find((row) => row.id === event.id)!.occurred_at.toISOString()).toBe(
      '2031-02-03T04:05:06.789Z',
    );
    expect(rows.find((row) => row.id === later.id)!.occurred_at.toISOString()).toBe(
      '2031-02-03T04:05:07.789Z',
    );
  });

  it('keeps the chains of two tenants independent', async () => {
    const a = (await signUp(app)).session.tenant.id;
    const b = (await signUp(app)).session.tenant.id;
    const lastOfA = (await eventsOf(a)).at(-1);
    const lastOfB = (await eventsOf(b)).at(-1);
    const inA = await append(a, probe());
    const inB = await append(b, probe());
    expect(inA.prevHash).toBe(lastOfA?.hash ?? GENESIS_HASH);
    expect(inB.prevHash).toBe(lastOfB?.hash ?? GENESIS_HASH);
    expect(inA.seq).toBe((lastOfA ? Number(lastOfA.seq) : 0) + 1);
  });

  it('writes concurrent events of one tenant into one gapless chain', async () => {
    const { session } = await signUp(app);
    const tenantId = session.tenant.id;
    const before = (await eventsOf(tenantId)).length;
    await Promise.all(
      Array.from({ length: 12 }, (_, index) => append(tenantId, probe({ payload: { index } }))),
    );
    const rows = await eventsOf(tenantId);
    expect(rows).toHaveLength(before + 12);
    rows.forEach((row, index) => {
      expect(Number(row.seq)).toBe(index + 1);
      expect(row.prev_hash).toBe(index === 0 ? GENESIS_HASH : rows[index - 1]!.hash);
    });
  });

  it('refuses free text in the hashed payload and secrets anywhere, writing nothing', async () => {
    const { session } = await signUp(app);
    const before = (await eventsOf(session.tenant.id)).length;
    await expect(
      append(session.tenant.id, probe({ payload: { displayName: 'Petra Lang' } })),
    ).rejects.toThrow(/free_text/);
    await expect(append(session.tenant.id, probe({ details: { password: 'x' } }))).rejects.toThrow(
      /secret/,
    );
    await expect(append(session.tenant.id, probe({ name: 'Probe' }))).rejects.toThrow(/name/);
    expect(await eventsOf(session.tenant.id)).toHaveLength(before);
  });
});

describe('append-only event log', () => {
  it('cannot be changed or deleted by the application role', async () => {
    const { session } = await signUp(app);
    const tenantId = session.tenant.id;
    await append(tenantId, probe());
    for (const statement of [
      "update events set name = 'probe.changed' where tenant_id = $1",
      'delete from events where tenant_id = $1',
    ]) {
      const attempt = withAppConnection(async (client) => {
        await client.query('begin');
        try {
          await client.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
          await client.query(statement, [tenantId]);
        } finally {
          await client.query('rollback');
        }
      });
      await expect(attempt, statement).rejects.toThrow(/permission denied/);
    }
  });

  it('cannot be changed, deleted or truncated even by the owner while the protection is on', async () => {
    const { session } = await signUp(app);
    const tenantId = session.tenant.id;
    for (const statement of [
      "update events set name = 'probe.changed' where tenant_id = $1",
      'delete from events where tenant_id = $1',
      'truncate events',
    ]) {
      const attempt = withOwnerConnection(async (client) => {
        await client.query('begin');
        try {
          await client.query(statement, statement.startsWith('truncate') ? [] : [tenantId]);
        } finally {
          await client.query('rollback');
        }
      });
      await expect(attempt, statement).rejects.toThrow(/append-only/);
    }
  });

  it('shows the events of tenant A not to tenant B', async () => {
    const a = (await signUp(app)).session.tenant.id;
    const b = (await signUp(app)).session.tenant.id;
    const secret = await append(a, probe());
    const seenFromB = await withTenant(database.db, b, async (scope) => {
      const result = await scope.tx.execute<{ id: string }>(
        `select id from events where id = '${secret.id}'`,
      );
      return result.rows;
    });
    expect(seenFromB).toEqual([]);
    const allFromB = await withAppConnection(async (client) => {
      await client.query('begin');
      await client.query("select set_config('app.tenant_id', $1, true)", [b]);
      const result = await client.query<{ tenant_id: string }>('select tenant_id from events');
      await client.query('commit');
      return result.rows;
    });
    expect(allFromB.every((row) => row.tenant_id === b)).toBe(true);
  });

  it('does not let tenant B append to the chain of tenant A', async () => {
    const a = (await signUp(app)).session.tenant.id;
    const b = (await signUp(app)).session.tenant.id;
    const attempt = withAppConnection(async (client) => {
      await client.query('begin');
      try {
        await client.query("select set_config('app.tenant_id', $1, true)", [b]);
        await client.query(
          `insert into events (tenant_id, seq, id, name, actor_kind, subject_type, subject_id,
             data_class, payload, details, occurred_at, prev_hash, hash)
           values ($1, 999, gen_random_uuid(), 'probe.recorded', 'system', 'probe', 'x',
             'internal', '{}', '{}', '2026-12-08T08:00:00Z', $2, $2)`,
          [a, '0'.repeat(64)],
        );
      } finally {
        await client.query('rollback');
      }
    });
    await expect(attempt).rejects.toThrow(/row-level security/);
  });
});
