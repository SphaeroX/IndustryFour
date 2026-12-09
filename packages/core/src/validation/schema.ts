import type { FieldErrorCode, FieldErrors, ValidationResult } from './validation.ts';

/**
 * Small input schema for actions and forms (decision in docs/architecture.md,
 * Task_04): one definition checks untrusted input field by field with the error
 * codes of the API and describes itself as JSON Schema, from which Task_12
 * derives the tool description for the model. No dependency, because
 * packages/core depends on nothing but the language.
 */

/** The subset of JSON Schema this module produces. */
export interface JsonSchema {
  type: 'object' | 'string' | 'integer' | 'boolean' | 'array';
  description?: string;
  /** Task_12: items of a list (`s.stringList`). */
  items?: JsonSchema;
  maxItems?: number;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: false;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  enum?: string[];
  format?: 'uuid';
  minimum?: number;
  maximum?: number;
  /** Set for sensitive fields (passwords): accepted, never shown or logged. */
  writeOnly?: true;
}

type FieldResult<T> = { ok: true; value: T | undefined } | { ok: false; code: FieldErrorCode };

export interface FieldSchema<T, Optional extends boolean = boolean> {
  readonly optional: Optional;
  readonly sensitive: boolean;
  /** `value: undefined` means "missing"; the object decides whether that is an error. */
  parseField(raw: unknown): FieldResult<T>;
  jsonSchema(): JsonSchema;
}

type ValueOf<F> = F extends FieldSchema<infer T, boolean> ? T : never;
type Shape = Record<string, FieldSchema<unknown>>;
type RequiredKeys<S extends Shape> = {
  [K in keyof S]: S[K] extends FieldSchema<unknown, false> ? K : never;
}[keyof S];
type OptionalKeys<S extends Shape> = Exclude<keyof S, RequiredKeys<S>>;
type Simplify<T> = { [K in keyof T]: T[K] } & {};

export type ObjectValue<S extends Shape> = Simplify<
  { [K in RequiredKeys<S>]: ValueOf<S[K]> } & { [K in OptionalKeys<S>]?: ValueOf<S[K]> }
>;

export interface ObjectSchema<S extends Shape> {
  readonly shape: S;
  parse(raw: unknown): ValidationResult<ObjectValue<S>, keyof S & string>;
  toJsonSchema(): JsonSchema;
  /** Field names that must never be written to an event or a log. */
  sensitiveFields(): string[];
}

/** Value type of an object schema. */
export type Infer<O> = O extends ObjectSchema<infer S> ? ObjectValue<S> : never;

export interface StringOptions<V extends string = string> {
  /** Default true: surrounding blanks are removed before checking. */
  trim?: boolean;
  /** Lower-cases the value (e-mail addresses). */
  lowercase?: boolean;
  /** Default 1 (an empty string counts as missing). */
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  /** Allowed values; anything else is `invalid_format`. */
  oneOf?: readonly V[];
  /** Subset of `oneOf` that may be chosen; the rest is `not_selectable`. */
  selectable?: readonly V[];
  sensitive?: boolean;
  description?: string;
}

/** A string; with `oneOf` its type narrows to the listed values. */
function string<const V extends string = string>(
  options: StringOptions<V> = {},
): FieldSchema<V, false> {
  const { trim = true, lowercase = false, minLength = 1 } = options;
  return {
    optional: false,
    sensitive: options.sensitive === true,
    parseField(raw) {
      if (typeof raw !== 'string') return { ok: true, value: undefined };
      let value = trim ? raw.trim() : raw;
      if (lowercase) value = value.toLowerCase();
      if (value === '') return { ok: true, value: undefined };
      if (options.oneOf) {
        const listed = options.oneOf.find((item) => item === value);
        if (listed === undefined) return { ok: false, code: 'invalid_format' };
        if (options.selectable && !options.selectable.includes(listed)) {
          return { ok: false, code: 'not_selectable' };
        }
        return { ok: true, value: listed };
      }
      if (value.length < minLength) return { ok: false, code: 'too_short' };
      if (options.maxLength !== undefined && value.length > options.maxLength) {
        return { ok: false, code: 'too_long' };
      }
      if (options.pattern && !options.pattern.test(value)) {
        return { ok: false, code: 'invalid_format' };
      }
      // Without `oneOf`, V is `string`.
      return { ok: true, value: value as V };
    },
    jsonSchema() {
      const schema: JsonSchema = { type: 'string' };
      if (options.oneOf) {
        schema.enum = [...(options.selectable ?? options.oneOf)];
      } else {
        schema.minLength = minLength;
        if (options.maxLength !== undefined) schema.maxLength = options.maxLength;
        if (options.pattern) schema.pattern = options.pattern.source;
      }
      if (options.description) schema.description = options.description;
      if (options.sensitive) schema.writeOnly = true;
      return schema;
    },
  };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function uuid(options: { description?: string } = {}): FieldSchema<string, false> {
  return {
    optional: false,
    sensitive: false,
    parseField(raw) {
      if (typeof raw !== 'string' || raw.trim() === '') return { ok: true, value: undefined };
      const value = raw.trim().toLowerCase();
      return UUID_PATTERN.test(value) ? { ok: true, value } : { ok: false, code: 'invalid_format' };
    },
    jsonSchema() {
      const schema: JsonSchema = { type: 'string', format: 'uuid' };
      if (options.description) schema.description = options.description;
      return schema;
    },
  };
}

function integer(
  options: { min?: number; max?: number; description?: string } = {},
): FieldSchema<number, false> {
  return {
    optional: false,
    sensitive: false,
    parseField(raw) {
      if (typeof raw !== 'number') return { ok: true, value: undefined };
      if (!Number.isSafeInteger(raw)) return { ok: false, code: 'invalid_format' };
      if (options.min !== undefined && raw < options.min) return { ok: false, code: 'too_short' };
      if (options.max !== undefined && raw > options.max) return { ok: false, code: 'too_long' };
      return { ok: true, value: raw };
    },
    jsonSchema() {
      const schema: JsonSchema = { type: 'integer' };
      if (options.min !== undefined) schema.minimum = options.min;
      if (options.max !== undefined) schema.maximum = options.max;
      if (options.description) schema.description = options.description;
      return schema;
    },
  };
}

/** Yes or no (Task_10: switches); anything but a JSON boolean is `invalid_format`. */
function boolean(options: { description?: string } = {}): FieldSchema<boolean, false> {
  return {
    optional: false,
    sensitive: false,
    parseField(raw) {
      if (raw === undefined || raw === null) return { ok: true, value: undefined };
      if (typeof raw !== 'boolean') return { ok: false, code: 'invalid_format' };
      return { ok: true, value: raw };
    },
    jsonSchema() {
      const schema: JsonSchema = { type: 'boolean' };
      if (options.description) schema.description = options.description;
      return schema;
    },
  };
}

/**
 * A list of strings (Task_12: the tool list of an agent). Items are trimmed,
 * duplicates dropped; an empty list is a value. A wrong item or a non-list is
 * `invalid_format`, too many items `too_long`.
 */
function stringList(
  options: { pattern?: RegExp; maxItems?: number; maxLength?: number; description?: string } = {},
): FieldSchema<string[], false> {
  return {
    optional: false,
    sensitive: false,
    parseField(raw) {
      if (raw === undefined || raw === null) return { ok: true, value: undefined };
      if (!Array.isArray(raw)) return { ok: false, code: 'invalid_format' };
      const value: string[] = [];
      for (const item of raw) {
        if (typeof item !== 'string') return { ok: false, code: 'invalid_format' };
        const text = item.trim();
        if (text === '' || (options.pattern && !options.pattern.test(text))) {
          return { ok: false, code: 'invalid_format' };
        }
        if (options.maxLength !== undefined && text.length > options.maxLength) {
          return { ok: false, code: 'too_long' };
        }
        if (!value.includes(text)) value.push(text);
      }
      if (options.maxItems !== undefined && value.length > options.maxItems) {
        return { ok: false, code: 'too_long' };
      }
      return { ok: true, value };
    },
    jsonSchema() {
      const items: JsonSchema = { type: 'string' };
      if (options.pattern) items.pattern = options.pattern.source;
      if (options.maxLength !== undefined) items.maxLength = options.maxLength;
      const schema: JsonSchema = { type: 'array', items };
      if (options.maxItems !== undefined) schema.maxItems = options.maxItems;
      if (options.description) schema.description = options.description;
      return schema;
    },
  };
}

/**
 * A JSON object taken as it is (Task_16: the fields of a document version,
 * which the document type checks). A list, text or number is `invalid_format`;
 * an object longer than `maxLength` characters as JSON is `too_long`.
 */
function record(
  options: { maxLength?: number; description?: string } = {},
): FieldSchema<Record<string, unknown>, false> {
  return {
    optional: false,
    sensitive: false,
    parseField(raw) {
      if (raw === undefined || raw === null) return { ok: true, value: undefined };
      if (typeof raw !== 'object' || Array.isArray(raw))
        return { ok: false, code: 'invalid_format' };
      if (options.maxLength !== undefined && JSON.stringify(raw).length > options.maxLength) {
        return { ok: false, code: 'too_long' };
      }
      return { ok: true, value: raw as Record<string, unknown> };
    },
    jsonSchema() {
      const schema: JsonSchema = { type: 'object' };
      if (options.description) schema.description = options.description;
      return schema;
    },
  };
}

function optional<T>(field: FieldSchema<T, boolean>): FieldSchema<T, true> {
  return { ...field, optional: true };
}

export interface ObjectOptions<S extends Shape> {
  /**
   * Rules across fields (a human needs a password). They see the fields that
   * passed their own check and add errors for fields without one, so that all
   * errors are reported at once.
   */
  rules?(value: Partial<ObjectValue<S>>): FieldErrors<keyof S & string>;
}

function object<S extends Shape>(shape: S, options: ObjectOptions<S> = {}): ObjectSchema<S> {
  const keys = Object.keys(shape) as (keyof S & string)[];
  return {
    shape,
    parse(raw) {
      const input =
        typeof raw === 'object' && raw !== null && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : {};
      const errors: FieldErrors<keyof S & string> = {};
      const value: Record<string, unknown> = {};
      for (const key of keys) {
        const field = shape[key]!;
        const result = field.parseField(input[key]);
        if (!result.ok) errors[key] = result.code;
        else if (result.value !== undefined) value[key] = result.value;
        else if (!field.optional) errors[key] = 'required';
      }
      const ruleErrors: FieldErrors<keyof S & string> =
        options.rules?.(value as Partial<ObjectValue<S>>) ?? {};
      for (const key of Object.keys(ruleErrors) as (keyof S & string)[]) {
        errors[key] ??= ruleErrors[key];
      }
      if (Object.keys(errors).length > 0) return { ok: false, errors };
      return { ok: true, value: value as ObjectValue<S> };
    },
    toJsonSchema() {
      const properties: Record<string, JsonSchema> = {};
      for (const key of keys) properties[key] = shape[key]!.jsonSchema();
      return {
        type: 'object',
        additionalProperties: false,
        required: keys.filter((key) => !shape[key]!.optional),
        properties,
      };
    },
    sensitiveFields() {
      return keys.filter((key) => shape[key]!.sensitive);
    },
  };
}

/** Schema builders: `s.object({ name: s.string({ maxLength: 200 }) })`. */
export const s = { object, string, uuid, integer, boolean, stringList, record, optional };
