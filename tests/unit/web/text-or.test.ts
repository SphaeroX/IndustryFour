import { describe, expect, it } from 'vitest';
import { translatorFor } from '../../../apps/web/src/i18n/translator.ts';
import { textOr } from '../../../apps/web/src/lib/text-or.ts';

// Nachprüfung der Demo-Firma, Befund 1 (c): a key built from a server code
// (a field error, a fallback reason) must never throw when it has no text.

const de = translatorFor('de');

describe('textOr', () => {
  it('gives the text of a known key', () => {
    expect(textOr(de, 'field.error.required', 'required')).toBe(de.t('field.error.required'));
  });

  it('gives the fallback for a key without a text', () => {
    expect(textOr(de, 'field.error.out_of_coffee', 'out_of_coffee')).toBe('out_of_coffee');
    expect(textOr(de, 'mail.fallback.moon_phase', 'moon_phase')).toBe('moon_phase');
  });
});
