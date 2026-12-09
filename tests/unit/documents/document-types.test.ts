import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkDocumentFields,
  compareVersions,
  documentText,
  parseDocumentType,
  type DocumentType,
} from '@industryfour/core';

// Handoff documents (Task_16): types are data with a checked structure.

const DIR = join(import.meta.dirname, '../../../apps/server/document-types');

const BOM: DocumentType = {
  format: 1,
  code: 'bom-test',
  name: { de: 'Stückliste', en: 'Bill of materials' },
  summary: { de: 'Teile', en: 'Parts' },
  dataClass: 'internal',
  fields: [
    { key: 'product', type: 'text', required: true, label: { de: 'Produkt', en: 'Product' } },
    {
      key: 'items',
      type: 'rows',
      required: true,
      label: { de: 'Positionen', en: 'Items' },
      columns: [
        { key: 'article', type: 'text', required: true, label: { de: 'Artikel', en: 'Article' } },
        {
          key: 'quantity',
          type: 'quantity',
          required: true,
          units: ['Stk', 'kg', 'm'],
          label: { de: 'Menge', en: 'Quantity' },
        },
        { key: 'price', type: 'money', required: false, label: { de: 'Preis', en: 'Price' } },
      ],
    },
    {
      key: 'variant',
      type: 'choice',
      required: false,
      options: ['flat', 'round'],
      label: { de: 'Kopfform', en: 'Head' },
    },
    { key: 'due', type: 'date', required: false, label: { de: 'Termin', en: 'Due' } },
    { key: 'pieces', type: 'integer', required: false, label: { de: 'Stückzahl', en: 'Pieces' } },
    { key: 'notes', type: 'longtext', required: false, label: { de: 'Notizen', en: 'Notes' } },
  ],
};

const VALID = {
  product: 'Bilderrahmen-Schraube',
  items: [
    {
      article: 'Draht 2 mm',
      quantity: { value: 0.25, unit: 'kg' },
      price: { amountMinor: 1250, currency: 'EUR' },
    },
  ],
};

describe('document types as files', () => {
  const files = readdirSync(DIR).filter(
    (name) => name.endsWith('.json') && !name.includes('schema'),
  );

  it('has the eight types of the product development, each a valid file named by its code', () => {
    const codes = files.map((file) => {
      const parsed = parseDocumentType(JSON.parse(readFileSync(join(DIR, file), 'utf8')), file);
      expect(parsed.ok, parsed.ok ? file : parsed.message).toBe(true);
      if (!parsed.ok) return '';
      expect(`${parsed.type.code}.json`).toBe(file);
      return parsed.type.code;
    });
    expect(codes).toEqual(
      expect.arrayContaining([
        'market-report',
        'project-charter',
        'requirements-spec',
        'bill-of-materials',
        'routing',
        'requirements-list',
        'costing',
        'product-copy',
      ]),
    );
  });

  it('keeps numbers out of the text: every type has required fields, quantities and money are own fields', () => {
    const types = files.map((file) => {
      const parsed = parseDocumentType(JSON.parse(readFileSync(join(DIR, file), 'utf8')), file);
      if (!parsed.ok) throw new Error(parsed.message);
      return parsed.type;
    });
    for (const type of types)
      expect(
        type.fields.some((field) => field.required),
        type.code,
      ).toBe(true);
    const bom = types.find((type) => type.code === 'bill-of-materials')!;
    const rows = bom.fields.find((field) => field.type === 'rows')!;
    expect(rows.columns!.map((column) => column.type)).toContain('quantity');
    const costing = types.find((type) => type.code === 'costing')!;
    expect(JSON.stringify(costing.fields)).toContain('"money"');
  });

  it('names file, field and problem of a broken type', () => {
    expect(parseDocumentType({ format: 1 }, 'kaputt.json')).toEqual({
      ok: false,
      message: 'kaputt.json: "code" is missing or not a valid code',
    });
    const unknownType = {
      ...BOM,
      code: 'x-test',
      fields: [{ key: 'a', type: 'float', required: true, label: { de: 'A', en: 'A' } }],
    };
    const parsed = parseDocumentType(unknownType, 'x-test.json');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.message).toContain('fields.a');
    const twice = { ...BOM, fields: [BOM.fields[0], BOM.fields[0]] };
    expect(parseDocumentType(twice, 'bom-test.json').ok).toBe(false);
  });
});

describe('structure check when saving', () => {
  it('accepts a complete document and keeps only known fields', () => {
    expect(checkDocumentFields(BOM, VALID)).toEqual({ ok: true, value: VALID });
  });

  it('refuses a missing required field and names it', () => {
    expect(checkDocumentFields(BOM, { items: VALID.items })).toEqual({
      ok: false,
      errors: { 'fields.product': 'required' },
    });
    expect(checkDocumentFields(BOM, { product: 'X', items: [] })).toEqual({
      ok: false,
      errors: { 'fields.items': 'required' },
    });
  });

  it('names the row and column of a wrong value', () => {
    const result = checkDocumentFields(BOM, {
      product: 'X',
      items: [{ article: 'Draht', quantity: { value: 2, unit: 'Liter' } }],
    });
    expect(result).toEqual({ ok: false, errors: { 'fields.items.0.quantity': 'not_selectable' } });
    const missing = checkDocumentFields(BOM, { product: 'X', items: [{ article: 'Draht' }] });
    expect(missing).toEqual({ ok: false, errors: { 'fields.items.0.quantity': 'required' } });
  });

  it('takes money only as whole minor units with a currency, never as a decimal number', () => {
    const withPrice = (price: unknown) =>
      checkDocumentFields(BOM, {
        product: 'X',
        items: [{ article: 'A', quantity: { value: 1, unit: 'Stk' }, price }],
      });
    expect(withPrice({ amountMinor: 12.5, currency: 'EUR' })).toEqual({
      ok: false,
      errors: { 'fields.items.0.price': 'invalid_format' },
    });
    expect(withPrice(12.5)).toEqual({
      ok: false,
      errors: { 'fields.items.0.price': 'invalid_format' },
    });
    expect(withPrice({ amountMinor: 1250, currency: 'eur' }).ok).toBe(false);
    expect(withPrice({ amountMinor: 1250, currency: 'EUR' }).ok).toBe(true);
  });

  it('checks quantities, choices, dates, integers and text lengths', () => {
    const base = { product: 'X', items: VALID.items };
    expect(checkDocumentFields(BOM, { ...base, variant: 'oval' })).toEqual({
      ok: false,
      errors: { 'fields.variant': 'not_selectable' },
    });
    expect(checkDocumentFields(BOM, { ...base, due: '2026-13-01' }).ok).toBe(false);
    expect(checkDocumentFields(BOM, { ...base, pieces: 1.5 }).ok).toBe(false);
    expect(checkDocumentFields(BOM, { ...base, product: 'x'.repeat(201) })).toEqual({
      ok: false,
      errors: { 'fields.product': 'too_long' },
    });
    expect(checkDocumentFields(BOM, { ...base, product: 'Zwei\nZeilen' }).ok).toBe(false);
    const negative = { article: 'A', quantity: { value: -1, unit: 'Stk' } };
    expect(checkDocumentFields(BOM, { ...base, items: [negative] }).ok).toBe(false);
    expect(checkDocumentFields(BOM, { ...base, notes: 'Zwei\nZeilen' }).ok).toBe(true);
  });

  it('refuses fields the type does not know', () => {
    expect(checkDocumentFields(BOM, { ...VALID, color: 'rot' })).toEqual({
      ok: false,
      errors: { 'fields.color': 'not_selectable' },
    });
    expect(checkDocumentFields(BOM, 'nur Text')).toEqual({
      ok: false,
      errors: { fields: 'invalid_format' },
    });
  });
});

describe('reading and comparing versions', () => {
  it('writes the fields as text with labels for search and agents', () => {
    const text = documentText(BOM, VALID, 'de');
    expect(text).toContain('Produkt: Bilderrahmen-Schraube');
    expect(text).toContain('Draht 2 mm');
    expect(text).toContain('0,25 kg');
  });

  it('lists every field with before and after and marks what changed', () => {
    const newer = {
      ...VALID,
      items: [...VALID.items, { article: 'Kopf', quantity: { value: 100, unit: 'Stk' } }],
      variant: 'flat',
    };
    const rows = compareVersions(BOM, VALID, newer, 'de');
    const changed = rows.filter((row) => row.changed).map((row) => row.path);
    expect(changed).toEqual(['items.1.article', 'items.1.quantity', 'variant']);
    const product = rows.find((row) => row.path === 'product')!;
    expect(product).toMatchObject({
      before: 'Bilderrahmen-Schraube',
      after: 'Bilderrahmen-Schraube',
    });
    const added = rows.find((row) => row.path === 'items.1.quantity')!;
    expect(added).toMatchObject({ before: '', after: '100 Stk', label: 'Positionen 2 · Menge' });
  });
});
