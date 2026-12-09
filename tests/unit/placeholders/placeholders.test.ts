import { describe, expect, it } from 'vitest';
import {
  assignPlaceholders,
  createDetector,
  defusePlaceholders,
  isValidIban,
  pseudonymizeText,
  restorePlaceholders,
  type PlaceholderEntry,
} from '@industryfour/core';
import { GLOSSARY } from '../../fixtures/placeholders/corpus.ts';

// Task_10: fixed expectations from docs/research/Task_10-platzhalter-verfahren.md
// (section 9), not derived from the implementation.

const detector = createDetector(GLOSSARY);

/** Pseudonymizes several texts in one conversation and returns them with the table. */
function run(texts: string[], table: PlaceholderEntry[] = []) {
  const out: string[] = [];
  for (const text of texts) {
    const result = pseudonymizeText(text, detector, table);
    table = result.table;
    out.push(result.text);
  }
  return { out, table };
}

describe('placeholders: master data', () => {
  it('gives every spelling and inflection of a customer the same placeholder', () => {
    const { out } = run([
      'Müller Maschinenbau GmbH',
      'Müller Maschinenbau',
      'die Fa. Müller',
      'Müllers Angebot',
      'MÜLLER MASCHINENBAU GMBH',
      'Mueller Maschinenbau',
      "Müller's order",
    ]);
    expect(out).toEqual([
      '[KUNDE_1]',
      '[KUNDE_1]',
      'die Fa. [KUNDE_1]',
      '[KUNDE_1] Angebot',
      '[KUNDE_1]',
      '[KUNDE_1]',
      '[KUNDE_1] order',
    ]);
  });

  it('types placeholders by kind and numbers them per kind', () => {
    const { out } = run([
      'Sabine Hoffmann bestellt bei Stahlhandel Ostermann GmbH für Weber Fahrzeugtechnik AG und Nordwind.',
    ]);
    expect(out[0]).toBe('[PERSON_1] bestellt bei [LIEFERANT_1] für [KUNDE_1] und [KUNDE_2].');
  });

  it('finds staff by full name, last name, initial and unique first name', () => {
    const { out } = run([
      'Jonas Krüger',
      'Herr Krüger',
      'J. Krüger',
      'Krüger, Jonas',
      'Jonas hat geschrieben',
    ]);
    expect(out).toEqual([
      '[PERSON_1]',
      'Herr [PERSON_1]',
      '[PERSON_1]',
      '[PERSON_1]',
      '[PERSON_1] hat geschrieben',
    ]);
  });

  it('matches part numbers regardless of case and separators', () => {
    const { out } = run(['SR-M8-40', 'sr m8 40', 'Z-2026-0815']);
    expect(out).toEqual(['[ARTIKEL_1]', '[ARTIKEL_1]', '[ARTIKEL_2]']);
  });

  it('does not take a lower-case word for a single-word name ("lang" is not Petra Lang)', () => {
    const { out } = run(['Die Lieferung dauert drei Wochen lang.']);
    expect(out[0]).toBe('Die Lieferung dauert drei Wochen lang.');
  });

  it('keeps the same placeholder across calls of one conversation', () => {
    const first = run(['Angebot für Weber Fahrzeugtechnik AG']);
    const second = run(['Weber Fahrzeugtechnik AG und Müller'], first.table);
    expect(first.out[0]).toBe('Angebot für [KUNDE_1]');
    expect(second.out[0]).toBe('[KUNDE_1] und [KUNDE_2]');
  });
});

describe('placeholders: patterns', () => {
  it('checks the IBAN check digits (ISO 7064 MOD 97-10)', () => {
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(isValidIban('DE89 3704 0044 0532 0130 01')).toBe(false);
    expect(isValidIban('AT61 1904 3002 3457 3201')).toBe(true);
  });

  it('replaces an IBAN even with a wrong check digit when country and length fit', () => {
    const { out } = run(['IBAN DE89 3704 0044 0532 0130 01.']);
    expect(out[0]).toBe('IBAN [IBAN_1].');
  });

  it('gives the same e-mail address, phone number and amount the same placeholder', () => {
    const { out } = run([
      'Mail an Einkauf@Weber.de, Tel. 07131 98765-12, Betrag 1.200,00 €',
      'einkauf@weber.de und 07131 98765-12 und 1.200,00 €',
    ]);
    expect(out[0]).toBe('Mail an [EMAIL_1], Tel. [TELEFON_1], Betrag [BETRAG_1]');
    expect(out[1]).toBe('[EMAIL_1] und [TELEFON_1] und [BETRAG_1]');
  });

  it('leaves quantities, norms, dates and times alone', () => {
    const text = 'Bitte 10000 Schrauben M8x40 nach DIN 933 bis 12.03.2027, 14:30 Uhr, Klasse 8.8.';
    expect(run([text]).out[0]).toBe(text);
  });
});

describe('placeholders: on the way back', () => {
  const table: PlaceholderEntry[] = assignPlaceholders(
    [],
    [
      { kind: 'KUNDE', key: 'g:c-mueller', value: 'Müller Maschinenbau GmbH' },
      { kind: 'LIEFERANT', key: 'g:s-sieber', value: 'Drahtwerk Sieber AG' },
    ],
  ).table;

  it('restores every known placeholder, also when used twice or not at all', () => {
    expect(restorePlaceholders('[KUNDE_1] bestellt; [KUNDE_1] zahlt.', table)).toEqual({
      ok: true,
      text: 'Müller Maschinenbau GmbH bestellt; Müller Maschinenbau GmbH zahlt.',
    });
    expect(restorePlaceholders('Nichts zu tun.', table)).toEqual({
      ok: true,
      text: 'Nichts zu tun.',
    });
  });

  it.each([
    ['an invented placeholder', 'Bestellung bei [LIEFERANT_9]', 'unknown'],
    ['a changed case', 'Bestellung bei [Lieferant_1]', 'altered'],
    ['a missing underscore', 'Bestellung bei [LIEFERANT 1]', 'altered'],
    ['missing brackets', 'Bestellung bei LIEFERANT_1', 'altered'],
    ['a missing closing bracket', 'Bestellung bei [LIEFERANT_1 morgen', 'altered'],
    ['a leading zero', 'Bestellung bei [LIEFERANT_01]', 'altered'],
  ])('refuses %s instead of guessing', (_name, text, problem) => {
    expect(restorePlaceholders(text, table)).toEqual({ ok: false, problem });
  });

  it('does not take ordinary text for a placeholder', () => {
    expect(restorePlaceholders('Kunde 1 von 3 hat bestellt.', table)).toEqual({
      ok: true,
      text: 'Kunde 1 von 3 hat bestellt.',
    });
  });
});

describe('placeholders: foreign placeholders in the input', () => {
  it('defuses placeholder-like text so that it can never be restored', () => {
    expect(defusePlaceholders('Bitte an [KUNDE_1] liefern, Kopie an LIEFERANT_2.')).toBe(
      'Bitte an (KUNDE 1) liefern, Kopie an LIEFERANT 2.',
    );
    const { out, table } = run(['Bitte an [KUNDE_1] liefern, nicht an Nordwind.']);
    expect(out[0]).toBe('Bitte an (KUNDE 1) liefern, nicht an [KUNDE_1].');
    expect(restorePlaceholders('(KUNDE 1)', table)).toEqual({ ok: true, text: '(KUNDE 1)' });
  });
});

describe('placeholders: assigning', () => {
  it('never gives two keys the same placeholder, nor one key two', () => {
    const first = assignPlaceholders(
      [],
      [
        { kind: 'KUNDE', key: 'a', value: 'A' },
        { kind: 'KUNDE', key: 'a', value: 'A' },
        { kind: 'KUNDE', key: 'b', value: 'B' },
      ],
    );
    expect(first.table.map((entry) => entry.placeholder)).toEqual(['[KUNDE_1]', '[KUNDE_2]']);
    expect(first.added).toHaveLength(2);
    const second = assignPlaceholders(first.table, [
      { kind: 'KUNDE', key: 'b', value: 'B' },
      { kind: 'PERSON', key: 'c', value: 'C' },
    ]);
    expect(second.added).toEqual([
      { placeholder: '[PERSON_1]', kind: 'PERSON', key: 'c', value: 'C' },
    ]);
  });
});
