import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../../apps/server/src/app.ts';
import { verifyDatabase } from '../../../tools/audit/verify-database.ts';
import { createTestApp, signUp, type SignedUp } from '../../support/app.ts';
import { testAuditUrl, testOwnerUrl, withAppConnection } from '../../support/database.ts';
import { withOwnerConnection } from '../../support/events.ts';

// Second line of defence of tenant isolation (Task_06): row level security in
// PostgreSQL on every table with tenant data, and the read-only role of the
// audit program (docs/research/Task_06-rechtemodell.md, section 10).

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const run = promisify(execFile);

let app: App;
let firmA: SignedUp;
let firmB: SignedUp;
beforeAll(async () => {
  app = await createTestApp();
  firmA = await signUp(app);
  firmB = await signUp(app);
});
afterAll(async () => {
  await app.close();
});

/**
 * Tables with tenant data (a column `tenant_id`, plus `tenants` itself) that
 * lack row level security or the policy `tenant_isolation`.
 */
async function unprotectedTables(client: pg.Client): Promise<string[]> {
  const result = await client.query<{ table_name: string }>(`
    select c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and (c.relname = 'tenants' or exists (
        select 1 from pg_attribute a
        where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped))
      and (not c.relrowsecurity or not exists (
        select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'tenant_isolation'))
    order by 1`);
  return result.rows.map((row) => row.table_name);
}

async function tenantTables(client: pg.Client): Promise<string[]> {
  const result = await client.query<{ table_name: string }>(`
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'tenant_id' order by 1`);
  return result.rows.map((row) => row.table_name);
}

describe('row level security', () => {
  it('protects every table with tenant data', async () => {
    await withOwnerConnection(async (client) => {
      const tables = await tenantTables(client);
      expect(tables).toEqual(
        expect.arrayContaining(['actor_permissions', 'actors', 'events', 'org_units']),
      );
      expect(await unprotectedTables(client)).toEqual([]);
    });
  });

  it('finds a table with tenant data that is not protected (counter-check)', async () => {
    await withOwnerConnection(async (client) => {
      await client.query('begin');
      try {
        await client.query('create table forgotten (id uuid, tenant_id uuid)');
        expect(await unprotectedTables(client)).toEqual(['forgotten']);
        await client.query('alter table forgotten enable row level security');
        expect(await unprotectedTables(client)).toEqual(['forgotten']);
      } finally {
        await client.query('rollback');
      }
    });
  });

  it('shows the application role only the rows of the tenant set, none without a tenant', async () => {
    await withAppConnection(async (client) => {
      for (const table of ['actors', 'events', 'actor_permissions', 'tenants']) {
        const none = await client.query(`select * from ${table}`);
        expect(none.rowCount, table).toBe(0);
      }
      await client.query('begin');
      await client.query("select set_config('app.tenant_id', $1, true)", [firmA.session.tenant.id]);
      // Deliberately without a tenant filter: the database filters.
      const actors = await client.query<{ tenant_id: string }>('select tenant_id from actors');
      // Task_33 (changed under the user's mandate of 20.12.2026): a new company's
      // rights live in its roles; actor_permissions holds only special rights.
      const grants = await client.query<{ tenant_id: string }>(
        'select tenant_id from role_permissions',
      );
      await client.query('commit');
      expect(actors.rowCount).toBeGreaterThan(0);
      expect(grants.rowCount).toBeGreaterThan(0);
      for (const row of [...actors.rows, ...grants.rows]) {
        expect(row.tenant_id).toBe(firmA.session.tenant.id);
      }
    });
  });
});

describe('role of the audit program', () => {
  async function asAudit<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
    const client = new pg.Client({ connectionString: testAuditUrl() });
    await client.connect();
    try {
      return await fn(client);
    } finally {
      await client.end();
    }
  }

  it('is neither superuser nor allowed to bypass row level security', async () => {
    await withOwnerConnection(async (client) => {
      const role = await client.query(
        "select rolsuper, rolbypassrls, rolcanlogin from pg_roles where rolname = 'industryfour_audit'",
      );
      expect(role.rows).toEqual([{ rolsuper: false, rolbypassrls: false, rolcanlogin: true }]);
    });
  });

  it('reads the event chains of all tenants, and nothing else', async () => {
    await asAudit(async (client) => {
      const events = await client.query<{ tenant_id: string }>(
        'select distinct tenant_id from events where tenant_id = any($1)',
        [[firmA.session.tenant.id, firmB.session.tenant.id]],
      );
      expect(events.rowCount).toBe(2);
      for (const table of ['actors', 'credentials', 'sessions', 'actor_permissions']) {
        await expect(client.query(`select 1 from ${table}`), table).rejects.toThrow(
          /permission denied/,
        );
      }
    });
  });

  it('cannot write, not even an event', async () => {
    await asAudit(async (client) => {
      await expect(
        client.query(
          "insert into tenants (id, name, mail_domain, operating_mode, created_at) values (gen_random_uuid(), 'x', 'x.sim', 'simulation', now())",
        ),
      ).rejects.toThrow(/read-only|permission denied/);
      await expect(client.query('delete from events')).rejects.toThrow(
        /read-only|permission denied/,
      );
    });
  });

  it('is what npm run audit:verify uses', async () => {
    const results = await verifyDatabase(testAuditUrl(), { tenantId: firmA.session.tenant.id });
    expect(results).toEqual([{ tenantId: firmA.session.tenant.id, ok: true, events: 2 }]);

    const withoutOwner = { ...process.env };
    delete withoutOwner.DATABASE_URL;
    const ok = await run('node', ['tools/audit/cli.ts', '--tenant', firmA.session.tenant.id], {
      cwd: ROOT,
      env: { ...withoutOwner, AUDIT_DATABASE_URL: testAuditUrl() },
    });
    expect(ok.stdout).toContain(`OK      tenant ${firmA.session.tenant.id}: 2 events`);

    const withoutAudit = { ...process.env };
    delete withoutAudit.AUDIT_DATABASE_URL;
    const missing = run('node', ['tools/audit/cli.ts'], {
      cwd: ROOT,
      env: { ...withoutAudit, DATABASE_URL: testOwnerUrl() },
    });
    await expect(missing).rejects.toMatchObject({ code: 2 });
  });
});
