import { describe, expect, it } from 'vitest';
import type { MessageKey } from '../../../apps/web/src/i18n/messages.de.ts';
import { translatorFor } from '../../../apps/web/src/i18n/translator.ts';
import { homeStaff } from '../../../apps/web/src/lib/home.ts';

// Nachprüfung der Demo-Firma, Befund 2: the start page said "nobody but you works
// here" and left "Build the org chart" open in a company with ten positions.

const { t } = translatorFor('de');
const translate = (key: MessageKey, params?: Record<string, string | number>) => t(key, params);

describe('homeStaff', () => {
  it('keeps the texts of a new company while only the top works there or nothing is loaded', () => {
    for (const counts of [null, { positions: 1, humans: 1, agents: 0 }]) {
      expect(homeStaff(translate, counts)).toEqual({
        subtitle: t('home.subtitle'),
        organizationDone: false,
        organizationMeta: t('home.steps.organization.meta'),
      });
    }
  });

  it('names the staff and marks the org chart as built once more than the top works there', () => {
    expect(homeStaff(translate, { positions: 10, humans: 6, agents: 4 })).toEqual({
      subtitle: 'Hier arbeiten 6 Menschen und 4 KI-Agenten.',
      organizationDone: true,
      organizationMeta: '10 Stellen · 6 Menschen, 4 KI-Agenten',
    });
    expect(homeStaff(translate, { positions: 2, humans: 1, agents: 1 }).subtitle).toBe(
      'Hier arbeiten 1 Mensch und 1 KI-Agent.',
    );
  });

  it('speaks English too', () => {
    const english = translatorFor('en');
    expect(homeStaff(english.t, { positions: 3, humans: 3, agents: 0 }).subtitle).toBe(
      'Working here: 3 humans and 0 AI agents.',
    );
  });
});
