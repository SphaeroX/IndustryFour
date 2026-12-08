import { describe, expect, it } from 'vitest';
import {
  addressLocalPartOf,
  LOGIN_NAME_MAX_LENGTH,
  LOGIN_NAME_PATTERN,
  uniqueLocalPart,
} from '@industryfour/core';

describe('address of an actor', () => {
  it('is built from the name in lower case, words joined by a dot', () => {
    expect(addressLocalPartOf('Petra Lang')).toBe('petra.lang');
    expect(addressLocalPartOf('  Jonas   Krüger ')).toBe('jonas.krueger');
  });

  it('spells out umlauts and sharp s and drops accents', () => {
    expect(addressLocalPartOf('Jürgen Größe-Österle')).toBe('juergen.groesse-oesterle');
    expect(addressLocalPartOf('Zoë Müßig')).toBe('zoe.muessig');
    expect(addressLocalPartOf('René Cœur Åström')).toBe('rene.coeur.astroem');
  });

  it('keeps hyphens of names and drops other special characters', () => {
    expect(addressLocalPartOf('Einkauf-Agent')).toBe('einkauf-agent');
    expect(addressLocalPartOf("O'Brien, Seán (QS)")).toBe('obrien.sean.qs');
    expect(addressLocalPartOf('Agent #7 / Lager')).toBe('agent.7.lager');
  });

  it('always yields a valid login name, even from names without letters', () => {
    for (const name of ['Petra Lang', '— ? —', '李雷', 'Ärger', `${'Sehr lang '.repeat(20)}`]) {
      const local = addressLocalPartOf(name);
      expect(local, name).toMatch(LOGIN_NAME_PATTERN);
      expect(local.length, name).toBeLessThanOrEqual(LOGIN_NAME_MAX_LENGTH - 4);
    }
    expect(addressLocalPartOf('李雷')).toBe('akteur');
  });
});

describe('unique address', () => {
  it('takes the name when it is free', () => {
    expect(uniqueLocalPart('jonas.krueger', new Set())).toBe('jonas.krueger');
  });

  it('resolves equal names with a counter', () => {
    const taken = new Set(['jonas.krueger']);
    expect(uniqueLocalPart('jonas.krueger', taken)).toBe('jonas.krueger.2');
    taken.add('jonas.krueger.2');
    expect(uniqueLocalPart('jonas.krueger', taken)).toBe('jonas.krueger.3');
  });

  it('never hands out an address twice, whatever is taken', () => {
    const taken = new Set<string>();
    for (let index = 0; index < 25; index += 1) {
      const local = uniqueLocalPart('anna', taken);
      expect(taken.has(local)).toBe(false);
      expect(local).toMatch(LOGIN_NAME_PATTERN);
      taken.add(local);
    }
    expect(taken.size).toBe(25);
  });
});
