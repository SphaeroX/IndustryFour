import { describe, expect, it } from 'vitest';
import { formatMinorUnits, parseMoneyInput } from '@industryfour/core';

// Money (Roadmap/README.md, rule 6): integers in the smallest unit with a
// currency, never floating point numbers, also when reading a form.

describe('money as integer cents', () => {
  it.each([
    ['12,50', 1250],
    ['12.50', 1250],
    ['12', 1200],
    ['0,05', 5],
    ['1.234,56', 123456],
    ['1234,5', 123450],
    [' 2000 ', 200000],
  ])('reads %s as %i cent', (text, cents) => {
    expect(parseMoneyInput(text)).toBe(cents);
  });

  it.each(['', 'abc', '12,345', '-5', '1,2,3', '12e3'])('refuses %j', (text) => {
    expect(parseMoneyInput(text)).toBeNull();
  });

  it('formats cents without floating point arithmetic', () => {
    expect(formatMinorUnits(1248000, 'EUR', 'de')).toBe('12.480,00 €');
    expect(formatMinorUnits(5, 'EUR', 'de')).toBe('0,05 €');
    expect(formatMinorUnits(1248000, 'EUR', 'en')).toBe('€12,480.00');
  });
});
