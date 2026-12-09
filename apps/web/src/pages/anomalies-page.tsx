import { ArrowRight, CircleCheck, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { AnomalyListView } from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { anomalyText } from '../lib/mail.ts';
import { useDates } from './tasks-page.tsx';

/**
 * Anomalies (Task_14, design addition "eingang#auffaelligkeiten"): what the
 * system computed for the agents and tasks below me (tool loops, budget burn,
 * hand-offs), with a link to the agent or the task. No model takes part.
 */

type Load =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; view: AnomalyListView };

export function AnomaliesPage() {
  const { t, language } = useI18n();
  const dates = useDates();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const reload = useCallback(async () => {
    const result = await api.getAnomalies();
    setLoad(result.ok ? { status: 'ready', view: result.data } : { status: 'error' });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const head = (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('anomalies.title')}</h1>
        <p className="page-sub">{t('anomalies.sub')}</p>
      </div>
    </div>
  );

  if (load.status === 'loading') {
    return (
      <>
        {head}
        <div className="card" aria-busy="true">
          <span className="skeleton" style={{ width: '50%', height: 16 }} />
          <span className="skeleton" style={{ width: '100%', height: 80 }} />
        </div>
      </>
    );
  }
  if (load.status === 'error') {
    return (
      <>
        {head}
        <Alert
          kind="error"
          title={t('anomalies.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload() }}
        />
      </>
    );
  }

  const { items } = load.view;
  return (
    <>
      {head}
      <section className="card" aria-label={t('anomalies.title')}>
        <ul className="list">
          {items.length === 0 ? (
            <li className="empty">
              <CircleCheck className="icon icon-lg" aria-hidden="true" />
              <span className="empty-title">{t('anomalies.empty.title')}</span>
              <span style={{ fontSize: 14 }}>{t('anomalies.empty.body')}</span>
            </li>
          ) : (
            items.map((anomaly) => {
              const text = anomalyText(anomaly, language);
              return (
                <li className="list-item" key={anomaly.id} style={{ alignItems: 'flex-start' }}>
                  <TriangleAlert className="icon" aria-hidden="true" />
                  <span className="list-main">
                    <span className="list-title">{t(`anomalies.kind.${anomaly.kind}`)}</span>
                    <span style={{ whiteSpace: 'normal' }}>
                      {t(text.key as MessageKey, text.params)}
                    </span>
                    <span className="row" style={{ flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                      <span className="list-meta">
                        <time dateTime={anomaly.detectedAt}>
                          {dates.moment(anomaly.detectedAt)}
                        </time>
                      </span>
                      {anomaly.taskId ? (
                        <Link className="btn btn-ghost btn-sm" to={`/tasks/${anomaly.taskId}`}>
                          <ArrowRight className="icon" aria-hidden="true" />
                          {t('anomalies.openTask')}
                        </Link>
                      ) : anomaly.agentId ? (
                        <Link
                          className="btn btn-ghost btn-sm"
                          to={`/organization/${anomaly.agentId}`}
                        >
                          <ArrowRight className="icon" aria-hidden="true" />
                          {t('anomalies.openAgent')}
                        </Link>
                      ) : null}
                    </span>
                  </span>
                </li>
              );
            })
          )}
        </ul>
      </section>
    </>
  );
}
