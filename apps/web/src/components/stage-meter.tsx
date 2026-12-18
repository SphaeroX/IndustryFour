import type { VentureSummaryView } from '@industryfour/core';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';

/**
 * Where a venture stands (Task_22, design `projektraum#normal`): the meter
 * "Produktentstehung" with "Stufe n von m: <stage>", and below it the next
 * step and who is on turn. Uses the existing building block `.meter`.
 */
export function StageMeter({ venture }: { venture: VentureSummaryView }) {
  const { t, language } = useI18n();
  const lang = language === 'en' ? 'en' : 'de';
  const percent = Math.round(venture.permille / 10);
  const onTurn = venture.onTurn
    ? venture.onTurn.name
    : venture.nextStep === 'decide'
      ? t('ventures.decider')
      : null;
  // Task_23: in the stages after the market analysis the stage hands over documents.
  const next =
    venture.stageKey !== 'market-analysis' &&
    (venture.nextStep === 'write_report' || venture.nextStep === 'decide')
      ? `ventures.next.${venture.nextStep}_documents`
      : `ventures.next.${venture.nextStep}`;
  return (
    <div className="stack" style={{ gap: 4 }} data-venture-meter={venture.id}>
      <div
        className="meter"
        role="progressbar"
        aria-label={t('ventures.meter.label')}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="meter-head">
          <span className="meter-label">{t('ventures.meter.label')}</span>
          <span className="meter-value">
            {t('ventures.meter.value', {
              position: venture.position,
              total: venture.total,
              stage: venture.stageName[lang],
            })}
          </span>
        </div>
        <div className="meter-track">
          <span className="meter-fill" style={{ width: `${percent}%` }} />
        </div>
      </div>
      <span className="muted" style={{ fontSize: 13 }}>
        {t(next as MessageKey)}
        {onTurn ? ` · ${t('ventures.onTurn', { name: onTurn })}` : ''}
      </span>
    </div>
  );
}
