import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { passwordOf, userOf } from './connection-urls.ts';

/** Database role of the application. Fixed, because the migrations grant rights to it. */
export const APP_ROLE = 'industryfour_app';
/** Read-only role of the audit program (npm run audit:verify), created by 0004_permissions.sql. */
export const AUDIT_ROLE = 'industryfour_audit';

const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));
/** Any constant works; it only keeps two migration runs from overlapping. */
const MIGRATION_LOCK_KEY = 4_031_003;

/**
 * Creates or updates the application role and applies all pending SQL migrations
 * in file name order, each in its own transaction. Runs as the owner role. With
 * `auditUrl` (AUDIT_DATABASE_URL) the audit role may log in with its password.
 */
export async function migrate(
  ownerUrl: string,
  appUrl: string,
  auditUrl?: string,
): Promise<string[]> {
  if (userOf(appUrl) !== APP_ROLE) {
    throw new Error(`APP_DATABASE_URL must use the role ${APP_ROLE}`);
  }
  if (auditUrl !== undefined && userOf(auditUrl) !== AUDIT_ROLE) {
    throw new Error(`AUDIT_DATABASE_URL must use the role ${AUDIT_ROLE}`);
  }
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await ensureAppRole(client, passwordOf(appUrl));
    await client.query(`create table if not exists schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )`);
    const applied = new Set(
      (await client.query<{ name: string }>('select name from schema_migrations')).rows.map(
        (row) => row.name,
      ),
    );
    const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();
    const newlyApplied: string[] = [];
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(MIGRATIONS_DIR + file, 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into schema_migrations (name) values ($1)', [file]);
        await client.query('commit');
      } catch (error) {
        await client.query('rollback');
        throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
      }
      newlyApplied.push(file);
    }
    if (auditUrl !== undefined) {
      // The role itself comes from the migration; here it only gets its login.
      await client.query(
        `alter role ${AUDIT_ROLE} with login password ${client.escapeLiteral(passwordOf(auditUrl))}`,
      );
    }
    return newlyApplied;
  } finally {
    await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

async function ensureAppRole(client: pg.Client, password: string): Promise<void> {
  const exists = await client.query('select 1 from pg_roles where rolname = $1', [APP_ROLE]);
  const verb = exists.rowCount === 0 ? 'create' : 'alter';
  // Roles are cluster-wide; the password comes from APP_DATABASE_URL, never from the code.
  await client.query(
    `${verb} role ${APP_ROLE} with login nosuperuser nobypassrls nocreatedb nocreaterole ` +
      `password ${client.escapeLiteral(password)}`,
  );
}

/** Drops and recreates a database (tests and the e2e server use their own databases). */
export async function recreateDatabase(ownerUrl: string, databaseName: string): Promise<void> {
  if (!/^[a-z0-9_]+$/.test(databaseName)) throw new Error('Invalid database name');
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query(`drop database if exists ${databaseName} with (force)`);
    await client.query(`create database ${databaseName}`);
  } finally {
    await client.end();
  }
}
