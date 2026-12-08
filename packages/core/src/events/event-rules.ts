/**
 * Rules for events (Roadmap/README.md, "Ereignisse"). The event store in the
 * server enforces them before it writes; the database repeats the name check.
 */

/** Object and past-tense verb, lower case, separated by dots: `tenant.created`. */
export const EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

export function isEventName(name: string): boolean {
  return EVENT_NAME_PATTERN.test(name);
}

/** Data classes of the concept (section 5.7). Their effect follows in Task_09. */
export const DATA_CLASSES = [
  'public',
  'internal',
  'confidential',
  'strictly_confidential',
] as const;
export type DataClass = (typeof DATA_CLASSES)[number];
/** Cautious default: an event nobody classified is treated as confidential. */
export const DEFAULT_DATA_CLASS: DataClass = 'confidential';

/** Who caused an event: a human, an agent (both actors) or the system itself. */
export const EVENT_ACTOR_KINDS = ['human', 'agent', 'system'] as const;
export type EventActorKind = (typeof EVENT_ACTOR_KINDS)[number];
/** The originator of an event: an actor by its id, or the system without one. */
export type EventActor = { kind: 'human' | 'agent'; id: string } | { kind: 'system' };

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type EventDataCheck =
  { ok: true } | { ok: false; problem: 'free_text' | 'unsafe_number' | 'secret'; path: string };

/**
 * Strings allowed in the hashed payload: identifiers, codes and references
 * (letters, digits, `_ . : -`, no blanks, no `@`). Names, e-mail addresses and
 * free text go into the unhashed details, so they can be deleted later without
 * breaking the hash chain.
 */
const REFERENCE_PATTERN = /^[A-Za-z0-9_.:-]{0,200}$/;
/** Field names that hint at secrets. Secrets never appear in an event. */
const SECRET_KEY_PATTERN = /password|passwd|secret|token|session|credential|api_?key/i;

function check(value: JsonValue, path: string, hashed: boolean): EventDataCheck {
  if (typeof value === 'string') {
    return !hashed || REFERENCE_PATTERN.test(value)
      ? { ok: true }
      : { ok: false, problem: 'free_text', path };
  }
  if (typeof value === 'number') {
    return Number.isSafeInteger(value)
      ? { ok: true }
      : { ok: false, problem: 'unsafe_number', path };
  }
  if (value === null || typeof value === 'boolean') return { ok: true };
  const entries: [string, JsonValue][] = Array.isArray(value)
    ? value.map((item, index) => [String(index), item])
    : Object.entries(value);
  for (const [key, item] of entries) {
    const itemPath = path === '' ? key : `${path}.${key}`;
    if (!Array.isArray(value) && SECRET_KEY_PATTERN.test(key)) {
      return { ok: false, problem: 'secret', path: itemPath };
    }
    const result = check(item, itemPath, hashed);
    if (!result.ok) return result;
  }
  return { ok: true };
}

/** Checks the hashed payload: only references, codes, safe integers, booleans, null. */
export function checkEventPayload(payload: JsonObject): EventDataCheck {
  return check(payload, '', true);
}

/** Checks the unhashed details: any text, but no secrets and only safe integers. */
export function checkEventDetails(details: JsonObject): EventDataCheck {
  return check(details, '', false);
}
