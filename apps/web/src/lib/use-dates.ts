import { useMemo } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { useSession } from '../session/session.tsx';
import { dateFormats, DEFAULT_TIME_ZONE, type DateFormats } from './dates.ts';

/** Dates in the user's language and the company's time zone (B5, `lib/dates.ts`). */
export function useDateFormats(): DateFormats {
  const { language } = useI18n();
  const { state } = useSession();
  const timeZone =
    state.status === 'authenticated'
      ? (state.session.tenant.timeZone ?? DEFAULT_TIME_ZONE)
      : DEFAULT_TIME_ZONE;
  return useMemo(() => dateFormats(language, timeZone), [language, timeZone]);
}
