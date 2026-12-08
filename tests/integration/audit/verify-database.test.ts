import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../../apps/server/src/app.ts';
import { verifyDatabase } from '../../../tools/audit/verify-database.ts';
import { createTestApp, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { testOwnerUrl } from '../../support/database.ts';
import { eventsOf, whileTampered } from '../../support/events.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const run = promisify(execFile);

let app: App;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});

/** A tenant with four events: tenant.created, actor.created, two logins. */
async function tenantWithFourEvents(): Promise<string> {
  const { session, email } = await signUp(app);
  for (let i = 0; i < 2; i++) {
    await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email, password: TEST_PASSWORD },
    });
  }
  return session.tenant.id;
}

async function verify(tenantId: string) {
  const [result] = await verifyDatabase(testOwnerUrl(), { tenantId });
  return result!;
}

describe('audit program (npm run audit:verify)', () => {
  it('reports an untouched chain as intact', async () => {
    const tenantId = await tenantWithFourEvents();
    expect(await verify(tenantId)).toEqual({ tenantId, ok: true, events: 4 });
  });

  it('reads a chain of ten and more events in numeric order', async () => {
    const { session, email } = await signUp(app);
    for (let i = 0; i < 10; i++) {
      await app.inject({
        method: 'POST',
        url: '/api/session',
        payload: { email, password: TEST_PASSWORD },
      });
    }
    const tenantId = session.tenant.id;
    expect(await verify(tenantId)).toEqual({ tenantId, ok: true, events: 12 });
  });

  it('finds an event changed past the protection layer as the first break', async () => {
    const tenantId = await tenantWithFourEvents();
    const third = (await eventsOf(tenantId))[2]!;
    await whileTampered(
      tenantId,
      `update events set payload = '{"action":"tenant.create"}' where tenant_id = $1 and seq = 3`,
      async () => {
        expect(await verify(tenantId)).toMatchObject({
          tenantId,
          ok: false,
          break: { seq: 3, eventId: third.id, problem: 'hash_mismatch', found: third.hash },
        });
      },
    );
    expect(await verify(tenantId)).toMatchObject({ ok: true, events: 4 });
  });

  it('finds a deleted event at its position', async () => {
    const tenantId = await tenantWithFourEvents();
    const events = await eventsOf(tenantId);
    await whileTampered(
      tenantId,
      'delete from events where tenant_id = $1 and seq = 2',
      async () => {
        expect(await verify(tenantId)).toMatchObject({
          ok: false,
          break: {
            seq: 2,
            eventId: null,
            problem: 'missing_event',
            expected: events[0]!.hash,
            found: events[1]!.hash,
          },
        });
      },
    );
  });

  it('finds a changed time and a changed originator', async () => {
    for (const statement of [
      "update events set occurred_at = occurred_at + interval '1 second' where tenant_id = $1 and seq = 4",
      "update events set actor_kind = 'system', actor_id = null where tenant_id = $1 and seq = 4",
    ]) {
      const tenantId = await tenantWithFourEvents();
      await whileTampered(tenantId, statement, async () => {
        expect(await verify(tenantId), statement).toMatchObject({
          ok: false,
          break: { seq: 4, problem: 'hash_mismatch' },
        });
      });
    }
  });

  it('accepts removed personal details: they are not part of the hash', async () => {
    const tenantId = await tenantWithFourEvents();
    await whileTampered(
      tenantId,
      `update events set details = '{}' where tenant_id = $1`,
      async () => {
        expect(await verify(tenantId)).toMatchObject({ ok: true, events: 4 });
      },
    );
  });

  it('checks all tenants when no tenant is given', async () => {
    const intact = await tenantWithFourEvents();
    const broken = await tenantWithFourEvents();
    await whileTampered(broken, 'delete from events where tenant_id = $1 and seq = 1', async () => {
      const results = await verifyDatabase(testOwnerUrl());
      expect(results.find((result) => result.tenantId === intact)).toMatchObject({ ok: true });
      expect(results.find((result) => result.tenantId === broken)).toMatchObject({
        ok: false,
        break: { seq: 1, problem: 'missing_event' },
      });
    });
  });

  it('runs as a command without the application and signals the result in its exit code', async () => {
    const intact = await tenantWithFourEvents();
    const env = { ...process.env, DATABASE_URL: testOwnerUrl() };
    const ok = await run('node', ['tools/audit/cli.ts', '--tenant', intact], { cwd: ROOT, env });
    expect(ok.stdout).toContain(`OK      tenant ${intact}: 4 events`);

    const broken = await tenantWithFourEvents();
    await whileTampered(
      broken,
      "update events set name = 'actor.changed' where tenant_id = $1 and seq = 2",
      async () => {
        const failure = await run('node', ['tools/audit/cli.ts', '--tenant', broken], {
          cwd: ROOT,
          env,
        }).then(
          () => null,
          (error: { code: number; stdout: string }) => error,
        );
        expect(failure?.code).toBe(1);
        expect(failure?.stdout).toMatch(
          new RegExp(`BROKEN  tenant ${broken}: event 2 \\(.+\\) hash_mismatch`),
        );
      },
    );
  });
});
