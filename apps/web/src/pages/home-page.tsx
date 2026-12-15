import { Check, ChevronRight, CircleCheck, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { SessionView } from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { useOpenApprovals } from '../components/app-shell.tsx';
import { HumanAvatar } from '../components/avatar.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { homeStaff } from '../lib/home.ts';
import { countPositions, type PositionCounts } from '../lib/org-chart.ts';
import { useDateFormats } from '../lib/use-dates.ts';

/**
 * Start page of a new tenant (design "geruest#leer"). Everything comes from the
 * session; founder and time of "What happened recently" come from the event
 * tenant.created (Task_04), the link leads to the audit trail.
 */
export function HomePage({ session }: { session: SessionView }) {
  const { t } = useI18n();
  const dates = useDateFormats();
  const navigate = useNavigate();
  const { tenant } = session;
  const founder = tenant.founder;
  // Task_08: pending requests I decide, from real data.
  const openApprovals = useOpenApprovals();
  // Nachprüfung der Demo-Firma: subtitle and step 2 follow the real staff.
  const [counts, setCounts] = useState<PositionCounts | null>(null);
  useEffect(() => {
    let current = true;
    void api.listActors().then((result) => {
      if (current && result.ok) setCounts(countPositions(result.data));
    });
    return () => {
      current = false;
    };
  }, []);
  const staff = homeStaff(t, counts);
  const [before, after] = t('home.recent.tenantCreated', { name: '\u0000' }).split('\u0000');

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">{t('home.title', { tenant: tenant.name })}</h1>
          <p className="page-sub">{staff.subtitle}</p>
        </div>
      </div>
      {tenant.operatingMode === 'simulation' ? (
        <Alert kind="info" title={t('home.simulation.title')} body={t('home.simulation.body')} />
      ) : null}
      <section className="card" aria-labelledby="home-steps">
        <h2 className="card-title" id="home-steps">
          {t('home.steps.title')}
        </h2>
        <ul className="list steps">
          <li className="list-item" tabIndex={0}>
            <span className="avatar avatar-sm avatar-human" aria-hidden="true">
              <Check className="icon" aria-hidden="true" />
            </span>
            <span className="list-main">
              <span className="list-title">{t('home.steps.created')}</span>
              <span className="list-meta">
                {tenant.name} · {tenant.mailDomain}
              </span>
            </span>
            <span className="badge badge-ok">
              <CircleCheck className="icon" aria-hidden="true" />
              {t('home.steps.done')}
            </span>
          </li>
          <li className="list-item" tabIndex={0}>
            {staff.organizationDone ? (
              <span className="avatar avatar-sm avatar-human" aria-hidden="true">
                <Check className="icon" aria-hidden="true" />
              </span>
            ) : (
              <span className="avatar avatar-sm avatar-system" aria-hidden="true">
                2
              </span>
            )}
            <span className="list-main">
              <span className="list-title">{t('home.steps.organization.title')}</span>
              <span className="list-meta">{staff.organizationMeta}</span>
            </span>
            {staff.organizationDone ? (
              <span className="badge badge-ok">
                <CircleCheck className="icon" aria-hidden="true" />
                {t('home.steps.done')}
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => navigate('/organization')}
              >
                <UserPlus className="icon" aria-hidden="true" />
                {t('home.steps.organization.action')}
              </button>
            )}
          </li>
          <li className="list-item" tabIndex={0}>
            <span className="avatar avatar-sm avatar-system" aria-hidden="true">
              3
            </span>
            <span className="list-main">
              <span className="list-title">{t('home.steps.scenario.title')}</span>
              <span className="list-meta">{t('home.steps.scenario.meta')}</span>
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate('/control-room')}
            >
              {t('home.steps.scenario.action')}
            </button>
          </li>
        </ul>
      </section>
      <div className="grid-kpi">
        {openApprovals > 0 ? (
          // Design "geruest": the tile leads to the approvals waiting for me.
          <Link
            className="kpi card-interactive is-warning"
            style={{ color: 'inherit', textDecoration: 'none' }}
            to="/approvals"
          >
            <span className="kpi-label">
              {t('home.kpi.approvals')}
              <ChevronRight className="icon icon-sm" aria-hidden="true" />
            </span>
            <span className="kpi-value">{openApprovals}</span>
            <span className="kpi-delta delta-flat">{t('home.kpi.approvals.open')}</span>
          </Link>
        ) : (
          <div className="kpi">
            <span className="kpi-label">{t('home.kpi.approvals')}</span>
            <span className="kpi-empty">{t('home.kpi.none')}</span>
            <span className="kpi-delta delta-flat">{t('home.kpi.approvals.hint')}</span>
          </div>
        )}
        <div className="kpi">
          <span className="kpi-label">{t('home.kpi.tasks')}</span>
          <span className="kpi-empty">{t('home.kpi.none')}</span>
          <span className="kpi-delta delta-flat">{t('home.kpi.tasks.hint')}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">{t('home.kpi.balance')}</span>
          <span className="kpi-empty">{t('home.kpi.balance.empty')}</span>
          <span className="kpi-delta delta-flat">{t('home.kpi.balance.hint')}</span>
        </div>
      </div>
      {founder ? (
        <section className="card" aria-labelledby="home-recent">
          <div className="card-head">
            <h2 className="card-title" id="home-recent">
              {t('home.recent.title')}
            </h2>
            <Link className="link text-sm" to="/audit-trail">
              {t('home.recent.auditTrail')}
            </Link>
          </div>
          <ol className="stream">
            <li className="event is-new" tabIndex={0}>
              <time className="event-time" dateTime={tenant.createdAt}>
                {dates.time(tenant.createdAt)}
              </time>
              <HumanAvatar name={founder.displayName} />
              <span className="event-main">
                <span className="event-text">
                  {before}
                  <strong>{founder.displayName}</strong>
                  {after}
                </span>
                <span className="event-meta">
                  <span>{t('home.recent.tenantCreated.kind')}</span>
                </span>
              </span>
            </li>
          </ol>
        </section>
      ) : null}
    </>
  );
}
