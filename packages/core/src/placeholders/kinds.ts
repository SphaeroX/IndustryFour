/**
 * Kinds of placeholders (Task_10, docs/research/Task_10-platzhalter-verfahren.md).
 * The labels are German because the content of version 1 is German; the model
 * understands them in English text as well. A placeholder looks like `[KUNDE_1]`.
 */
export const PLACEHOLDER_KINDS = [
  'PERSON',
  'FIRMA',
  'KUNDE',
  'LIEFERANT',
  'BETRAG',
  'ARTIKEL',
  'NUMMER',
  'ORT',
  'ADRESSE',
  'EMAIL',
  'TELEFON',
  'IBAN',
  'BIC',
] as const;
export type PlaceholderKind = (typeof PLACEHOLDER_KINDS)[number];

const KIND_ALTERNATION = PLACEHOLDER_KINDS.join('|');

/** A placeholder exactly as the method writes it. */
export const PLACEHOLDER_PATTERN = new RegExp(`\\[(${KIND_ALTERNATION})_([1-9]\\d*)\\]`, 'g');

/**
 * Anything that looks like a placeholder without being one exactly: a kind with
 * underscore and digits, or a bracket with a kind and a number, in any case.
 */
export const SUSPICIOUS_PATTERNS: readonly RegExp[] = [
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${KIND_ALTERNATION})_\\d+`, 'giu'),
  new RegExp(`\\[\\s*(?:${KIND_ALTERNATION})(?![\\p{L}])[\\s_-]*\\d+`, 'giu'),
];

export function placeholderOf(kind: PlaceholderKind, number: number): string {
  return `[${kind}_${number}]`;
}

/** Where a detection comes from; on overlap the longer wins, then this order. */
export const DETECTION_SOURCES = ['glossary', 'pattern', 'rule'] as const;
export type DetectionSource = (typeof DETECTION_SOURCES)[number];

/** One protected item found in a text. */
export interface Detection {
  /** Position in the original text (UTF-16 code units, end exclusive). */
  start: number;
  end: number;
  kind: PlaceholderKind;
  /** Identity of the item: the same key always gets the same placeholder. */
  key: string;
  /** Plain text put back on the way back. */
  value: string;
  source: DetectionSource;
}
