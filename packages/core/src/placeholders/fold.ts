/**
 * Folding for comparison (Task_10): lower case, umlauts written out, accents
 * removed, dashes and blanks as one blank, typographic apostrophes as `'`.
 * "Müller", "MÜLLER" and "Mueller" fold alike. Every folded character keeps the
 * position of the original character it came from, so a match in the folded
 * text maps back to the original.
 */
export interface Folded {
  text: string;
  /** Start in the original text of each folded character. */
  starts: number[];
  /** End in the original text of each folded character. */
  ends: number[];
}

const SPECIAL: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
const BLANK = /[\s\-_‐-―]/u;
const APOSTROPHE = /[‘’ʼ`´]/u;

function foldChar(char: string): string {
  if (BLANK.test(char)) return ' ';
  if (APOSTROPHE.test(char)) return "'";
  const lower = char.toLowerCase();
  if (SPECIAL[lower]) return SPECIAL[lower];
  return lower.normalize('NFD').replace(/\p{M}/gu, '');
}

export function foldWithPositions(text: string): Folded {
  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let index = 0;
  for (const char of text) {
    const chunk = foldChar(char);
    for (const out of chunk) {
      if (out === ' ' && (folded === '' || folded.endsWith(' '))) continue;
      folded += out;
      starts.push(index);
      ends.push(index + char.length);
    }
    index += char.length;
  }
  return { text: folded, starts, ends };
}

export function fold(text: string): string {
  return foldWithPositions(text).text.trim();
}

/** Damerau-Levenshtein distance (optimal string alignment), for typos. */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = best;
    }
  }
  return d[a.length]![b.length]!;
}
