import { ChevronDown } from 'lucide-react';
import { useI18n } from '../i18n/i18n.tsx';
import { LANGUAGES, type Language } from '../i18n/translate.ts';

/** Language switch without a visible label (login pages, design "anmeldung"). */
export function LanguageSelect() {
  const { language, setLanguage, t } = useI18n();
  return (
    <label className="control control-select">
      <select
        aria-label={t('language.label')}
        value={language}
        onChange={(event) => setLanguage(event.target.value as Language)}
      >
        {LANGUAGES.map((code) => (
          <option key={code} value={code}>
            {t(`language.${code}`)}
          </option>
        ))}
      </select>
      <ChevronDown className="icon icon-sm" aria-hidden="true" />
    </label>
  );
}
