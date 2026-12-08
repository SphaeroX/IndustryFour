import { describe, expect, it } from 'vitest';
import { createActorInputSchema } from '@industryfour/core';

// Bug from Task_05: "Stelle besetzen" reported the missing password of a human
// only after the other fields were fixed. All field errors come at once.
describe('input of actor.create', () => {
  it('reports the missing password of a human together with the other field errors', () => {
    expect(createActorInputSchema.parse({ kind: 'human', displayName: '', roleTitle: '' })).toEqual(
      {
        ok: false,
        errors: { displayName: 'required', roleTitle: 'required', password: 'required' },
      },
    );
    expect(createActorInputSchema.parse({})).toEqual({
      ok: false,
      errors: { displayName: 'required', roleTitle: 'required', password: 'required' },
    });
  });

  it('refuses a password for an agent together with the other field errors', () => {
    expect(
      createActorInputSchema.parse({
        kind: 'agent',
        roleTitle: 'Einkauf',
        password: 'x'.repeat(12),
      }),
    ).toEqual({ ok: false, errors: { displayName: 'required', password: 'not_selectable' } });
  });

  it('keeps a field error of the password itself', () => {
    expect(
      createActorInputSchema.parse({
        displayName: 'Jonas',
        roleTitle: 'Meister',
        password: 'kurz',
      }),
    ).toEqual({ ok: false, errors: { password: 'too_short' } });
  });

  it('accepts a role template of the concept and nothing else', () => {
    const base = { kind: 'agent', displayName: 'Agent', roleTitle: 'Einkauf' };
    expect(createActorInputSchema.parse({ ...base, roleTemplate: 'foreman' })).toMatchObject({
      ok: true,
      value: { roleTemplate: 'foreman' },
    });
    expect(createActorInputSchema.parse({ ...base, roleTemplate: 'king' })).toEqual({
      ok: false,
      errors: { roleTemplate: 'invalid_format' },
    });
  });
});
