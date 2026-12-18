import { ArrowRight, ArrowLeft, Ban, Plus, Repeat, ShoppingCart } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  formatMinorUnits,
  parseMoneyInput,
  ANY_COUNTERPARTY,
  STANDING_CLASSES,
  STANDING_PERIODS,
  type StandingApprovalListView,
  type StandingApprovalView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { ActorAvatar } from '../components/avatar.tsx';
import { SelectField, TextField, useFirstErrorFocus } from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { announceApprovalsChanged } from '../lib/task-count.ts';
import { fieldErrorText } from './field-errors.ts';
import { useDates, useSave } from './tasks-page.tsx';

/**
 * Standing approvals (Task_08, design addition "eingang#dauerfreigaben"): the
 * frames I granted with their use in the current period and a revoke button,
 * the frames granted to me, the notices of every use, the form to grant one,
 * and the test purchase (stand-in for spending money until Task_18/19).
 */

type Load =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; view: StandingApprovalListView };

function useMoney() {
  const { language } = useI18n();
  return (amountMinor: number, currency: string) =>
    formatMinorUnits(amountMinor, currency, language);
}

function StandingItem({
  item,
  received = false,
  onRevoke,
  busy,
}: {
  item: StandingApprovalView;
  /** Granted to me: show who granted it, not myself. */
  received?: boolean;
  onRevoke?: () => void;
  busy?: boolean;
}) {
  const { t } = useI18n();
  const money = useMoney();
  const dates = useDates();
  const badge =
    item.state === 'active'
      ? 'badge badge-ok'
      : item.state === 'expired'
        ? 'badge'
        : 'badge badge-warning';
  const person = received ? item.grantedBy : item.grantee;
  return (
    <li className="list-item">
      <ActorAvatar kind={person.kind} name={person.displayName} />
      <span className="list-main">
        <span className="list-title">
          {t(
            item.approvalClass === 'external_message'
              ? 'standing.item.titleOffers'
              : 'standing.item.title',
            {
              purpose: item.purpose,
              counterparty:
                item.counterparty === ANY_COUNTERPARTY
                  ? t('standing.anyCustomer')
                  : item.counterparty,
            },
          )}
        </span>
        <span className="list-meta" style={{ whiteSpace: 'normal' }}>
          {t('standing.item.meta', {
            grantee: received
              ? t('standing.item.from', { name: person.displayName })
              : person.displayName,
            perUse: money(item.maxPerUseMinor, item.currency),
            used: money(item.usedInPeriodMinor, item.currency),
            perPeriod: money(item.maxPerPeriodMinor, item.currency),
            period: t(`approvals.value.period.${item.period}`),
            until: dates.day(item.validUntil),
          })}
        </span>
      </span>
      <span className={badge}>{t(`standing.state.${item.state}`)}</span>
      {onRevoke && item.state === 'active' ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={busy}
          onClick={onRevoke}
        >
          <Ban className="icon" aria-hidden="true" />
          {t('standing.revoke')}
        </button>
      ) : null}
    </li>
  );
}

function Section({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 className="list-group-title" id={id}>
        <span>{title}</span>
        <span className="count count-neutral">{count}</span>
      </h2>
      <ul className="list">{children}</ul>
    </section>
  );
}

function EmptyLine({ text }: { text: string }) {
  return (
    <li className="empty">
      <span style={{ fontSize: 14 }}>{text}</span>
    </li>
  );
}

const EMPTY_FRAME = {
  granteeId: '',
  approvalClass: 'money',
  purpose: '',
  counterparty: '',
  maxPerUse: '',
  maxPerPeriod: '',
  period: 'month',
  validUntil: '',
};

function GrantForm({ view, onSaved }: { view: StandingApprovalListView; onSaved: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const [form, setForm] = useState(EMPTY_FRAME);
  const [amountErrors, setAmountErrors] = useState<Record<string, boolean>>({});
  // B4: the first faulty field comes into view (server errors or amounts typed wrong).
  const frameErrors = useMemo(() => ({ ...errors, ...amountErrors }), [errors, amountErrors]);
  const frameRef = useFirstErrorFocus(frameErrors);

  const bind = (field: keyof typeof EMPTY_FRAME) => ({
    value: form[field],
    disabled: busy,
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [field]: event.target.value })),
  });

  async function submit() {
    const perUse = parseMoneyInput(form.maxPerUse);
    const perPeriod = parseMoneyInput(form.maxPerPeriod);
    setAmountErrors({ maxPerUse: perUse === null, maxPerPeriod: perPeriod === null });
    if (perUse === null || perPeriod === null) return;
    const data = await run(() =>
      api.createStandingApproval({
        granteeId: form.granteeId,
        // Task_25: a frame for offers to customers (class external_message).
        approvalClass: form.approvalClass,
        purpose: form.purpose,
        counterparty: form.counterparty,
        currency: 'EUR',
        maxPerUseMinor: perUse,
        maxPerPeriodMinor: perPeriod,
        period: form.period,
        validUntil: form.validUntil,
      }),
    );
    if (data) {
      setForm(EMPTY_FRAME);
      onSaved();
    }
  }

  const error = (field: string, apiField: string) =>
    amountErrors[field]
      ? t('approvals.amount.invalid')
      : fieldErrorText(i18n, 'standing.form', apiField, errors[apiField]);

  return (
    <section className="card" aria-labelledby="standing-h-form">
      <h2 className="card-title" id="standing-h-form">
        {t('standing.form.title')}
      </h2>
      <form
        ref={frameRef}
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <SelectField
          id="standing-grantee"
          label={t('standing.form.grantee')}
          error={fieldErrorText(i18n, 'standing.form', 'granteeId', errors.granteeId)}
          {...bind('granteeId')}
        >
          <option value="">{t('standing.form.grantee.choose')}</option>
          {view.grantees.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.displayName}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="standing-class"
          label={t('standing.form.class')}
          hint={t(
            form.approvalClass === 'external_message'
              ? 'standing.form.class.external_message.hint'
              : 'standing.form.class.money.hint',
          )}
          error={fieldErrorText(i18n, 'standing.form', 'approvalClass', errors.approvalClass)}
          {...bind('approvalClass')}
        >
          {STANDING_CLASSES.map((approvalClass) => (
            <option key={approvalClass} value={approvalClass}>
              {t(`standing.class.${approvalClass}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          id="standing-purpose"
          label={t('standing.form.purpose')}
          hint={t('standing.form.purpose.hint')}
          error={fieldErrorText(i18n, 'standing.form', 'purpose', errors.purpose)}
          {...bind('purpose')}
        />
        <TextField
          id="standing-counterparty"
          label={t('standing.form.counterparty')}
          {...(form.approvalClass === 'external_message'
            ? { hint: t('standing.form.counterparty.anyHint') }
            : {})}
          error={fieldErrorText(i18n, 'standing.form', 'counterparty', errors.counterparty)}
          {...bind('counterparty')}
        />
        <TextField
          id="standing-per-use"
          label={t('standing.form.maxPerUse')}
          suffix="€"
          inputMode="decimal"
          error={error('maxPerUse', 'maxPerUseMinor')}
          {...bind('maxPerUse')}
        />
        <TextField
          id="standing-per-period"
          label={t('standing.form.maxPerPeriod')}
          suffix="€"
          inputMode="decimal"
          error={error('maxPerPeriod', 'maxPerPeriodMinor')}
          {...bind('maxPerPeriod')}
        />
        <SelectField id="standing-period" label={t('standing.form.period')} {...bind('period')}>
          {STANDING_PERIODS.map((period) => (
            <option key={period} value={period}>
              {t(`approvals.value.period.${period}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          id="standing-until"
          type="date"
          label={t('standing.form.validUntil')}
          error={fieldErrorText(i18n, 'standing.form', 'validUntil', errors.validUntil)}
          {...bind('validUntil')}
        />
        {failure ? (
          <Alert
            kind="error"
            title={t('approvals.error.title')}
            body={t(`approvals.error.${failure}`)}
          />
        ) : null}
        <div className="detail-actions">
          <button type="submit" className="btn" aria-busy={busy || undefined}>
            <Plus className="icon" aria-hidden="true" />
            {t('standing.form.submit')}
          </button>
        </div>
      </form>
    </section>
  );
}

function PurchaseForm({ onDone }: { onDone: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const navigate = useNavigate();
  const { busy, errors, failure, run } = useSave();
  const purchaseRef = useFirstErrorFocus(errors);
  const [form, setForm] = useState({ amount: '', counterparty: '', purpose: '' });
  const [amountError, setAmountError] = useState(false);
  const [result, setResult] = useState<{ kind: 'done' } | { kind: 'requested'; id: string } | null>(
    null,
  );

  const bind = (field: keyof typeof form) => ({
    value: form[field],
    disabled: busy,
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [field]: event.target.value })),
  });

  async function submit() {
    const cents = parseMoneyInput(form.amount);
    setAmountError(cents === null);
    if (cents === null) return;
    setResult(null);
    const data = await run(() =>
      api.placeTestPurchase({
        amountMinor: cents,
        currency: 'EUR',
        counterparty: form.counterparty,
        purpose: form.purpose,
      }),
    );
    if (!data) return;
    setResult('approval' in data ? { kind: 'requested', id: data.approval.id } : { kind: 'done' });
    onDone();
  }

  return (
    <section className="card" aria-labelledby="standing-h-purchase">
      <h2 className="card-title" id="standing-h-purchase">
        {t('purchase.title')}
      </h2>
      <p className="muted" style={{ fontSize: 14 }}>
        {t('purchase.body')}
      </p>
      <form
        ref={purchaseRef}
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          id="purchase-amount"
          label={t('purchase.amount')}
          suffix="€"
          inputMode="decimal"
          error={
            amountError
              ? t('approvals.amount.invalid')
              : fieldErrorText(i18n, 'purchase', 'amountMinor', errors.amountMinor)
          }
          {...bind('amount')}
        />
        <TextField
          id="purchase-counterparty"
          label={t('purchase.counterparty')}
          error={fieldErrorText(i18n, 'purchase', 'counterparty', errors.counterparty)}
          {...bind('counterparty')}
        />
        <TextField
          id="purchase-purpose"
          label={t('purchase.purpose')}
          error={fieldErrorText(i18n, 'purchase', 'purpose', errors.purpose)}
          {...bind('purpose')}
        />
        {failure ? (
          <Alert
            kind="error"
            title={t('approvals.error.title')}
            body={t(`approvals.error.${failure}`)}
          />
        ) : null}
        {result?.kind === 'done' ? (
          <Alert kind="info" title={t('purchase.done.title')} body={t('purchase.done.body')} />
        ) : null}
        {result?.kind === 'requested' ? (
          <Alert
            kind="info"
            title={t('purchase.requested.title')}
            body={t('purchase.requested.body')}
            action={{
              label: t('approvals.open'),
              icon: ArrowRight,
              onClick: () => navigate(`/approvals/${result.id}`),
            }}
          />
        ) : null}
        <div className="detail-actions">
          <button type="submit" className="btn" aria-busy={busy || undefined}>
            <ShoppingCart className="icon" aria-hidden="true" />
            {t('purchase.submit')}
          </button>
        </div>
      </form>
    </section>
  );
}

export function StandingApprovalsPage() {
  const { t } = useI18n();
  const money = useMoney();
  const dates = useDates();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const result = await api.listStandingApprovals();
    setLoad(result.ok ? { status: 'ready', view: result.data } : { status: 'error' });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const head = (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">{t('standing.title')}</h1>
          <p className="page-sub">{t('standing.sub')}</p>
        </div>
      </div>
      <Link
        className="btn btn-ghost btn-sm"
        style={{ justifySelf: 'start', textDecoration: 'none' }}
        to="/approvals"
      >
        <ArrowLeft className="icon" aria-hidden="true" />
        {t('standing.back')}
      </Link>
    </>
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
          title={t('standing.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload() }}
        />
      </>
    );
  }

  const { view } = load;
  async function revoke(id: string) {
    setBusy(true);
    await api.revokeStandingApproval(id);
    setBusy(false);
    await reload();
  }
  const changed = () => {
    announceApprovalsChanged();
    void reload();
  };

  return (
    <>
      {head}
      <div className="org-layout">
        <div className="stack">
          <Section
            id="standing-h-granted"
            title={t('standing.group.granted')}
            count={view.granted.length}
          >
            {view.granted.length === 0 ? <EmptyLine text={t('standing.empty.granted')} /> : null}
            {view.granted.map((item) => (
              <StandingItem
                key={item.id}
                item={item}
                busy={busy}
                onRevoke={() => void revoke(item.id)}
              />
            ))}
          </Section>
          <Section
            id="standing-h-received"
            title={t('standing.group.received')}
            count={view.received.length}
          >
            {view.received.length === 0 ? <EmptyLine text={t('standing.empty.received')} /> : null}
            {view.received.map((item) => (
              <StandingItem key={item.id} item={item} received />
            ))}
          </Section>
          <Section
            id="standing-h-notices"
            title={t('standing.group.notices')}
            count={view.notices.length}
          >
            {view.notices.length === 0 ? <EmptyLine text={t('standing.empty.notices')} /> : null}
            {view.notices.map((use) => (
              <li className="list-item" key={use.id}>
                <ActorAvatar kind={use.actor.kind} name={use.actor.displayName} />
                <span className="list-main">
                  <span className="list-title">
                    {t('standing.notice.title', {
                      name: use.actor.displayName,
                      amount: money(use.amountMinor, use.currency),
                      counterparty: use.counterparty,
                    })}
                  </span>
                  <span className="list-meta">
                    {t('standing.notice.meta', {
                      purpose: use.purpose,
                      when: dates.moment(use.usedAt),
                    })}
                  </span>
                </span>
                <span className="badge badge-ok">
                  <Repeat className="icon icon-sm" aria-hidden="true" />
                  {t('standing.notice.badge')}
                </span>
              </li>
            ))}
          </Section>
        </div>
        <div className="stack">
          {view.grantees.length > 0 ? <GrantForm view={view} onSaved={changed} /> : null}
          {view.mayPurchase ? <PurchaseForm onDone={changed} /> : null}
        </div>
      </div>
    </>
  );
}
