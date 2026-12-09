import { describe, expect, it } from 'vitest';
import { s } from '@industryfour/core';

// Task_12: the tool list of an agent is a list of action names.
const schema = s.object({
  tools: s.stringList({ pattern: /^[a-z]+(\.[a-z]+)+$/, maxItems: 3, description: 'Tools.' }),
  extra: s.optional(s.stringList({ maxItems: 2 })),
});

describe('string list field', () => {
  it('accepts a list of matching strings, trimmed and without duplicates', () => {
    const result = schema.parse({ tools: [' task.view ', 'task.accept', 'task.view'] });
    expect(result).toEqual({ ok: true, value: { tools: ['task.view', 'task.accept'] } });
  });

  it('accepts an empty list as a value, not as missing', () => {
    expect(schema.parse({ tools: [] })).toEqual({ ok: true, value: { tools: [] } });
  });

  it('reports a missing list, a wrong item and too many items', () => {
    expect(schema.parse({})).toEqual({ ok: false, errors: { tools: 'required' } });
    expect(schema.parse({ tools: ['Task.View'] })).toEqual({
      ok: false,
      errors: { tools: 'invalid_format' },
    });
    expect(schema.parse({ tools: [1] })).toEqual({
      ok: false,
      errors: { tools: 'invalid_format' },
    });
    expect(schema.parse({ tools: 'task.view' })).toEqual({
      ok: false,
      errors: { tools: 'invalid_format' },
    });
    expect(schema.parse({ tools: ['a.b', 'a.c', 'a.d', 'a.e'] })).toEqual({
      ok: false,
      errors: { tools: 'too_long' },
    });
  });

  it('describes itself as a JSON Schema array of strings', () => {
    expect(schema.toJsonSchema().properties!.tools).toEqual({
      type: 'array',
      items: { type: 'string', pattern: '^[a-z]+(\\.[a-z]+)+$' },
      maxItems: 3,
      description: 'Tools.',
    });
  });
});
