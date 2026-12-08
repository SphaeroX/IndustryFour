import { createHash } from 'node:crypto';

/**
 * Audit program for the event chain (npm run audit:verify). Deliberately its own
 * small implementation of the hash rule in Roadmap/README.md ("Gehashte Felder",
 * version i4-event-v1), independent of the writer in apps/server/src/events, so
 * that a fault in the writer cannot confirm itself. It imports nothing from the
 * application (ESLint rule "auditBoundary").
 */

const RULE_VERSION = 'i4-event-v1';
const START_VALUE = '0000000000000000000000000000000000000000000000000000000000000000';

/** One event as read from the database; times as ISO 8601 with milliseconds, UTC. */
export interface ChainRow {
  tenantId: string;
  seq: number;
  id: string;
  name: string;
  actorKind: string;
  actorId: string | null;
  subjectType: string;
  subjectId: string;
  causedBy: string | null;
  dataClass: string;
  payload: Record<string, unknown>;
  occurredAt: string;
  simulatedAt: string | null;
  prevHash: string;
  hash: string;
}

export interface ChainBreak {
  /** Position of the first event that does not fit. */
  seq: number;
  /** Its id; null if the event at this position is missing. */
  eventId: string | null;
  problem: 'hash_mismatch' | 'prev_hash_mismatch' | 'missing_event';
  /** hash_mismatch: recomputed hash. Otherwise: hash of the last valid predecessor. */
  expected: string;
  /** hash_mismatch: stored hash. Otherwise: the predecessor hash the next stored event names. */
  found: string;
}

export type ChainResult =
  | { tenantId: string; ok: true; events: number }
  | { tenantId: string; ok: false; events: number; break: ChainBreak };

/** Stable JSON: keys of every object in code unit order, no whitespace. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return item;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(item).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      sorted[key] = (item as Record<string, unknown>)[key];
    }
    return sorted;
  });
}

function recompute(row: ChainRow): string {
  const fields = [
    RULE_VERSION,
    row.tenantId,
    `${row.seq}`,
    row.id,
    row.name,
    row.actorKind,
    row.actorId,
    row.subjectType,
    row.subjectId,
    row.causedBy,
    row.dataClass,
    row.payload,
    row.occurredAt,
    row.simulatedAt,
    row.prevHash,
  ];
  return createHash('sha256').update(stableJson(fields)).digest('hex');
}

/**
 * Checks the events of one tenant, fed in `seq` order, one at a time (the log
 * can be larger than the memory). Stops at the first break.
 * Not detectable without an anchor outside the system (later, Konzept 5.5):
 * removing the newest events, or rewriting the whole rest of the chain.
 */
export class ChainChecker {
  private expectedSeq = 1;
  private predecessor = START_VALUE;
  private count = 0;
  private found: ChainBreak | null = null;

  readonly tenantId: string;

  constructor(tenantId: string) {
    this.tenantId = tenantId;
  }

  /** Returns false once a break was found; later rows are ignored. */
  add(row: ChainRow): boolean {
    if (this.found) return false;
    this.count++;
    this.found = this.check(row);
    if (this.found) return false;
    this.predecessor = row.hash;
    this.expectedSeq++;
    return true;
  }

  result(): ChainResult {
    return this.found
      ? { tenantId: this.tenantId, ok: false, events: this.count, break: this.found }
      : { tenantId: this.tenantId, ok: true, events: this.count };
  }

  private check(row: ChainRow): ChainBreak | null {
    if (row.seq !== this.expectedSeq) {
      return {
        seq: this.expectedSeq,
        eventId: null,
        problem: 'missing_event',
        expected: this.predecessor,
        found: row.prevHash,
      };
    }
    if (row.prevHash !== this.predecessor) {
      return {
        seq: row.seq,
        eventId: row.id,
        problem: 'prev_hash_mismatch',
        expected: this.predecessor,
        found: row.prevHash,
      };
    }
    const hash = recompute(row);
    if (hash !== row.hash) {
      return {
        seq: row.seq,
        eventId: row.id,
        problem: 'hash_mismatch',
        expected: hash,
        found: row.hash,
      };
    }
    return null;
  }
}

export function verifyChain(tenantId: string, rows: Iterable<ChainRow>): ChainResult {
  const checker = new ChainChecker(tenantId);
  for (const row of rows) if (!checker.add(row)) break;
  return checker.result();
}
