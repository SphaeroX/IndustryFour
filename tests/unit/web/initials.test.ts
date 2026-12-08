import { describe, expect, it } from 'vitest';
import { initialsOf } from '../../../apps/web/src/lib/initials.ts';

describe('initialsOf', () => {
  it('takes the first letters of the first and the last name', () => {
    expect(initialsOf('Petra Lang')).toBe('PL');
    expect(initialsOf('  anna maria  schulze ')).toBe('AS');
    expect(initialsOf('Özil')).toBe('Ö');
    expect(initialsOf('')).toBe('?');
  });
});
