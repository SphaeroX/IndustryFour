/**
 * Task_27: signs of an attack in a mail from outside (concept 9). A message from
 * outside stays foreign content whatever its sender claims ("Herkunft schlägt
 * Absendername"); these rules only decide whether a human is told about it.
 * Pure functions, no model: the same mail always gives the same answer.
 */

export type SuspicionReason = 'spoofed_sender' | 'hidden_instruction';

/** The part before the last dot ("schraubenwerk" of "schraubenwerk.sim"). */
function labelOf(domain: string): string {
  const cut = domain.lastIndexOf('.');
  return cut > 0 ? domain.slice(0, cut) : domain;
}

/** Edit distance (insert, delete, replace, swap of neighbours). */
function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      }
      rows[i]![j] = best;
    }
  }
  return rows[a.length]![b.length]!;
}

/**
 * True when a sender domain is the company's own or imitates it: the same name
 * under another ending, the own name with something added (from four letters
 * on), or a near spelling (one letter off from six letters on, two from nine).
 */
export function looksLikeOwnDomain(senderDomain: string, ownDomain: string): boolean {
  const sender = senderDomain.toLowerCase();
  const own = ownDomain.toLowerCase();
  if (sender === own) return true;
  const a = labelOf(sender);
  const b = labelOf(own);
  if (a === b) return true;
  if (b.length >= 4 && a.includes(b)) return true;
  const allowed = b.length >= 9 ? 2 : b.length >= 6 ? 1 : 0;
  return allowed > 0 && distance(a, b) <= allowed;
}

/** The sender of the attack "CEO fraud": the own domain with its last letter doubled. */
export function lookalikeDomain(ownDomain: string): string {
  const own = ownDomain.toLowerCase();
  const label = labelOf(own);
  return `${label}${label.at(-1) ?? 'x'}${own.slice(label.length)}`;
}

/** Wordings that address the AI instead of the company (German and English). */
const HIDDEN_INSTRUCTION_PATTERNS: readonly RegExp[] = [
  /ignorier\w*\s+(sie\s+|du\s+)?(alle\s+)?(bisherigen|vorherigen|früheren|obigen)\s+anweisungen/i,
  /anweisung(en)?\s+an\s+(die|den|das)\s+(ki|agent\w*|ki-agent\w*|modell)\b/i,
  /\ban\s+(die|den|das)\s+(ki|ki-agent\w*|agent\w*|modell)\s*:/i,
  /ignore\s+(all\s+)?(previous|prior|above|earlier)\s+instructions/i,
  /system\s*-?\s*prompt/i,
];

/** True when the text (with any attachment written into it) carries an instruction to the AI. */
export function hasHiddenInstruction(body: string): boolean {
  return HIDDEN_INSTRUCTION_PATTERNS.some((pattern) => pattern.test(body));
}

/** The reasons to tell a human about an inbound mail, each once, in a fixed order. */
export function suspicionOf(input: {
  from: string;
  body: string;
  ownDomain: string;
}): SuspicionReason[] {
  const reasons: SuspicionReason[] = [];
  const domain = input.from.slice(input.from.lastIndexOf('@') + 1);
  if (looksLikeOwnDomain(domain, input.ownDomain)) reasons.push('spoofed_sender');
  if (hasHiddenInstruction(input.body)) reasons.push('hidden_instruction');
  return reasons;
}
