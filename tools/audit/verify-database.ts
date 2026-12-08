import pg from 'pg';
import { ChainChecker, type ChainResult, type ChainRow } from './chain-verifier.ts';

const BATCH = 1000;

interface DbRow {
  seq: string;
  id: string;
  name: string;
  actor_kind: string;
  actor_id: string | null;
  subject_type: string;
  subject_id: string;
  caused_by: string | null;
  data_class: string;
  payload: string;
  occurred_at: string;
  simulated_at: string | null;
  prev_hash: string;
  hash: string;
}

// Times as text in the fixed form of the hash rule, payload as JSON text: the
// program depends on no driver conversion.
const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;
const SELECT = `
  select seq::text, id::text, name, actor_kind, actor_id::text, subject_type, subject_id,
         caused_by::text, data_class, payload::text,
         to_char(occurred_at at time zone 'UTC', ${ISO}) as occurred_at,
         to_char(simulated_at at time zone 'UTC', ${ISO}) as simulated_at,
         prev_hash, hash
  from events
  where tenant_id = $1 and events.seq > $2
  order by events.seq
  limit ${BATCH}`;
// "events.seq" on purpose: plain "seq" in order by would mean the text alias
// above and sort 10 before 2.

/**
 * Reads the chains straight from the database, as the owner role (past row
 * level security), without starting the application, and checks them.
 */
export async function verifyDatabase(
  ownerUrl: string,
  options: { tenantId?: string } = {},
): Promise<ChainResult[]> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    // One snapshot for the whole run, so that new events cannot shift the view.
    await client.query('begin isolation level repeatable read read only');
    const tenants = options.tenantId
      ? [options.tenantId]
      : (await client.query<{ id: string }>('select id::text from tenants order by id')).rows.map(
          (row) => row.id,
        );
    const results: ChainResult[] = [];
    for (const tenantId of tenants) results.push(await verifyTenant(client, tenantId));
    await client.query('commit');
    return results;
  } finally {
    await client.end();
  }
}

async function verifyTenant(client: pg.Client, tenantId: string): Promise<ChainResult> {
  const checker = new ChainChecker(tenantId);
  let after = '0';
  for (;;) {
    const { rows } = await client.query<DbRow>(SELECT, [tenantId, after]);
    for (const row of rows) {
      if (!checker.add(toChainRow(tenantId, row))) return checker.result();
    }
    if (rows.length < BATCH) return checker.result();
    after = rows.at(-1)!.seq;
  }
}

function toChainRow(tenantId: string, row: DbRow): ChainRow {
  return {
    tenantId,
    seq: Number(row.seq),
    id: row.id,
    name: row.name,
    actorKind: row.actor_kind,
    actorId: row.actor_id,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    causedBy: row.caused_by,
    dataClass: row.data_class,
    payload: JSON.parse(row.payload) as Record<string, unknown>,
    occurredAt: row.occurred_at,
    simulatedAt: row.simulated_at,
    prevHash: row.prev_hash,
    hash: row.hash,
  };
}
