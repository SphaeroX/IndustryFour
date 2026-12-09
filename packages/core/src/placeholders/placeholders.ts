import { createGlossaryMatcher, escapeRegExp, type GlossaryEntry } from './glossary.ts';
import {
  DETECTION_SOURCES,
  PLACEHOLDER_KINDS,
  PLACEHOLDER_PATTERN,
  placeholderOf,
  SUSPICIOUS_PATTERNS,
  type Detection,
  type PlaceholderKind,
} from './kinds.ts';
import { RECOGNIZERS, type Recognizer } from './recognizers.ts';

/**
 * The placeholder method (Task_10, concept 5.7): find protected items, replace
 * them by typed placeholders that stay the same within a conversation, and put
 * the plain text back into the answer. Pure functions; the table of a
 * conversation is kept by the server and never reaches a model.
 */

export interface Detector {
  detect(text: string): Detection[];
}

export function createDetector(
  glossary: readonly GlossaryEntry[],
  recognizers: readonly Recognizer[] = RECOGNIZERS,
): Detector {
  const matcher = createGlossaryMatcher(glossary);
  return {
    detect(text) {
      const all = [...matcher.find(text), ...recognizers.flatMap((find) => find(text))];
      return resolveOverlaps([...all, ...propagate(text, all)]);
    },
  };
}

/**
 * A name found once by a rule ("Fa. Kranz", "Anja Petersen" after a greeting)
 * is protected wherever else it stands in the text, with the same key; a
 * person's last name as well.
 */
function propagate(text: string, detections: readonly Detection[]): Detection[] {
  const more: Detection[] = [];
  for (const item of detections) {
    if (item.source !== 'rule' || (item.kind !== 'PERSON' && item.kind !== 'FIRMA')) continue;
    const surfaces = [item.value];
    const words = item.value.split(/\s+/);
    if (item.kind === 'PERSON' && words.length > 1 && words.at(-1)!.length >= 4) {
      surfaces.push(words.at(-1)!);
    }
    for (const surface of surfaces) {
      if (surface.length < 4) continue;
      const word = new RegExp(
        `(?<![\\p{L}\\p{N}])${escapeRegExp(surface)}(?![\\p{L}\\p{N}])`,
        'gu',
      );
      for (const hit of text.matchAll(word)) {
        more.push({ ...item, start: hit.index, end: hit.index + surface.length });
      }
    }
  }
  return more;
}

/** Longer items win; on equal length master data before patterns before rules. */
export function resolveOverlaps(detections: readonly Detection[]): Detection[] {
  const ordered = [...detections]
    .filter((item) => item.end > item.start)
    .sort(
      (a, b) =>
        b.end - b.start - (a.end - a.start) ||
        DETECTION_SOURCES.indexOf(a.source) - DETECTION_SOURCES.indexOf(b.source) ||
        a.start - b.start,
    );
  const taken: Detection[] = [];
  for (const item of ordered) {
    if (taken.some((other) => item.start < other.end && item.end > other.start)) continue;
    taken.push(item);
  }
  return taken.sort((a, b) => a.start - b.start);
}

/** One line of the table of a conversation. */
export interface PlaceholderEntry {
  placeholder: string;
  kind: PlaceholderKind;
  key: string;
  value: string;
}

export interface PlaceholderRequest {
  kind: PlaceholderKind;
  key: string;
  value: string;
}

/**
 * Gives every new key the next free placeholder of its kind. A known key keeps
 * its placeholder; no placeholder is ever given twice.
 */
export function assignPlaceholders(
  table: readonly PlaceholderEntry[],
  requests: readonly PlaceholderRequest[],
): { table: PlaceholderEntry[]; added: PlaceholderEntry[] } {
  const next = [...table];
  const added: PlaceholderEntry[] = [];
  const keys = new Set(table.map((entry) => entry.key));
  for (const request of requests) {
    if (keys.has(request.key)) continue;
    const used = next
      .filter((entry) => entry.kind === request.kind)
      .map((entry) => Number(/_(\d+)\]$/.exec(entry.placeholder)?.[1] ?? 0));
    const entry: PlaceholderEntry = {
      placeholder: placeholderOf(request.kind, Math.max(0, ...used) + 1),
      kind: request.kind,
      key: request.key,
      value: request.value,
    };
    next.push(entry);
    added.push(entry);
    keys.add(request.key);
  }
  return { table: next, added };
}

/** Replaces each detection by the placeholder of its key (the table must know all keys). */
export function applyPlaceholders(
  text: string,
  detections: readonly Detection[],
  table: readonly PlaceholderEntry[],
): string {
  const byKey = new Map(table.map((entry) => [entry.key, entry.placeholder]));
  let result = text;
  for (const item of [...detections].sort((a, b) => b.start - a.start)) {
    const placeholder = byKey.get(item.key);
    if (!placeholder) throw new Error('applyPlaceholders: key without placeholder');
    result = result.slice(0, item.start) + placeholder + result.slice(item.end);
  }
  return result;
}

/**
 * Text that already looks like a placeholder (a mail with `[KUNDE_1]`) is
 * defused before anything else, so that it can never be restored into a real
 * name: brackets become parentheses, the underscore a blank.
 */
export function defusePlaceholders(text: string): string {
  let result = text;
  for (const regex of SUSPICIOUS_PATTERNS) {
    result = result.replace(regex, (found) =>
      found.replace(/\[/g, '(').replace(/_/g, ' ').replace(/\s+/g, ' '),
    );
  }
  // A defused bracket closes with a parenthesis as well.
  return result.replace(
    new RegExp(`\\((\\s*(?:${PLACEHOLDER_KINDS.join('|')})[\\s_-]*\\d+\\s*)\\]`, 'giu'),
    '($1)',
  );
}

/** Defuse, detect, assign, replace: one text of a conversation. */
export function pseudonymizeText(
  text: string,
  detector: Detector,
  table: readonly PlaceholderEntry[],
): { text: string; table: PlaceholderEntry[]; added: PlaceholderEntry[] } {
  const safe = defusePlaceholders(text);
  const detections = detector.detect(safe);
  const assigned = assignPlaceholders(table, detections);
  return { text: applyPlaceholders(safe, detections, assigned.table), ...assigned };
}

export type RestoreResult =
  | { ok: true; text: string }
  /** `unknown`: a placeholder the table does not know; `altered`: a damaged one. */
  | { ok: false; problem: 'unknown' | 'altered' };

/**
 * Puts the plain text back. A placeholder the table does not know, or one the
 * model changed, is an error, never a guess: a guess could write a wrong name.
 */
export function restorePlaceholders(
  text: string,
  table: readonly PlaceholderEntry[],
): RestoreResult {
  const byPlaceholder = new Map(table.map((entry) => [entry.placeholder, entry.value]));
  let unknown = false;
  const restored = text.replace(PLACEHOLDER_PATTERN, (placeholder) => {
    const value = byPlaceholder.get(placeholder);
    if (value === undefined) unknown = true;
    return value ?? placeholder;
  });
  if (unknown) return { ok: false, problem: 'unknown' };
  const rest = text.replace(PLACEHOLDER_PATTERN, ' ');
  if (SUSPICIOUS_PATTERNS.some((regex) => new RegExp(regex.source, regex.flags).test(rest))) {
    return { ok: false, problem: 'altered' };
  }
  return { ok: true, text: restored };
}
