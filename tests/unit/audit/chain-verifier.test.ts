import { describe, expect, it } from 'vitest';
import { eventHash, GENESIS_HASH } from '../../../apps/server/src/events/event-hash.ts';
import { verifyChain, type ChainRow } from '../../../tools/audit/chain-verifier.ts';

const TENANT = '0e9c6f0b-1b7a-4c1f-9e77-6d7d2c4a1b2c';

/** Builds a valid chain with the hash function of the writer (apps/server). */
function chain(length: number): ChainRow[] {
  const rows: ChainRow[] = [];
  let prevHash = GENESIS_HASH;
  for (let seq = 1; seq <= length; seq++) {
    const row = {
      tenantId: TENANT,
      seq,
      id: `00000000-0000-4000-8000-00000000000${seq}`,
      name: seq === 1 ? 'tenant.created' : 'probe.recorded',
      actorKind: seq % 2 === 0 ? 'system' : 'human',
      actorId: seq % 2 === 0 ? null : '11111111-1111-4111-8111-111111111111',
      subjectType: 'probe',
      subjectId: `p-${seq}`,
      causedBy: seq > 1 ? `00000000-0000-4000-8000-00000000000${seq - 1}` : null,
      dataClass: 'confidential',
      payload: { zeta: [1, { b: true, a: null }], alpha: 'x:y', amountCents: 1_248_000 + seq },
      occurredAt: `2026-12-08T08:0${seq}:00.123Z`,
      simulatedAt: seq === 3 ? '2027-01-01T00:00:00.000Z' : null,
      prevHash,
    };
    const hash = eventHash({
      ...row,
      occurredAt: new Date(row.occurredAt),
      simulatedAt: row.simulatedAt ? new Date(row.simulatedAt) : null,
    });
    rows.push({ ...row, hash });
    prevHash = hash;
  }
  return rows;
}

describe('chain verifier (own implementation of the hash rule)', () => {
  it('agrees with the writer: an untouched chain is valid', () => {
    expect(verifyChain(TENANT, chain(5))).toEqual({ tenantId: TENANT, ok: true, events: 5 });
    expect(verifyChain(TENANT, [])).toEqual({ tenantId: TENANT, ok: true, events: 0 });
  });

  it('reports a changed field as a hash mismatch of exactly that event', () => {
    for (const change of [
      (row: ChainRow) => ({ ...row, name: 'probe.changed' }),
      (row: ChainRow) => ({ ...row, payload: { ...row.payload, amountCents: 1 } }),
      (row: ChainRow) => ({ ...row, actorId: '22222222-2222-4222-8222-222222222222' }),
      (row: ChainRow) => ({ ...row, occurredAt: '2026-12-08T08:03:00.124Z' }),
      (row: ChainRow) => ({ ...row, dataClass: 'public' }),
    ]) {
      const rows = chain(5);
      rows[2] = change(rows[2]!);
      const result = verifyChain(TENANT, rows);
      expect(result).toMatchObject({
        ok: false,
        break: { seq: 3, eventId: rows[2]!.id, problem: 'hash_mismatch', found: rows[2]!.hash },
      });
      if (!result.ok) expect(result.break.expected).not.toBe(rows[2]!.hash);
    }
  });

  it('ignores the order of keys in the payload, as the database does', () => {
    const rows = chain(2);
    rows[1] = {
      ...rows[1]!,
      payload: { amountCents: 1_248_002, alpha: 'x:y', zeta: [1, { a: null, b: true }] },
    };
    expect(verifyChain(TENANT, rows).ok).toBe(true);
  });

  it('reports a deleted event at its own position', () => {
    const rows = chain(5);
    const deleted = rows.splice(1, 1)[0]!;
    expect(verifyChain(TENANT, rows)).toEqual({
      tenantId: TENANT,
      ok: false,
      events: 2,
      break: {
        seq: 2,
        eventId: null,
        problem: 'missing_event',
        expected: rows[0]!.hash,
        found: deleted.hash,
      },
    });
  });

  it('reports a chain whose first event does not start at the genesis value', () => {
    const rows = chain(3)
      .slice(1)
      .map((row, index) => ({ ...row, seq: index + 1 }));
    expect(verifyChain(TENANT, rows)).toMatchObject({
      ok: false,
      break: { seq: 1, problem: 'prev_hash_mismatch', expected: GENESIS_HASH },
    });
  });
});
