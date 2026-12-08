import { describe, expect, it } from 'vitest';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';
import { en } from '../../../apps/web/src/i18n/messages.en.ts';
import {
  format,
  LANGUAGES,
  pickInitialLanguage,
  placeholdersOf,
} from '../../../apps/web/src/i18n/translate.ts';

describe('text keys', () => {
  it('ships German and English', () => {
    expect(LANGUAGES).toEqual(['de', 'en']);
  });

  it('has the same keys in both languages', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
  });

  it('uses the same placeholders in both languages and has no empty texts', () => {
    for (const key of Object.keys(de) as (keyof typeof de)[]) {
      expect(placeholdersOf(en[key]), key).toEqual(placeholdersOf(de[key]));
      expect(de[key].trim(), key).not.toBe('');
      expect(en[key].trim(), key).not.toBe('');
    }
  });

  it('names keys by area and meaning, not by German wording', () => {
    for (const key of Object.keys(de)) expect(key).toMatch(/^[a-z][A-Za-z0-9]*(\.[a-zA-Z0-9_]+)+$/);
  });
});

describe('format', () => {
  it('fills placeholders', () => {
    expect(format('Willkommen bei {tenant}', { tenant: 'Lindner' })).toBe('Willkommen bei Lindner');
    expect(placeholdersOf('{a} und {b} und {a}')).toEqual(['a', 'b']);
  });

  it('fails loudly when a placeholder value is missing', () => {
    expect(() => format('Hallo {name}', {})).toThrow(/name/);
  });
});

describe('pickInitialLanguage', () => {
  it('prefers the stored choice, then the browser language, then German', () => {
    expect(pickInitialLanguage('en', ['de-DE'])).toBe('en');
    expect(pickInitialLanguage(null, ['en-US', 'de'])).toBe('en');
    expect(pickInitialLanguage(null, ['fr-FR', 'de-AT'])).toBe('de');
    expect(pickInitialLanguage('xx', ['fr-FR'])).toBe('de');
  });
});
