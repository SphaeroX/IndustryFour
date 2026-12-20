import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROLE_TITLE_SUGGESTIONS } from '@industryfour/core';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';

// Task_42 (order of the user, 20.12.2026: "Wir machen das geschlechterneutral"):
// no German name of a role or position uses the male form, neither in the
// texts of the interface nor in the agent catalog or the demo company.

const ROOT = join(import.meta.dirname, '../../..');

/** Male forms of roles and positions; plural and case endings included, never "-in"/"-innen". */
const FORBIDDEN = [
  'Teamleiter',
  'Projektleiter',
  'Vertriebsleiter',
  'Fertigungsleiter',
  'Abteilungsleiter',
  'Geschäftsführer',
  'Meister',
  'Mitarbeiter',
  'Instandhalter',
  'Verfahrensentwickler',
  'Unternehmensberater',
  'Konstrukteur',
  'Einkäufer',
  'Verkäufer',
  'Lagerist',
  'Ingenieur',
  'Techniker',
  'Sachbearbeiter',
  'Buchhalter',
  'Marktforscher',
  'Manager',
  // Task_43: "Leiter Produktion" / "Leiterin Vertrieb" are gendered too (neutral: "-leitung").
  'Leiter',
  'Leiterin',
];
const PATTERN = new RegExp(`(?<![\\p{L}])(${FORBIDDEN.join('|')})(s|n|en|e)?(?![\\p{L}])`, 'u');

function maleForms(text: string): string | null {
  return PATTERN.exec(text)?.[0] ?? null;
}

describe('gender-neutral labels', () => {
  it('the suggested role titles are neutral', () => {
    for (const code of ROLE_TITLE_SUGGESTIONS) {
      const label = de[`roleTitle.${code}` as keyof typeof de];
      expect(label, code).toBeTruthy();
      expect(maleForms(label), `roleTitle.${code}: ${label}`).toBeNull();
    }
    expect(de['roleTitle.teamLead']).toBe('Teamleitung');
    expect(de['roleTitle.projectManager']).toBe('Projektleitung');
  });

  it('no German text of the interface names a role in the male form', () => {
    const found = Object.entries(de)
      .map(([key, text]) => [key, maleForms(text)] as const)
      .filter(([, form]) => form !== null);
    expect(found).toEqual([]);
  });

  it('the agent catalog is neutral (name, role, summary, mission)', () => {
    const dir = join(ROOT, 'apps/server/agent-templates');
    const files = readdirSync(dir).filter(
      (file) => file.endsWith('.json') && !file.includes('schema'),
    );
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const template = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<
        string,
        { de?: string } | unknown
      >;
      for (const field of ['name', 'roleTitle', 'summary', 'mission']) {
        const text = (template[field] as { de?: string } | undefined)?.de ?? '';
        expect(maleForms(text), `${file} ${field}`).toBeNull();
      }
    }
  });

  it('the demo company uses neutral position titles', () => {
    const source = readFileSync(join(ROOT, 'apps/server/src/demo/demo-content.ts'), 'utf8');
    const titles = [...source.matchAll(/roleTitle: '([^']+)'/g)].map((match) => match[1]!);
    expect(titles.length).toBeGreaterThan(0);
    for (const title of titles) expect(maleForms(title), title).toBeNull();
  });
});

describe('gender-neutral scenarios', () => {
  it('the people of the simulation scenarios carry neutral position titles', () => {
    const dir = join(ROOT, 'apps/server/scenarios');
    const files = readdirSync(dir).filter((file) => file.endsWith('.json'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(join(dir, file), 'utf8');
      const titles = [...source.matchAll(/"roleTitle":\s*"([^"]+)"/g)].map((match) => match[1]!);
      for (const title of titles) expect(maleForms(title), `${file}: ${title}`).toBeNull();
    }
  });
});
