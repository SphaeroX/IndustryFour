import { useI18n } from '../i18n/i18n.tsx';

/** Placeholder for navigation targets that later tasks build. */
export function ComingSoonPage() {
  const { t } = useI18n();
  return (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('comingSoon.title')}</h1>
        <p className="page-sub">{t('comingSoon.body')}</p>
      </div>
    </div>
  );
}
