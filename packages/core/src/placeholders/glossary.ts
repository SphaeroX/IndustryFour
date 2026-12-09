import { editDistance, fold, foldWithPositions } from './fold.ts';
import type { Detection, PlaceholderKind } from './kinds.ts';

/**
 * Matching against the master data of the company (Task_10, research section
 * 3.1): staff, customers, suppliers, articles and sites. The most reliable way,
 * because it does not guess. Every variant of an entry points to the entry, so
 * all of them get the same placeholder and the way back writes the real name.
 */
export interface GlossaryEntry {
  /** Stable identity (database id); becomes the key of the placeholder. */
  id: string;
  kind: PlaceholderKind;
  /** The name as the master data has it; written back on the way back. */
  name: string;
  /** Short names, match codes, other spellings. */
  aliases?: string[];
}

const COMPANY_KINDS: readonly PlaceholderKind[] = ['KUNDE', 'LIEFERANT', 'FIRMA'];

/** Legal forms at the end of a company name, longest first. */
const LEGAL_FORM_AT_END =
  /[\s,]+(?:GmbH\s?&\s?Co\.?\s?KGaA|GmbH\s?&\s?Co\.?\s?KG|gGmbH|GmbH|KGaA|AG|KG|OHG|GbR|UG(?:\s?\(haftungsbeschränkt\))?|e\.\s?K\.|e\.\s?V\.|SE|mbH|Ltd\.?|Limited|Inc\.?|LLC|Corp\.?|PLC|plc|B\.V\.|S\.A\.|S\.r\.l\.)$/u;

/** Typos are matched only on long company names (research 3.1). */
const FUZZY_MIN_LENGTH = 8;

export function stripLegalForm(name: string): string {
  let current = name.trim();
  for (;;) {
    const next = current.replace(LEGAL_FORM_AT_END, '').trim();
    if (next === current) return current;
    current = next;
  }
}

interface Variant {
  folded: string;
  /** One word of letters: must start with a capital letter in the text. */
  needsCapital: boolean;
}

function variantsOf(entry: GlossaryEntry, uniqueFirstNames: Set<string>): Variant[] {
  const forms = new Set<string>();
  const add = (form: string | undefined, minLength = 1) => {
    if (form && fold(form).replace(/\s/g, '').length >= minLength) forms.add(form.trim());
  };
  const names = [entry.name, ...(entry.aliases ?? [])];
  if (entry.kind === 'PERSON') {
    for (const name of names) {
      add(name);
      const words = name.trim().split(/\s+/);
      if (words.length < 2) continue;
      const last = words.at(-1)!;
      const first = words.slice(0, -1).join(' ');
      add(last, 3);
      add(`${first[0]}. ${last}`);
      add(`${last}, ${first}`);
      if (uniqueFirstNames.has(fold(first))) add(first, 3);
    }
  } else if (COMPANY_KINDS.includes(entry.kind)) {
    for (const name of names) {
      add(name);
      add(stripLegalForm(name), 4);
    }
  } else {
    for (const name of names) add(name);
  }
  return [...forms].map((form) => ({
    folded: fold(form),
    needsCapital: /^\p{L}+$/u.test(form),
  }));
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A single-word name must start with a capital letter ("lang" is not Petra
 * Lang), unless the line is written in chat style, without capitals at its
 * start ("hab grad mit petra gesprochen").
 */
function capitalOrChat(text: string, start: number): boolean {
  if (/^\p{Lu}/u.test(text.slice(start))) return true;
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const firstLetter = /\p{L}/u.exec(text.slice(lineStart));
  return firstLetter !== null && /\p{Ll}/u.test(firstLetter[0]);
}

export interface GlossaryMatcher {
  find(text: string): Detection[];
}

export function createGlossaryMatcher(entries: readonly GlossaryEntry[]): GlossaryMatcher {
  const firstNames = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind !== 'PERSON') continue;
    const words = entry.name.trim().split(/\s+/);
    if (words.length < 2) continue;
    const first = fold(words.slice(0, -1).join(' '));
    firstNames.set(first, (firstNames.get(first) ?? 0) + 1);
  }
  const uniqueFirstNames = new Set(
    [...firstNames].filter(([, count]) => count === 1).map(([name]) => name),
  );

  const byVariant = new Map<string, { entries: GlossaryEntry[]; needsCapital: boolean }>();
  const fuzzy: { folded: string; entry: GlossaryEntry }[] = [];
  for (const entry of entries) {
    for (const variant of variantsOf(entry, uniqueFirstNames)) {
      if (variant.folded === '') continue;
      const known = byVariant.get(variant.folded);
      if (known) {
        if (!known.entries.includes(entry)) known.entries.push(entry);
      } else {
        byVariant.set(variant.folded, { entries: [entry], needsCapital: variant.needsCapital });
      }
      if (
        COMPANY_KINDS.includes(entry.kind) &&
        variant.needsCapital &&
        variant.folded.length >= FUZZY_MIN_LENGTH
      ) {
        fuzzy.push({ folded: variant.folded, entry });
      }
    }
  }
  const alternatives = [...byVariant.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const pattern =
    alternatives.length === 0
      ? null
      : new RegExp(
          `(?<![\\p{L}\\p{N}])(${alternatives.join('|')})(?:'s|'|s)?(?![\\p{L}\\p{N}])`,
          'gu',
        );

  function detection(
    text: string,
    start: number,
    end: number,
    folded: string,
    candidates: GlossaryEntry[],
  ): Detection {
    if (candidates.length === 1) {
      const entry = candidates[0]!;
      return {
        start,
        end,
        kind: entry.kind,
        key: `g:${entry.id}`,
        value: entry.name,
        source: 'glossary',
      };
    }
    // The same spelling belongs to several entries: protect it, but never guess
    // which real name to write back.
    return {
      start,
      end,
      kind: candidates[0]!.kind,
      key: `x:${folded}`,
      value: text.slice(start, end),
      source: 'glossary',
    };
  }

  function find(text: string): Detection[] {
    if (!pattern) return [];
    const folded = foldWithPositions(text);
    const found: Detection[] = [];
    const covered: [number, number][] = [];
    for (const match of folded.text.matchAll(pattern)) {
      const variant = match[1]!;
      const info = byVariant.get(variant)!;
      const start = folded.starts[match.index]!;
      const end = folded.ends[match.index + match[0].length - 1]!;
      if (info.needsCapital && !capitalOrChat(text, start)) continue;
      found.push(detection(text, start, end, variant, info.entries));
      covered.push([match.index, match.index + match[0].length]);
    }
    if (fuzzy.length > 0) {
      for (const word of folded.text.matchAll(/\p{L}{8,}/gu)) {
        const at = word.index;
        if (covered.some(([from, to]) => at < to && at + word[0].length > from)) continue;
        if (byVariant.has(word[0])) continue;
        const start = folded.starts[at]!;
        if (!capitalOrChat(text, start)) continue;
        const near = fuzzy.filter(({ folded: name }) => editDistance(word[0], name) === 1);
        const entriesNear = [...new Set(near.map(({ entry }) => entry))];
        if (entriesNear.length !== 1) continue;
        const end = folded.ends[at + word[0].length - 1]!;
        found.push(detection(text, start, end, word[0], entriesNear));
      }
    }
    return found;
  }

  return { find };
}
