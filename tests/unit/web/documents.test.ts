import { describe, expect, it } from 'vitest';
import type { DocumentType } from '@industryfour/core';
import {
  documentStateBadge,
  emptyRow,
  fromFormValues,
  toFormValues,
} from '../../../apps/web/src/lib/documents.ts';

// Task_16: the form of a handoff document in the web UI. People type text; the
// document stores numbers as numbers, money in minor units and quantities with a unit.

const label = (text: string) => ({ de: text, en: text });
const TYPE: DocumentType = {
  format: 1,
  code: 'bill-of-materials',
  name: label('Stückliste'),
  summary: label(''),
  dataClass: 'internal',
  fields: [
    { key: 'product', type: 'text', required: true, label: label('Produkt') },
    { key: 'batch', type: 'integer', required: false, label: label('Los') },
    { key: 'targetPrice', type: 'money', required: false, label: label('Zielpreis') },
    {
      key: 'items',
      type: 'rows',
      required: true,
      label: label('Positionen'),
      columns: [
        { key: 'article', type: 'text', required: true, label: label('Artikel') },
        {
          key: 'quantity',
          type: 'quantity',
          required: true,
          label: label('Menge'),
          units: ['Stk', 'kg'],
        },
      ],
    },
  ],
};

describe('fromFormValues', () => {
  it('turns typed text into numbers, minor units and quantities and leaves out empty fields', () => {
    const fields = fromFormValues(TYPE, {
      product: '  Bilderrahmen-Schraube ',
      batch: '1.000',
      targetPrice: { amount: '12,50', currency: 'EUR' },
      items: [
        { article: 'Draht', quantity: { value: '0,25', unit: 'kg' } },
        { article: '', quantity: { value: '', unit: 'Stk' } },
      ],
    });
    expect(fields).toEqual({
      product: 'Bilderrahmen-Schraube',
      batch: 1000,
      targetPrice: { amountMinor: 1250, currency: 'EUR' },
      items: [{ article: 'Draht', quantity: { value: 0.25, unit: 'kg' } }],
    });
  });

  it('keeps what is not a number as typed, so the server names the field', () => {
    const fields = fromFormValues(TYPE, {
      product: 'X',
      batch: 'viele',
      targetPrice: { amount: '', currency: 'EUR' },
      items: [],
    });
    expect(fields).toEqual({ product: 'X', batch: 'viele', items: [] });
  });
});

describe('toFormValues', () => {
  it('shows a stored version in the form and back without loss', () => {
    const stored = {
      product: 'Schraube',
      batch: 500,
      targetPrice: { amountMinor: 1999, currency: 'EUR' },
      items: [{ article: 'Draht', quantity: { value: 2, unit: 'kg' } }],
    };
    const form = toFormValues(TYPE, stored, 'de');
    expect(form.targetPrice).toEqual({ amount: '19,99', currency: 'EUR' });
    expect(fromFormValues(TYPE, form)).toEqual(stored);
  });

  it('starts an empty document with one empty row and the first unit', () => {
    const form = toFormValues(TYPE, {}, 'en');
    expect(form.items).toEqual([emptyRow(TYPE.fields[3]!)]);
    expect(emptyRow(TYPE.fields[3]!)).toEqual({
      article: '',
      quantity: { value: '', unit: 'Stk' },
    });
  });
});

describe('documentStateBadge', () => {
  it('shows draft, waiting and approved as in the design', () => {
    expect(documentStateBadge('draft')).toEqual({ kind: 'info', key: 'documents.state.draft' });
    expect(documentStateBadge('submitted')).toEqual({
      kind: 'warning',
      key: 'documents.state.submitted',
    });
    expect(documentStateBadge('approved')).toEqual({ kind: 'ok', key: 'documents.state.approved' });
  });
});
