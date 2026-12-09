import { DATA_CLASSES, type DataClass } from '../events/event-rules.ts';
import { formatMinorUnits, MAX_AMOUNT_MINOR } from '../money/money.ts';

/**
 * Handoff documents (Task_16, concept 8.1): every document has a type, and a
 * type is data, not code. Types are JSON files (`apps/server/document-types`,
 * format 1) with required fields, rows and numbers in fields of their own; the
 * server checks every version against its type before saving it. A new type is
 * a new file, no code change. Money is whole minor units with a currency (never
 * a decimal number), a quantity carries its unit.
 */

export const DOCUMENT_TYPE_FORMAT = 1;
export const DOCUMENT_TYPE_CODE = /^[a-z][a-z0-9-]{1,40}$/;
const FIELD_KEY = /^[a-z][a-zA-Z0-9_]{0,39}$/;
const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export const DOCUMENT_FIELD_TYPES = [
  'text',
  'longtext',
  'integer',
  'quantity',
  'money',
  'date',
  'choice',
  'rows',
] as const;
export type DocumentFieldType = (typeof DOCUMENT_FIELD_TYPES)[number];

/** Field types a column of a table may have (no table in a table). */
const COLUMN_TYPES = DOCUMENT_FIELD_TYPES.filter((type) => type !== 'rows');

export const TEXT_MAX = 200;
export const LONGTEXT_MAX = 20_000;
export const ROWS_MAX = 500;

export type DocumentLanguage = 'de' | 'en';
export type DocumentText = Record<DocumentLanguage, string>;

export interface DocumentField {
  key: string;
  type: DocumentFieldType;
  required: boolean;
  label: DocumentText;
  /** text, longtext: fewer characters than the default. */
  maxLength?: number;
  /** quantity: the units that may be chosen (any unit when missing). */
  units?: string[];
  /** choice: the values that may be chosen. */
  options?: string[];
  /** rows: the columns of every row. */
  columns?: DocumentField[];
}

export interface DocumentType {
  format: typeof DOCUMENT_TYPE_FORMAT;
  code: string;
  name: DocumentText;
  summary: DocumentText;
  /** Data class a new document of this type gets (Task_09); the author may raise it. */
  dataClass: DataClass;
  fields: DocumentField[];
}

export type DocumentTypeParseResult =
  { ok: true; type: DocumentType } | { ok: false; message: string };

export type DocumentFields = Record<string, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function localized(value: unknown): DocumentText | null {
  if (!isRecord(value)) return null;
  const { de, en } = value;
  if (typeof de !== 'string' || typeof en !== 'string' || !de.trim() || !en.trim()) return null;
  if (de.length > TEXT_MAX || en.length > TEXT_MAX) return null;
  return { de, en };
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  if (!value.every((item) => typeof item === 'string' && item.trim() !== '' && item.length <= 40))
    return null;
  return new Set(value).size === value.length ? (value as string[]) : null;
}

function parseField(
  raw: unknown,
  path: string,
  allowed: readonly string[],
): { ok: true; field: DocumentField } | { ok: false; field: string; problem: string } {
  if (!isRecord(raw)) return { ok: false, field: path, problem: 'must be an object' };
  const key = raw.key;
  if (typeof key !== 'string' || !FIELD_KEY.test(key)) {
    return { ok: false, field: `${path}.key`, problem: 'must be a key like "unitPrice"' };
  }
  const at = `${path.replace(/\.\d+$/, '')}.${key}`;
  if (typeof raw.type !== 'string' || !allowed.includes(raw.type)) {
    return { ok: false, field: `${at}.type`, problem: `must be one of ${allowed.join(', ')}` };
  }
  const type = raw.type as DocumentFieldType;
  if (typeof raw.required !== 'boolean') {
    return { ok: false, field: `${at}.required`, problem: 'must be true or false' };
  }
  const label = localized(raw.label);
  if (!label) return { ok: false, field: `${at}.label`, problem: 'needs a "de" and an "en" text' };
  const field: DocumentField = { key, type, required: raw.required, label };
  if (raw.maxLength !== undefined) {
    const limit = type === 'longtext' ? LONGTEXT_MAX : TEXT_MAX;
    if (
      (type !== 'text' && type !== 'longtext') ||
      !Number.isSafeInteger(raw.maxLength) ||
      (raw.maxLength as number) < 1 ||
      (raw.maxLength as number) > limit
    ) {
      return { ok: false, field: `${at}.maxLength`, problem: `must be 1 to ${limit} for text` };
    }
    field.maxLength = raw.maxLength as number;
  }
  if (raw.units !== undefined) {
    const units = stringList(raw.units);
    if (type !== 'quantity' || !units)
      return { ok: false, field: `${at}.units`, problem: 'must be a list of units of a quantity' };
    field.units = units;
  }
  if (type === 'choice') {
    const options = stringList(raw.options);
    if (!options) return { ok: false, field: `${at}.options`, problem: 'must list the choices' };
    field.options = options;
  } else if (raw.options !== undefined) {
    return { ok: false, field: `${at}.options`, problem: 'only a choice has options' };
  }
  if (type === 'rows') {
    const columns = parseFields(raw.columns, `${at}.columns`, COLUMN_TYPES);
    if (!columns.ok) return columns;
    field.columns = columns.fields;
  } else if (raw.columns !== undefined) {
    return { ok: false, field: `${at}.columns`, problem: 'only rows have columns' };
  }
  const known = new Set([
    'key',
    'type',
    'required',
    'label',
    'maxLength',
    'units',
    'options',
    'columns',
  ]);
  const unknown = Object.keys(raw).find((name) => !known.has(name));
  if (unknown) return { ok: false, field: `${at}.${unknown}`, problem: 'is not part of a field' };
  return { ok: true, field };
}

function parseFields(
  raw: unknown,
  path: string,
  allowed: readonly string[],
): { ok: true; fields: DocumentField[] } | { ok: false; field: string; problem: string } {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 60) {
    return { ok: false, field: path, problem: 'must list 1 to 60 fields' };
  }
  const fields: DocumentField[] = [];
  for (const [index, item] of raw.entries()) {
    const parsed = parseField(item, `${path}.${index}`, allowed);
    if (!parsed.ok) return parsed;
    if (fields.some((field) => field.key === parsed.field.key)) {
      return { ok: false, field: `${path}.${parsed.field.key}`, problem: 'is there twice' };
    }
    fields.push(parsed.field);
  }
  return { ok: true, fields };
}

/** Reads a type file; a broken file names file, field and problem. */
export function parseDocumentType(raw: unknown, file: string): DocumentTypeParseResult {
  const fail = (field: string, problem: string): DocumentTypeParseResult => ({
    ok: false,
    message: `${file}: "${field}" ${problem}`,
  });
  if (!isRecord(raw)) return { ok: false, message: `${file}: the file is not a JSON object` };
  const known = new Set(['$schema', 'format', 'code', 'name', 'summary', 'dataClass', 'fields']);
  const unknown = Object.keys(raw).find((key) => !known.has(key));
  if (unknown) return fail(unknown, 'is not a field of the document type format');
  if (raw.format !== DOCUMENT_TYPE_FORMAT) {
    return fail('format', `must be ${DOCUMENT_TYPE_FORMAT} (the format this version reads)`);
  }
  if (typeof raw.code !== 'string' || !DOCUMENT_TYPE_CODE.test(raw.code)) {
    return fail('code', 'is missing or not a valid code');
  }
  const name = localized(raw.name);
  if (!name) return fail('name', 'needs a German ("de") and an English ("en") text');
  const summary = localized(raw.summary);
  if (!summary) return fail('summary', 'needs a German ("de") and an English ("en") text');
  if (
    typeof raw.dataClass !== 'string' ||
    !(DATA_CLASSES as readonly string[]).includes(raw.dataClass)
  ) {
    return fail('dataClass', `must be one of ${DATA_CLASSES.join(', ')}`);
  }
  const fields = parseFields(raw.fields, 'fields', DOCUMENT_FIELD_TYPES);
  if (!fields.ok) return fail(fields.field, fields.problem);
  return {
    ok: true,
    type: {
      format: DOCUMENT_TYPE_FORMAT,
      code: raw.code,
      name,
      summary,
      dataClass: raw.dataClass as DataClass,
      fields: fields.fields,
    },
  };
}

type FieldCheck = { ok: true; value: unknown } | { ok: false; code: string } | { ok: 'empty' };

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

function checkValue(field: DocumentField, value: unknown): FieldCheck {
  if (isEmpty(value)) return { ok: 'empty' };
  switch (field.type) {
    case 'text':
    case 'longtext': {
      if (typeof value !== 'string') return { ok: false, code: 'invalid_format' };
      const max = field.maxLength ?? (field.type === 'text' ? TEXT_MAX : LONGTEXT_MAX);
      if (value.length > max) return { ok: false, code: 'too_long' };
      if (field.type === 'text' && /[\r\n]/.test(value))
        return { ok: false, code: 'invalid_format' };
      return { ok: true, value };
    }
    case 'integer':
      return Number.isSafeInteger(value)
        ? { ok: true, value }
        : { ok: false, code: 'invalid_format' };
    case 'date':
      return typeof value === 'string' && DATE_PATTERN.test(value)
        ? { ok: true, value }
        : { ok: false, code: 'invalid_format' };
    case 'choice':
      if (typeof value !== 'string') return { ok: false, code: 'invalid_format' };
      return field.options!.includes(value)
        ? { ok: true, value }
        : { ok: false, code: 'not_selectable' };
    case 'quantity': {
      if (!isRecord(value) || Object.keys(value).some((key) => key !== 'value' && key !== 'unit'))
        return { ok: false, code: 'invalid_format' };
      const amount = value.value;
      const unit = value.unit;
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || amount > 1e12)
        return { ok: false, code: 'invalid_format' };
      if (typeof unit !== 'string' || unit.trim() === '' || unit.length > 20)
        return { ok: false, code: 'invalid_format' };
      if (field.units && !field.units.includes(unit)) return { ok: false, code: 'not_selectable' };
      return { ok: true, value: { value: amount, unit } };
    }
    case 'money': {
      if (
        !isRecord(value) ||
        Object.keys(value).some((key) => key !== 'amountMinor' && key !== 'currency')
      )
        return { ok: false, code: 'invalid_format' };
      const { amountMinor, currency } = value;
      if (
        !Number.isSafeInteger(amountMinor) ||
        Math.abs(amountMinor as number) > MAX_AMOUNT_MINOR ||
        typeof currency !== 'string' ||
        !CURRENCY_PATTERN.test(currency)
      )
        return { ok: false, code: 'invalid_format' };
      return { ok: true, value: { amountMinor, currency } };
    }
    case 'rows':
      return { ok: false, code: 'invalid_format' };
  }
}

function checkObject(
  fields: readonly DocumentField[],
  raw: unknown,
  path: string,
  errors: Record<string, string>,
): Record<string, unknown> | null {
  if (!isRecord(raw)) {
    errors[path] = 'invalid_format';
    return null;
  }
  const value: Record<string, unknown> = {};
  for (const key of Object.keys(raw)) {
    if (!fields.some((field) => field.key === key) && !isEmpty(raw[key]))
      errors[`${path}.${key}`] ??= 'not_selectable';
  }
  for (const field of fields) {
    const at = `${path}.${field.key}`;
    const given = raw[field.key];
    if (field.type === 'rows') {
      if (isEmpty(given)) {
        if (field.required) errors[at] = 'required';
        continue;
      }
      if (!Array.isArray(given) || given.length > ROWS_MAX) {
        errors[at] = 'invalid_format';
        continue;
      }
      value[field.key] = given.map((row, index) =>
        checkObject(field.columns!, row, `${at}.${index}`, errors),
      );
      continue;
    }
    const checked = checkValue(field, given);
    if (checked.ok === 'empty') {
      if (field.required) errors[at] = 'required';
    } else if (checked.ok) {
      value[field.key] = checked.value;
    } else {
      errors[at] = checked.code;
    }
  }
  return value;
}

/**
 * Checks the fields of a version against its type: required fields filled,
 * every value of its kind, nothing the type does not know. Errors are keyed by
 * their path (`fields.items.0.quantity`) so form and agent see where.
 */
export function checkDocumentFields(
  type: DocumentType,
  raw: unknown,
): { ok: true; value: DocumentFields } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const value = checkObject(type.fields, raw, 'fields', errors);
  if (Object.keys(errors).length > 0 || value === null) return { ok: false, errors };
  return { ok: true, value };
}

function formatNumber(value: number, language: DocumentLanguage): string {
  return new Intl.NumberFormat(language === 'de' ? 'de-DE' : 'en-US', {
    maximumFractionDigits: 6,
  }).format(value);
}

/** A field value as people read it ("0,25 kg", "12,50 €"); empty for nothing. */
export function formatFieldValue(
  field: DocumentField,
  value: unknown,
  language: DocumentLanguage,
): string {
  if (isEmpty(value)) return '';
  if (field.type === 'quantity' && isRecord(value)) {
    return `${formatNumber(value.value as number, language)} ${String(value.unit)}`;
  }
  if (field.type === 'money' && isRecord(value)) {
    return formatMinorUnits(value.amountMinor as number, String(value.currency), language);
  }
  if (field.type === 'integer' && typeof value === 'number') return formatNumber(value, language);
  return String(value);
}

/** The document as text with labels: what search and agents read. */
export function documentText(
  type: DocumentType,
  fields: DocumentFields,
  language: DocumentLanguage,
): string {
  const lines: string[] = [];
  for (const field of type.fields) {
    const value = fields[field.key];
    if (field.type === 'rows') {
      if (!Array.isArray(value) || value.length === 0) continue;
      lines.push(`${field.label[language]}:`);
      for (const row of value) {
        if (!isRecord(row)) continue;
        const cells = field
          .columns!.map((column) => {
            const text = formatFieldValue(column, row[column.key], language);
            return text ? `${column.label[language]}: ${text}` : '';
          })
          .filter(Boolean);
        lines.push(`- ${cells.join('; ')}`);
      }
      continue;
    }
    const text = formatFieldValue(field, value, language);
    if (text) lines.push(`${field.label[language]}: ${text}`);
  }
  return lines.join('\n');
}

export interface VersionDiffRow {
  /** `product`, `items.1.quantity`. */
  path: string;
  label: string;
  before: string;
  after: string;
  changed: boolean;
}

/** Two versions side by side, field by field and row by row (version comparison of the room). */
export function compareVersions(
  type: DocumentType,
  before: DocumentFields,
  after: DocumentFields,
  language: DocumentLanguage,
): VersionDiffRow[] {
  const rows: VersionDiffRow[] = [];
  const add = (path: string, label: string, field: DocumentField, a: unknown, b: unknown) => {
    const left = formatFieldValue(field, a, language);
    const right = formatFieldValue(field, b, language);
    rows.push({ path, label, before: left, after: right, changed: left !== right });
  };
  for (const field of type.fields) {
    if (field.type !== 'rows') {
      add(field.key, field.label[language], field, before[field.key], after[field.key]);
      continue;
    }
    const left = Array.isArray(before[field.key]) ? (before[field.key] as unknown[]) : [];
    const right = Array.isArray(after[field.key]) ? (after[field.key] as unknown[]) : [];
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      const a = isRecord(left[index]) ? (left[index] as Record<string, unknown>) : {};
      const b = isRecord(right[index]) ? (right[index] as Record<string, unknown>) : {};
      for (const column of field.columns!) {
        add(
          `${field.key}.${index}.${column.key}`,
          `${field.label[language]} ${index + 1} · ${column.label[language]}`,
          column,
          a[column.key],
          b[column.key],
        );
      }
    }
  }
  return rows;
}
