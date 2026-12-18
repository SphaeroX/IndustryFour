import { describe, expect, it } from 'vitest';
import {
  applicableRequirements,
  bannedWordsIn,
  REGULATORY_DISCLAIMER,
  type RegulatoryRequirement,
} from '@industryfour/core';

// Task_23: the stage "regulations" gives hints, never a statement (concept 5.5
// and 9). Which requirements may apply is the system's: they come from the
// simulated catalogue of the scenario, chosen by kind and properties.

const CATALOG: RegulatoryRequirement[] = [
  { key: 'stoffe', title: 'Stoffe melden', source: 'Sim-Katalog 1' },
  {
    key: 'salznebel',
    title: 'Salznebelprüfung',
    source: 'Sim-Katalog 2',
    when: { property: 'beschichtung', values: ['zinklamelle'] },
  },
  {
    key: 'elektro',
    title: 'Isolation',
    source: 'Sim-Katalog 3',
    productKinds: ['elektroteile'],
  },
];

describe('hints on regulations', () => {
  it('chooses the requirements of the catalogue by product kind and properties', () => {
    expect(
      applicableRequirements(CATALOG, 'normschrauben', { beschichtung: 'ohne' }).map(
        (entry) => entry.key,
      ),
    ).toEqual(['stoffe']);
    expect(
      applicableRequirements(CATALOG, 'normschrauben', { beschichtung: 'zinklamelle' }).map(
        (entry) => entry.key,
      ),
    ).toEqual(['stoffe', 'salznebel']);
    expect(applicableRequirements(CATALOG, 'elektroteile', {}).map((entry) => entry.key)).toEqual([
      'stoffe',
      'elektro',
    ]);
  });

  it('finds the words of a statement in German and English, in any form', () => {
    expect(bannedWordsIn('Die Schraube erfüllt die Norm.')).toEqual(['erfüllt']);
    expect(bannedWordsIn('Das ist ZULÄSSIG und konforme Ware.')).toEqual(['ZULÄSSIG', 'konforme']);
    expect(bannedWordsIn('It is compliant and permitted; it conforms.')).toEqual([
      'compliant',
      'permitted',
      'conforms',
    ]);
    expect(bannedWordsIn('Möglicherweise einschlägig; ein Mensch prüft.')).toEqual([]);
  });

  it('says that it is no legal advice, without a word of a statement', () => {
    expect(REGULATORY_DISCLAIMER.de).toContain('Keine Rechtsberatung');
    expect(REGULATORY_DISCLAIMER.en).toContain('No legal advice');
    expect(bannedWordsIn(REGULATORY_DISCLAIMER.de)).toEqual([]);
    expect(bannedWordsIn(REGULATORY_DISCLAIMER.en)).toEqual([]);
  });
});
