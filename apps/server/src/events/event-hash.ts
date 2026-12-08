import { createHash } from 'node:crypto';
import type { JsonValue } from '@industryfour/core';

/**
 * Hash rule of the event chain, version 1 (Roadmap/README.md, "Gehashte Felder").
 * The audit program (tools/audit) implements the same rule on its own on purpose;
 * a change here needs a new version there and in the README.
 */
export const HASH_VERSION = 'i4-event-v1';

/** Predecessor of the first event of every tenant. */
export const GENESIS_HASH = '0'.repeat(64);

export interface HashedEventFields {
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
  payload: JsonValue;
  occurredAt: Date;
  simulatedAt: Date | null;
  prevHash: string;
}

/** JSON with object keys sorted by code unit, no blanks. Arrays keep their order. */
export function canonicalJson(value: JsonValue): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key]!)}`).join(',')}}`;
}

/** The hashed part in fixed order. The unhashed details are deliberately missing. */
export function hashedPart(fields: HashedEventFields): JsonValue[] {
  return [
    HASH_VERSION,
    fields.tenantId,
    String(fields.seq),
    fields.id,
    fields.name,
    fields.actorKind,
    fields.actorId,
    fields.subjectType,
    fields.subjectId,
    fields.causedBy,
    fields.dataClass,
    fields.payload,
    fields.occurredAt.toISOString(),
    fields.simulatedAt ? fields.simulatedAt.toISOString() : null,
    fields.prevHash,
  ];
}

export function eventHash(fields: HashedEventFields): string {
  return createHash('sha256')
    .update(canonicalJson(hashedPart(fields)), 'utf8')
    .digest('hex');
}
