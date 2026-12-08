import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Access to the data of exactly one tenant. Obtained only through
 * `withTenant`; queries additionally filter by `tenantId` (first line of
 * defence), row level security in the database is the second.
 */
export interface TenantScope {
  readonly tenantId: string;
  readonly tx: Transaction;
}

export interface DatabaseHandle {
  db: Database;
  close(): Promise<void>;
}

/** Connects as the application role (APP_DATABASE_URL), never as the owner. */
export function connectDatabase(appDatabaseUrl: string): DatabaseHandle {
  const pool = new pg.Pool({ connectionString: appDatabaseUrl, max: 10 });
  const db = drizzle({ client: pool, schema });
  return { db, close: () => pool.end() };
}

/**
 * The only way to touch tenant data: one transaction in which the database
 * knows the tenant (`app.tenant_id`), so row level security filters every
 * statement, even one that forgets its own filter.
 */
export async function withTenant<T>(
  db: Database,
  tenantId: string,
  fn: (scope: TenantScope) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return fn({ tenantId, tx });
  });
}
