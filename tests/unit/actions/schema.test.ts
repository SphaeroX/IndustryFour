import { describe, expect, it } from 'vitest';
import { s } from '@industryfour/core';

const person = s.object({
  name: s.string({ maxLength: 10 }),
  login: s.string({ pattern: /^[a-z]+$/, maxLength: 5, description: 'Login name' }),
  mode: s.string({ oneOf: ['simulation', 'live'], selectable: ['simulation'] }),
  secret: s.string({ trim: false, minLength: 4, sensitive: true }),
  email: s.string({ lowercase: true }),
  note: s.optional(s.string({ maxLength: 3 })),
  count: s.integer({ min: 1, max: 9 }),
  id: s.uuid(),
});

const valid = {
  name: ' Petra ',
  login: 'petra',
  mode: 'simulation',
  secret: ' ab ',
  email: ' Petra@X.SIM ',
  count: 3,
  id: '0E9C6F0B-1B7A-4C1F-9E77-6D7D2C4A1B2C',
};

describe('input schema', () => {
  it('returns the normalized value of valid input', () => {
    expect(person.parse(valid)).toEqual({
      ok: true,
      value: {
        name: 'Petra',
        login: 'petra',
        mode: 'simulation',
        secret: ' ab ',
        email: 'petra@x.sim',
        count: 3,
        id: '0e9c6f0b-1b7a-4c1f-9e77-6d7d2c4a1b2c',
      },
    });
  });

  it('reports one error code per field', () => {
    expect(person.parse({})).toEqual({
      ok: false,
      errors: {
        name: 'required',
        login: 'required',
        mode: 'required',
        secret: 'required',
        email: 'required',
        count: 'required',
        id: 'required',
      },
    });
    expect(
      person.parse({
        ...valid,
        name: 'x'.repeat(11),
        login: 'Petra',
        mode: 'live',
        secret: 'abc',
        note: 'long',
        count: 10,
        id: 'nope',
      }),
    ).toEqual({
      ok: false,
      errors: {
        name: 'too_long',
        login: 'invalid_format',
        mode: 'not_selectable',
        secret: 'too_short',
        note: 'too_long',
        count: 'too_long',
        id: 'invalid_format',
      },
    });
    expect(person.parse({ ...valid, mode: 'both', count: 1.5 })).toEqual({
      ok: false,
      errors: { mode: 'invalid_format', count: 'invalid_format' },
    });
    expect(person.parse({ ...valid, count: 0 })).toEqual({
      ok: false,
      errors: { count: 'too_short' },
    });
  });

  it('treats a wrong type as missing and ignores unknown fields', () => {
    expect(person.parse({ ...valid, name: 42, extra: 'x' })).toEqual({
      ok: false,
      errors: { name: 'required' },
    });
    const result = person.parse({ ...valid, extra: 'x' });
    expect(result.ok && 'extra' in result.value).toBe(false);
  });

  it('rejects input that is not an object', () => {
    for (const raw of [null, 'x', 3, []]) expect(person.parse(raw).ok, String(raw)).toBe(false);
  });

  it('leaves optional fields out when they are missing or empty', () => {
    const result = person.parse({ ...valid, note: '  ' });
    expect(result.ok && 'note' in result.value).toBe(false);
  });

  it('describes itself as JSON Schema for tool descriptions (Task_12)', () => {
    expect(person.toJsonSchema()).toEqual({
      type: 'object',
      additionalProperties: false,
      required: ['name', 'login', 'mode', 'secret', 'email', 'count', 'id'],
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 10 },
        login: {
          type: 'string',
          minLength: 1,
          maxLength: 5,
          pattern: '^[a-z]+$',
          description: 'Login name',
        },
        mode: { type: 'string', enum: ['simulation'] },
        secret: { type: 'string', minLength: 4, writeOnly: true },
        email: { type: 'string', minLength: 1 },
        note: { type: 'string', minLength: 1, maxLength: 3 },
        count: { type: 'integer', minimum: 1, maximum: 9 },
        id: { type: 'string', format: 'uuid' },
      },
    });
  });

  it('lists the sensitive fields, which never reach an event', () => {
    expect(person.sensitiveFields()).toEqual(['secret']);
  });
});
