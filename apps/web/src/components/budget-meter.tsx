import { CircleAlert, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { BUDGET_WARNING_PERCENT, formatMicros, type BudgetStateView } from '@industryfour/core';
import { useI18n } from '../i18n/i18n.tsx';

interface BudgetMeterProps {
  budget: BudgetStateView;
  label: string;
  /** Extra line below the bar (measured / estimated); warnings come first. */
  foot?: ReactNode;
}

/**
 * Building block "Budgetbalken" (design `.meter`, organigramm): spent of the
 * monthly budget, the 80 % mark once the warning is reached, red when the
 * budget is used up and calls are refused (Task_11).
 */
export function BudgetMeter({ budget, label, foot }: BudgetMeterProps) {
  const { t, language } = useI18n();
  const percent = Math.min(100, budget.percent);
  const state = budget.exhausted ? ' is-error' : budget.warning ? ' is-warning' : '';
  const money = (micros: number) => formatMicros(micros, budget.currency, language);
  return (
    <div
      className={`meter${state}`}
      role="meter"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="meter-head">
        <span className="meter-label">{label}</span>
        <span className="meter-value">
          {t('costs.meter.value', {
            spent: money(budget.spentMicros),
            limit: money(budget.limitMicros),
          })}
        </span>
      </div>
      <div className="meter-track">
        <span className="meter-fill" style={{ width: `${percent}%` }} />
        {budget.warning || budget.exhausted ? (
          <span
            className="meter-marker"
            style={{ left: `${BUDGET_WARNING_PERCENT}%` }}
            title={t('costs.meter.threshold', { percent: String(BUDGET_WARNING_PERCENT) })}
          />
        ) : null}
      </div>
      {budget.exhausted ? (
        <span className="meter-foot">
          <CircleAlert className="icon icon-sm" aria-hidden="true" />
          {t('costs.meter.exhausted')}
        </span>
      ) : budget.warning ? (
        <span className="meter-foot">
          <TriangleAlert className="icon icon-sm" aria-hidden="true" />
          {t('costs.meter.used', { percent: String(budget.percent) })}
        </span>
      ) : null}
      {foot ? <span className="meter-foot">{foot}</span> : null}
    </div>
  );
}
