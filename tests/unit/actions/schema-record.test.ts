import { describe, expect, it } from 'vitest';
import { s } from '@industryfour/core';

// Task_16: the fields of a document version arrive as one JSON object; the
// document type checks them, the input schema only takes the object as such.

describe('a field holding a JSON object', () => {
  const schema = s.object({ fields: s.record({ maxLength: 100, description: 'Fields.' }) });

  it('takes a plain object as it is', () => {
    expect(schema.parse({ fields: { a: 1, b: [{ c: 'x' }] } })).toEqual({
      ok: true,
      value: { fields: { a: 1, b: [{ c: 'x' }] } },
    });
  });

  it('refuses lists, text and numbers, and treats a missing object as missing', () => {
    for (const raw of [[], 'text', 3]) {
      expect(schema.parse({ fields: raw })).toEqual({
        ok: false,
        errors: { fields: 'invalid_format' },
      });
    }
    expect(schema.parse({})).toEqual({ ok: false, errors: { fields: 'required' } });
  });

  it('refuses an object larger than its limit, measured as JSON', () => {
    expect(schema.parse({ fields: { text: 'x'.repeat(100) } })).toEqual({
      ok: false,
      errors: { fields: 'too_long' },
    });
  });

  it('describes itself as an object for the tool description of agents', () => {
    expect(schema.toJsonSchema().properties!.fields).toEqual({
      type: 'object',
      description: 'Fields.',
    });
  });
});
