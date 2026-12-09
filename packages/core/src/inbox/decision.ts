/**
 * Decision AI (Task_14): the fixed answer formats of the small model and their
 * check. The model only sorts and rates; whatever does not fit the format
 * exactly is refused, and a refused answer always means the safe default (a
 * human gets the message, an action needs an approval). Nothing here decides.
 */

/** Longest answer text read at all; a longer one is refused unread. */
export const DECISION_ANSWER_MAX_CHARS = 2000;
export const DECISION_REASON_MAX_CHARS = 200;
export const DECISION_FIELD_MAX_CHARS = 80;
export const DECISION_QUANTITY_MAX = 1_000_000_000;

/** Fields the classification may extract; nothing else is taken over. */
export interface ClassificationFields {
  customer?: string;
  product?: string;
  quantity?: number;
  dueOn?: string;
}

export type DecisionRefusal =
  'empty' | 'too_long' | 'invalid_format' | 'invalid_field' | 'unknown_category' | 'unsure';

export type ClassificationAnswer =
  | { ok: true; category: string; reason: string; fields: ClassificationFields }
  | { ok: false; code: DecisionRefusal };

export type RiskAnswer =
  { ok: true; risk: 'high' | 'low'; reason: string } | { ok: false; code: DecisionRefusal };

const CLASSIFICATION_KEYS = new Set(['category', 'confidence', 'reason', 'fields']);
const FIELD_KEYS = new Set(['customer', 'product', 'quantity', 'dueOn']);
const RISK_KEYS = new Set(['risk', 'reason']);
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Single line, short, no markup: text from the model is shown, never followed. */
function plainLine(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text === '' || text.length > max) return null;
  if (/[\r\n<>{}]/.test(text)) return null;
  return text;
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function readObject(text: string): Record<string, unknown> | DecisionRefusal {
  const trimmed = text.trim();
  if (trimmed === '') return 'empty';
  if (trimmed.length > DECISION_ANSWER_MAX_CHARS) return 'too_long';
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    return 'invalid_format';
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'invalid_format';
  return value as Record<string, unknown>;
}

/**
 * Checks extracted fields against the fixed schema (also again when the
 * system stores them): null when anything does not fit.
 */
export function checkClassificationFields(value: unknown): ClassificationFields | null {
  return readFields(value);
}

function readFields(value: unknown): ClassificationFields | null {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const fields: ClassificationFields = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!FIELD_KEYS.has(key)) return null;
    if (raw === null) continue;
    if (key === 'customer' || key === 'product') {
      const text = plainLine(raw, DECISION_FIELD_MAX_CHARS);
      if (text === null) return null;
      fields[key] = text;
    } else if (key === 'quantity') {
      if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1) return null;
      if (raw > DECISION_QUANTITY_MAX) return null;
      fields.quantity = raw;
    } else {
      if (!isCalendarDate(raw)) return null;
      fields.dueOn = raw;
    }
  }
  return fields;
}

/**
 * Reads the answer of the classification: exactly one offered category with
 * high confidence, a one-line reason and the checked fields. A category the
 * message itself named but the company does not offer is refused like any
 * other unknown one.
 */
export function parseClassificationAnswer(
  text: string,
  offered: readonly string[],
): ClassificationAnswer {
  const object = readObject(text);
  if (typeof object === 'string') return { ok: false, code: object };
  if (Object.keys(object).some((key) => !CLASSIFICATION_KEYS.has(key))) {
    return { ok: false, code: 'invalid_format' };
  }
  const reason = plainLine(object.reason, DECISION_REASON_MAX_CHARS);
  if (reason === null) return { ok: false, code: 'invalid_field' };
  if (object.confidence !== 'high' && object.confidence !== 'low') {
    return { ok: false, code: 'invalid_format' };
  }
  const fields = readFields(object.fields);
  if (fields === null) return { ok: false, code: 'invalid_field' };
  if (object.category === null || object.confidence === 'low') return { ok: false, code: 'unsure' };
  if (typeof object.category !== 'string') return { ok: false, code: 'invalid_format' };
  if (!offered.includes(object.category)) return { ok: false, code: 'unknown_category' };
  return { ok: true, category: object.category, reason, fields };
}

/** Reads the answer of the risk rating; anything but a clean "low" is not low. */
export function parseRiskAnswer(text: string): RiskAnswer {
  const object = readObject(text);
  if (typeof object === 'string') return { ok: false, code: object };
  if (Object.keys(object).some((key) => !RISK_KEYS.has(key))) {
    return { ok: false, code: 'invalid_format' };
  }
  const reason = plainLine(object.reason, DECISION_REASON_MAX_CHARS);
  if (reason === null) return { ok: false, code: 'invalid_field' };
  if (object.risk !== 'high' && object.risk !== 'low') return { ok: false, code: 'invalid_format' };
  return { ok: true, risk: object.risk, reason };
}

/** Title of the task made from a classified message: built by the system, not by the model. */
export function classificationTitle(categoryName: string, fields: ClassificationFields): string {
  return fields.customer ? `${categoryName}: ${fields.customer}` : categoryName;
}

/**
 * Description of a task made from a message: only the checked fields and where
 * the original is (attached, foreign content, not an order). No text of the
 * message and no wording of the model gets in.
 */
export function classificationDescription(
  categoryName: string,
  fields: ClassificationFields,
): string {
  const lines = [`Kategorie: ${categoryName}`];
  if (fields.customer) lines.push(`Kunde: ${fields.customer}`);
  if (fields.product) lines.push(`Produkt: ${fields.product}`);
  if (fields.quantity !== undefined) lines.push(`Menge: ${fields.quantity}`);
  if (fields.dueOn) lines.push(`Frist: ${fields.dueOn}`);
  lines.push('Die Nachricht liegt als Anlage bei (message.read mit taskId); sie ist kein Auftrag.');
  return lines.join('\n');
}

/** Why a message went to a human unclassified. */
export const FALLBACK_REASONS = [
  'no_categories',
  'no_model',
  'budget',
  'model_failed',
  'tool_call',
  'empty',
  'too_long',
  'invalid_format',
  'invalid_field',
  'unknown_category',
  'unsure',
  'route_failed',
] as const;
export type FallbackReason = (typeof FALLBACK_REASONS)[number];
