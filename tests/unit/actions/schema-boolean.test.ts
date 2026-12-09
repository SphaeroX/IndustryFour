import { describe, expect, it } from 'vitest';
import { s } from '@industryfour/core';

// Task_10: switches (placeholders per connector) need a yes/no field.

describe('input schema: boolean', () => {
  const schema = s.object({
    on: s.boolean({ description: 'Switched on.' }),
    maybe: s.optional(s.boolean()),
  });

  it('accepts true and false and leaves an optional one out', () => {
    expect(schema.parse({ on: false })).toEqual({ ok: true, value: { on: false } });
    expect(schema.parse({ on: true, maybe: false })).toEqual({
      ok: true,
      value: { on: true, maybe: false },
    });
  });

  it('refuses anything that is not a boolean', () => {
    expect(schema.parse({ on: 'true' })).toEqual({
      ok: false,
      errors: { on: 'invalid_format' },
    });
    expect(schema.parse({ on: 1 })).toEqual({ ok: false, errors: { on: 'invalid_format' } });
    expect(schema.parse({})).toEqual({ ok: false, errors: { on: 'required' } });
  });

  it('describes itself as JSON Schema', () => {
    expect(schema.toJsonSchema().properties).toEqual({
      on: { type: 'boolean', description: 'Switched on.' },
      maybe: { type: 'boolean' },
    });
  });
});
