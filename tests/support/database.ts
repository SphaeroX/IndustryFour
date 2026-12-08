import pg from 'pg';
import { withDatabaseName } from '../../apps/server/src/db/connection-urls.ts';
import { env } from './env.ts';

/** Integration tests run against their own database, recreated for every test run. */
export const TEST_DATABASE = 'industryfour_test';

export function testOwnerUrl(): string {
  return withDatabaseName(env('DATABASE_URL'), TEST_DATABASE);
}

export function testAppUrl(): string {
  return withDatabaseName(env('APP_DATABASE_URL'), TEST_DATABASE);
}

/** Runs a callback on a single connection as the application role (row level security applies). */
export async function withAppConnection<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: testAppUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}
