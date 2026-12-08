import { describe, expect, it } from 'vitest';
import { normalizeEmail, validateLoginInput } from '@industryfour/core';

describe('validateLoginInput', () => {
  it('normalizes the address to lower case without surrounding spaces', () => {
    expect(
      validateLoginInput({ email: '  Petra.Lang@Lindner-Schrauben.SIM ', password: 'x' }),
    ).toEqual({
      ok: true,
      value: { email: 'petra.lang@lindner-schrauben.sim', password: 'x' },
    });
    expect(normalizeEmail(' A@B.SIM')).toBe('a@b.sim');
  });

  it('requires address and password', () => {
    expect(validateLoginInput({ email: ' ', password: '' })).toEqual({
      ok: false,
      errors: { email: 'required', password: 'required' },
    });
    expect(validateLoginInput(undefined).ok).toBe(false);
  });

  it('rejects overly long values', () => {
    expect(validateLoginInput({ email: 'a'.repeat(321), password: 'b'.repeat(1025) })).toEqual({
      ok: false,
      errors: { email: 'too_long', password: 'too_long' },
    });
  });
});
