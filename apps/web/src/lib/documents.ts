import type {
  DocumentField,
  DocumentFields,
  DocumentState,
  DocumentType,
} from '@industryfour/core';
import type { MessageKey } from '../i18n/messages.de.ts';

/**
 * The form of a handoff document (Task_16). People type text; the document
 * keeps numbers as numbers, money in whole minor units and quantities with
 * their unit, so later steps can calculate with them. What is no number stays
 * as typed: the server then names the field.
 */

export interface MoneyInput {
  amount: string;
  currency: string;
}
export interface QuantityInput {
  value: string;
  unit: string;
}
export type FormRow = Record<string, string | MoneyInput | QuantityInput>;
export type FormValue = string | MoneyInput | QuantityInput | FormRow[];
export type FormValues = Record<string, FormValue>;

const DEFAULT_CURRENCY = 'EUR';
/** Minor units per unit; V1 handles currencies with two decimals. */
const MINOR = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** "1.000" or "1,000" as an integer; "0,25" or "0.25" as a decimal. */
function parseNumber(text: string, integer: boolean): number | null {
  const trimmed = text.trim().replace(/\s/g, '');
  if (!/^-?[\d.,]+$/.test(trimmed)) return null;
  const normal = integer
    ? trimmed.replace(/[.,]/g, '')
    : trimmed.includes(',')
      ? trimmed.replace(/\./g, '').replace(',', '.')
      : trimmed;
  const value = Number(normal);
  return Number.isFinite(value) ? value : null;
}

function showNumber(value: number, language: 'de' | 'en'): string {
  const text = String(value);
  return language === 'de' ? text.replace('.', ',') : text;
}

function emptyValue(field: DocumentField): FormValue {
  if (field.type === 'money') return { amount: '', currency: DEFAULT_CURRENCY };
  if (field.type === 'quantity') return { value: '', unit: field.units?.[0] ?? '' };
  if (field.type === 'rows') return [emptyRow(field)];
  if (field.type === 'choice') return '';
  return '';
}

/** A new, empty row of a table field. */
export function emptyRow(field: DocumentField): FormRow {
  const row: FormRow = {};
  for (const column of field.columns ?? []) row[column.key] = emptyValue(column) as FormRow[string];
  return row;
}

function toForm(field: DocumentField, value: unknown, language: 'de' | 'en'): FormValue {
  if (value === undefined || value === null) return emptyValue(field);
  if (field.type === 'money' && isRecord(value)) {
    const minor = Number(value.amountMinor);
    const amount = (minor / MINOR).toFixed(2);
    return {
      amount: language === 'de' ? amount.replace('.', ',') : amount,
      currency: String(value.currency ?? DEFAULT_CURRENCY),
    };
  }
  if (field.type === 'quantity' && isRecord(value)) {
    return { value: showNumber(Number(value.value), language), unit: String(value.unit ?? '') };
  }
  if (field.type === 'rows') {
    if (!Array.isArray(value)) return [emptyRow(field)];
    return value.map((row) => {
      const form: FormRow = {};
      for (const column of field.columns ?? []) {
        form[column.key] = toForm(
          column,
          isRecord(row) ? row[column.key] : undefined,
          language,
        ) as FormRow[string];
      }
      return form;
    });
  }
  if (field.type === 'integer' && typeof value === 'number') return String(value);
  return String(value);
}

/** A stored version as form values (or an empty form for a new document). */
export function toFormValues(
  type: DocumentType,
  fields: DocumentFields,
  language: 'de' | 'en',
): FormValues {
  const form: FormValues = {};
  for (const field of type.fields) form[field.key] = toForm(field, fields[field.key], language);
  return form;
}

/** The value of one field, or undefined when nothing was typed. */
function fromForm(field: DocumentField, input: unknown): unknown {
  if (field.type === 'money') {
    if (!isRecord(input) || String(input.amount ?? '').trim() === '') return undefined;
    const amount = parseNumber(String(input.amount), false);
    return {
      amountMinor: amount === null ? String(input.amount) : Math.round(amount * MINOR),
      currency: String(input.currency ?? DEFAULT_CURRENCY),
    };
  }
  if (field.type === 'quantity') {
    if (!isRecord(input) || String(input.value ?? '').trim() === '') return undefined;
    const value = parseNumber(String(input.value), false);
    return { value: value ?? String(input.value), unit: String(input.unit ?? '') };
  }
  if (field.type === 'rows') {
    if (!Array.isArray(input)) return [];
    return input
      .map((row) => {
        const out: Record<string, unknown> = {};
        for (const column of field.columns ?? []) {
          const value = fromForm(column, isRecord(row) ? row[column.key] : undefined);
          if (value !== undefined) out[column.key] = value;
        }
        return out;
      })
      .filter((row) => Object.keys(row).length > 0);
  }
  const text = typeof input === 'string' ? input.trim() : '';
  if (text === '') return undefined;
  if (field.type === 'integer') return parseNumber(text, true) ?? text;
  return text;
}

/** The fields of a version as the server expects them. */
export function fromFormValues(type: DocumentType, form: FormValues): DocumentFields {
  const fields: DocumentFields = {};
  for (const field of type.fields) {
    const value = fromForm(field, form[field.key]);
    if (value !== undefined) fields[field.key] = value;
  }
  return fields;
}

export function documentStateBadge(state: DocumentState): {
  kind: 'info' | 'warning' | 'ok';
  key: MessageKey;
} {
  if (state === 'approved') return { kind: 'ok', key: 'documents.state.approved' };
  if (state === 'submitted') return { kind: 'warning', key: 'documents.state.submitted' };
  return { kind: 'info', key: 'documents.state.draft' };
}
