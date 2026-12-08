import pg from 'pg';
import { testOwnerUrl } from './database.ts';

export interface EventRow {
  tenant_id: string;
  seq: string;
  id: string;
  name: string;
  actor_kind: string;
  actor_id: string | null;
  subject_type: string;
  subject_id: string;
  caused_by: string | null;
  data_class: string;
  payload: Record<string, unknown>;
  details: Record<string, unknown>;
  occurred_at: Date;
  simulated_at: Date | null;
  prev_hash: string;
  hash: string;
}

/** Runs a callback as the owner role, i.e. past row level security (test inspection only). */
export async function withOwnerConnection<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: testOwnerUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** All events of a tenant in chain order, read as owner. */
export async function eventsOf(tenantId: string): Promise<EventRow[]> {
  return withOwnerConnection(async (client) => {
    const result = await client.query<EventRow>(
      'select * from events where tenant_id = $1 order by seq',
      [tenantId],
    );
    return result.rows;
  });
}

/**
 * Changes the log past the protection layer, as an attacker with database
 * access would: as owner, with the append-only triggers switched off for this
 * transaction only (session_replication_role), so parallel tests are unaffected.
 */
export async function tamperWithEvents(sql: string, params: unknown[]): Promise<void> {
  await withOwnerConnection(async (client) => {
    await client.query('begin');
    try {
      await client.query('set local session_replication_role = replica');
      await client.query(sql, params);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    }
  });
}
