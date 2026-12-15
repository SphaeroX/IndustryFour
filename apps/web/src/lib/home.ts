import type { MessageKey } from '../i18n/messages.de.ts';
import type { Params } from '../i18n/translate.ts';
import { summaryText, type PositionCounts } from './org-chart.ts';

type Translate = (key: MessageKey, params?: Params) => string;

export interface HomeStaff {
  subtitle: string;
  /** Step 2 "Build the org chart": done once more than the top works there. */
  organizationDone: boolean;
  organizationMeta: string;
}

const plural = (count: number) => (count === 1 ? 'one' : 'other');

/**
 * Subtitle and step 2 of the start page from the real staff (Nachprüfung der
 * Demo-Firma, Befund 2). Without counts (still loading, failed) or with the top
 * alone, the texts of a new company stay (design "geruest#leer").
 */
export function homeStaff(t: Translate, counts: PositionCounts | null): HomeStaff {
  if (!counts || counts.positions <= 1) {
    return {
      subtitle: t('home.subtitle'),
      organizationDone: false,
      organizationMeta: t('home.steps.organization.meta'),
    };
  }
  return {
    subtitle: t('home.subtitle.staffed', {
      humans: t(`org.count.humans.${plural(counts.humans)}`, { count: counts.humans }),
      agents: t(`org.count.agents.${plural(counts.agents)}`, { count: counts.agents }),
    }),
    organizationDone: true,
    organizationMeta: summaryText(t, counts),
  };
}
