import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  checkProperties,
  packageOf,
  sameUnit,
  secondsPerPiece,
  type VentureProperty,
} from '@industryfour/core';

// Task_23: the rules of the construction are the system's, never the model's:
// times come from the capacity of a machine, properties only from the options
// of the scenario, quantities in the unit of the article.

const PROPERTIES: VentureProperty[] = [
  {
    key: 'werkstoff',
    name: 'Werkstoff',
    options: [
      { key: 'stahl', name: 'Stahl' },
      { key: 'edelstahl', name: 'Edelstahl' },
    ],
  },
  { key: 'abmessung', name: 'Abmessung', options: [{ key: 'm8', name: 'M8' }] },
];

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

describe('rules of the construction', () => {
  it('derives the time per piece from the capacity of the machine', () => {
    expect(secondsPerPiece(1800)).toBe(2);
    expect(secondsPerPiece(1500)).toBe(2.4);
    expect(secondsPerPiece(7)).toBe(514.286);
  });

  it('wants every property once, with one of its options', () => {
    expect(
      checkProperties(PROPERTIES, [
        { property: 'werkstoff', value: 'edelstahl' },
        { property: 'abmessung', value: 'm8' },
      ]),
    ).toEqual({});
    expect(
      checkProperties(PROPERTIES, [
        { property: 'werkstoff', value: 'gold' },
        { property: 'farbe', value: 'rot' },
        { property: 'werkstoff', value: 'stahl' },
      ]),
    ).toEqual({
      'fields.properties.0.value': 'not_selectable',
      'fields.properties.1.property': 'not_selectable',
      'fields.properties.2.property': 'taken',
      'fields.properties': 'required',
    });
    expect(checkProperties([], [])).toEqual({});
  });

  it('reads units of the catalogue and the documents alike (Stk. and Stk)', () => {
    expect(sameUnit('Stk.', 'Stk')).toBe(true);
    expect(sameUnit('kg', 'kg')).toBe(true);
    expect(sameUnit('kg', 'g')).toBe(false);
  });

  it('a package of one document keeps its check value; several get one over all', () => {
    expect(
      packageOf([{ typeCode: 'market-report', version: 3, contentHash: 'aa' }], sha256),
    ).toEqual({
      version: 3,
      contentHash: 'aa',
    });
    const many = packageOf(
      [
        { typeCode: 'routing', version: 5, contentHash: 'cc' },
        { typeCode: 'bill-of-materials', version: 4, contentHash: 'bb' },
      ],
      sha256,
    );
    expect(many.version).toBe(5);
    expect(many.contentHash).toMatch(/^[0-9a-f]{64}$/);
    // The order of writing does not matter, the content does.
    expect(
      packageOf(
        [
          { typeCode: 'bill-of-materials', version: 4, contentHash: 'bb' },
          { typeCode: 'routing', version: 5, contentHash: 'cc' },
        ],
        sha256,
      ),
    ).toEqual(many);
    expect(
      packageOf(
        [
          { typeCode: 'bill-of-materials', version: 4, contentHash: 'bx' },
          { typeCode: 'routing', version: 5, contentHash: 'cc' },
        ],
        sha256,
      ).contentHash,
    ).not.toBe(many.contentHash);
  });
});
