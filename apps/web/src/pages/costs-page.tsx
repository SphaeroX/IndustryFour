import { ArrowRight, Pencil, Plus, Save, X } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  MICROS_PER_CENT,
  MODEL_CONNECTORS,
  formatMicros,
  microsPerMTokToText,
  parseMoneyInput,
  type ActorCostView,
  type ApprovalDetailView,
  type BudgetStateView,
  type CostCallView,
  type CostFlag,
  type CostOverviewView,
  type CostTotalsView,
  type ModelPricesView,
} from '@industryfour/core';
import { api, type Requested } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { BudgetMeter } from '../components/budget-meter.tsx';
import { SelectField, TextField, useFirstErrorFocus } from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { fieldErrorText } from './field-errors.ts';
import { useDates, useSave } from './tasks-page.tsx';

/**
 * AI costs (Task_11, design addition "geruest#ki-kosten"): what the model calls
 * of a month cost, per agent with its operating budget, per task and per call,
 * each amount with its flag (measured, estimated, unknown); setting a budget
 * (a money decision: below the top it becomes an approval request) and the
 * price list. Amounts in US dollars, as the provider bills them.
 */

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; view: CostOverviewView; prices: ModelPricesView };

const FLAG_BADGE: Record<CostFlag, string> = {
  measured: 'badge badge-ok',
  estimated: 'badge badge-warning',
  unknown: 'badge',
};

function useMoney() {
  const { language } = useI18n();
  return (micros: number, decimals: 2 | 4 = 2) => formatMicros(micros, 'USD', language, decimals);
}

/** "gemessen 61,90 $ · geschätzt 0,50 $ · 2 ohne Preis" */
function TotalsLine({ totals }: { totals: CostTotalsView }) {
  const { t } = useI18n();
  const money = useMoney();
  const parts = [
    t('costs.flag.measuredAmount', { amount: money(totals.measuredMicros) }),
    t('costs.flag.estimatedAmount', { amount: money(totals.estimatedMicros) }),
  ];
  if (totals.unknownCalls > 0) {
    parts.push(t('costs.flag.unknownCount', { count: String(totals.unknownCalls) }));
  }
  return <>{parts.join(' · ')}</>;
}

function FlagBadge({ flag }: { flag: CostFlag }) {
  const { t } = useI18n();
  return <span className={FLAG_BADGE[flag]}>{t(`costs.flag.${flag}`)}</span>;
}

function monthName(period: string, language: string) {
  return new Intl.DateTimeFormat(language, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${period}-01T00:00:00Z`));
}

/** Cent as people type them back ("120,00"); whole numbers only, no floating point. */
function centsText(cents: number, language: string): string {
  const separator = language.startsWith('de') ? ',' : '.';
  return `${Math.trunc(cents / 100)}${separator}${String(cents % 100).padStart(2, '0')}`;
}

interface BudgetFormProps {
  actorId?: string;
  label: string;
  current: BudgetStateView | null;
  onDone: (requested: ApprovalDetailView | null) => void;
  onCancel: () => void;
}

/** Monthly budget in dollars; the server decides whether it needs an approval. */
function BudgetForm({ actorId, label, current, onDone, onCancel }: BudgetFormProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const formRef = useFirstErrorFocus(errors);
  const [amount, setAmount] = useState(() =>
    current ? centsText(Math.trunc(current.limitMicros / MICROS_PER_CENT), i18n.language) : '',
  );
  const [invalid, setInvalid] = useState(false);
  const fieldId = `costs-budget-${actorId ?? 'company'}`;

  async function submit() {
    const cents = parseMoneyInput(amount);
    setInvalid(cents === null);
    if (cents === null) return;
    const data = await run(() =>
      api.setOperatingBudget({
        ...(actorId ? { actorId } : {}),
        amountMinor: cents,
        currency: 'USD',
      }),
    );
    if (data) onDone('approval' in data ? (data as Requested).approval : null);
  }

  const error = invalid
    ? t('field.error.invalid_format')
    : fieldErrorText(i18n, 'costs.budget', 'amountMinor', errors.amountMinor);
  return (
    <form
      ref={formRef}
      className="stack"
      noValidate
      aria-label={t('costs.budget.formLabel', { name: label })}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <TextField
        id={fieldId}
        label={t('costs.budget.amount')}
        hint={t('costs.budget.hint')}
        inputMode="decimal"
        autoComplete="off"
        suffix="$"
        value={amount}
        error={error}
        onChange={(event) => setAmount(event.target.value)}
      />
      {failure ? (
        <Alert kind="error" title={t('costs.budget.failed')} body={t('approvals.loadError.body')} />
      ) : null}
      <div className="detail-actions">
        <button type="submit" className="btn" aria-busy={busy || undefined}>
          <Save className="icon" aria-hidden="true" />
          {t('costs.budget.submit')}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          <X className="icon" aria-hidden="true" />
          {t('costs.budget.cancel')}
        </button>
      </div>
    </form>
  );
}

function BudgetCard({
  view,
  onChanged,
}: {
  view: CostOverviewView;
  onChanged: (requested: ApprovalDetailView | null) => void;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState<string | null>(null);
  const agents = view.actors.filter((line) => line.kind === 'agent');
  const may = view.permissions.setBudget;
  const editButton = (key: string, name: string) =>
    may && editing !== key ? (
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-label={t('costs.budget.editFor', { name })}
        onClick={() => setEditing(key)}
      >
        <Pencil className="icon" aria-hidden="true" />
        {t('costs.budget.edit')}
      </button>
    ) : null;
  const done = (requested: ApprovalDetailView | null) => {
    setEditing(null);
    onChanged(requested);
  };

  const line = (agent: ActorCostView) => (
    <li className="list-item" key={agent.actorId} style={{ display: 'block' }}>
      <div className="stack" style={{ gap: 'var(--space-2)' }}>
        <span className="row" style={{ justifyContent: 'space-between', gap: 'var(--space-2)' }}>
          <span className="list-title">{agent.displayName}</span>
          {editButton(agent.actorId, agent.displayName)}
        </span>
        {agent.budget ? (
          <BudgetMeter
            budget={agent.budget}
            label={t('costs.budget.label')}
            foot={<TotalsLine totals={agent} />}
          />
        ) : (
          <span className="list-meta" style={{ whiteSpace: 'normal' }}>
            {t('costs.budget.none')}
          </span>
        )}
        {editing === agent.actorId ? (
          <BudgetForm
            actorId={agent.actorId}
            label={agent.displayName}
            current={agent.budget}
            onDone={done}
            onCancel={() => setEditing(null)}
          />
        ) : null}
      </div>
    </li>
  );

  return (
    <section className="card" aria-labelledby="costs-h-budgets">
      <h2 className="card-title" id="costs-h-budgets">
        {t('costs.budgets.title')}
      </h2>
      <p className="muted" style={{ fontSize: 14, margin: 0 }}>
        {t('costs.budgets.sub')}
      </p>
      <ul className="list">
        <li className="list-item" style={{ display: 'block' }}>
          <div className="stack" style={{ gap: 'var(--space-2)' }}>
            <span
              className="row"
              style={{ justifyContent: 'space-between', gap: 'var(--space-2)' }}
            >
              <span className="list-title">{t('costs.cap.title')}</span>
              {editButton('company', t('costs.cap.title'))}
            </span>
            {view.company ? (
              <BudgetMeter budget={view.company} label={t('costs.cap.label')} />
            ) : (
              <span className="list-meta" style={{ whiteSpace: 'normal' }}>
                {t('costs.cap.none')}
              </span>
            )}
            {editing === 'company' ? (
              <BudgetForm
                label={t('costs.cap.title')}
                current={view.company}
                onDone={done}
                onCancel={() => setEditing(null)}
              />
            ) : null}
          </div>
        </li>
        {agents.map(line)}
        {view.systems.map((system) => (
          <li className="list-item" key={system.role} style={{ display: 'block' }}>
            <div className="stack" style={{ gap: 'var(--space-2)' }}>
              <span className="list-title">{t(`costs.system.${system.role}`)}</span>
              <TotalsLine totals={system} />
            </div>
          </li>
        ))}
      </ul>
      {agents.length === 0 ? (
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          {t('costs.budgets.noAgents')}
        </p>
      ) : null}
    </section>
  );
}

function TotalsCard({ view }: { view: CostOverviewView }) {
  const { t } = useI18n();
  const money = useMoney();
  const { totals } = view;
  return (
    <section className="card" aria-labelledby="costs-h-totals">
      <h2 className="card-title" id="costs-h-totals">
        {t('costs.totals.title')}
      </h2>
      <dl className="facts">
        <dt>{t('costs.flag.measured')}</dt>
        <dd className="num">{money(totals.measuredMicros)}</dd>
        <dt>{t('costs.flag.estimated')}</dt>
        <dd className="num">{money(totals.estimatedMicros)}</dd>
        <dt>{t('costs.flag.unknown')}</dt>
        <dd>{t('costs.totals.unknownCalls', { count: String(totals.unknownCalls) })}</dd>
        <dt>{t('costs.totals.calls')}</dt>
        <dd className="num">{totals.calls}</dd>
      </dl>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        {t('costs.totals.note')}
      </p>
    </section>
  );
}

function TaskTable({ view }: { view: CostOverviewView }) {
  const { t } = useI18n();
  const money = useMoney();
  const navigate = useNavigate();
  return (
    <section className="card" aria-labelledby="costs-h-tasks">
      <h2 className="card-title" id="costs-h-tasks">
        {t('costs.tasks.title')}
      </h2>
      {view.tasks.length === 0 ? (
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          {t('costs.tasks.empty')}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="ds-table">
            <thead>
              <tr>
                <th>{t('costs.tasks.task')}</th>
                <th className="num">{t('costs.flag.measured')}</th>
                <th className="num">{t('costs.flag.estimated')}</th>
                <th className="num">{t('costs.flag.unknown')}</th>
              </tr>
            </thead>
            <tbody>
              {view.tasks.map((task) => (
                <tr key={task.taskId}>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => navigate(`/tasks/${task.taskId}`)}
                    >
                      {task.title ?? t('costs.tasks.unknown')}
                      <ArrowRight className="icon" aria-hidden="true" />
                    </button>
                  </td>
                  <td className="num">{money(task.measuredMicros)}</td>
                  <td className="num">{money(task.estimatedMicros)}</td>
                  <td className="num">{task.unknownCalls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function CallTable({ calls }: { calls: CostCallView[] }) {
  const { t } = useI18n();
  const money = useMoney();
  const dates = useDates();
  return (
    <section className="card" aria-labelledby="costs-h-calls">
      <h2 className="card-title" id="costs-h-calls">
        {t('costs.calls.title')}
      </h2>
      {calls.length === 0 ? (
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          {t('costs.calls.empty')}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="ds-table">
            <thead>
              <tr>
                <th>{t('costs.calls.when')}</th>
                <th>{t('costs.calls.who')}</th>
                <th>{t('costs.calls.model')}</th>
                <th>{t('costs.calls.flag')}</th>
                <th className="num">{t('costs.calls.amount')}</th>
              </tr>
            </thead>
            <tbody>
              {calls.map((call) => (
                <tr key={call.callId}>
                  <td>{dates.moment(call.bookedAt)}</td>
                  <td>{call.actorName ?? t('costs.calls.system')}</td>
                  <td className="mono">{call.model}</td>
                  <td>
                    <FlagBadge flag={call.flag} />
                  </td>
                  <td className="num">
                    {call.amountMicros === null ? '–' : money(call.amountMicros, 4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function PriceCard({
  prices,
  onSaved,
}: {
  prices: ModelPricesView;
  onSaved: (next: ModelPricesView | null, requested: ApprovalDetailView | null) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const dates = useDates();
  const [open, setOpen] = useState(false);
  const { busy, errors, failure, run } = useSave();
  const formRef = useFirstErrorFocus(errors);
  const [form, setForm] = useState({
    connector: 'claude',
    model: '',
    input: '',
    output: '',
    checkedOn: '',
  });
  const active = prices.prices.filter((price) => price.active && price.connector !== 'test');
  const bind = (field: keyof typeof form) => ({
    value: form[field],
    error: fieldErrorText(i18n, 'costs.price', field, errors[field]),
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [field]: event.target.value })),
  });

  async function submit() {
    const input = Object.fromEntries(Object.entries(form).filter(([, value]) => value !== ''));
    const data = await run(() => api.addModelPrice(input));
    if (!data) return;
    setOpen(false);
    setForm((current) => ({ ...current, model: '', input: '', output: '' }));
    if ('approval' in data) onSaved(null, (data as Requested).approval);
    else onSaved(data, null);
  }

  return (
    <section className="card" aria-labelledby="costs-h-prices">
      <h2 className="card-title" id="costs-h-prices">
        {t('costs.prices.title')}
      </h2>
      <p className="muted" style={{ fontSize: 14, margin: 0 }}>
        {t('costs.prices.sub')}
      </p>
      <ul className="list">
        {active.map((price) => (
          <li className="list-item" key={`${price.connector}-${price.model}`}>
            <span className="list-main">
              <span className="list-title mono">{price.model}</span>
              <span className="list-meta" style={{ whiteSpace: 'normal' }}>
                {t('costs.prices.rates', {
                  input: microsPerMTokToText(price.inputMicrosPerMTok),
                  output: microsPerMTokToText(price.outputMicrosPerMTok),
                })}
                {' · '}
                {t('costs.prices.checked', { day: dates.day(price.checkedOn) })}
              </span>
            </span>
            <span className={price.source === 'default' ? 'badge badge-warning' : 'badge badge-ok'}>
              {t(`costs.prices.source.${price.source}`)}
            </span>
          </li>
        ))}
      </ul>
      {prices.permissions.setPrice && !open ? (
        <div className="detail-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
            <Plus className="icon" aria-hidden="true" />
            {t('costs.price.add')}
          </button>
        </div>
      ) : null}
      {open ? (
        <form
          ref={formRef}
          className="stack"
          noValidate
          aria-label={t('costs.price.add')}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <SelectField
            id="costs-price-connector"
            label={t('costs.price.connector')}
            {...bind('connector')}
          >
            {MODEL_CONNECTORS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`models.connector.${kind}`)}
              </option>
            ))}
          </SelectField>
          <TextField
            id="costs-price-model"
            label={t('costs.price.model')}
            autoComplete="off"
            spellCheck={false}
            {...bind('model')}
          />
          <TextField
            id="costs-price-input"
            label={t('costs.price.input')}
            inputMode="decimal"
            autoComplete="off"
            suffix="$"
            {...bind('input')}
          />
          <TextField
            id="costs-price-output"
            label={t('costs.price.output')}
            inputMode="decimal"
            autoComplete="off"
            suffix="$"
            {...bind('output')}
          />
          <TextField
            id="costs-price-checkedOn"
            label={t('costs.price.checkedOn')}
            type="date"
            {...bind('checkedOn')}
          />
          {failure ? (
            <Alert
              kind="error"
              title={t('costs.price.failed')}
              body={t('approvals.loadError.body')}
            />
          ) : null}
          <div className="detail-actions">
            <button type="submit" className="btn" aria-busy={busy || undefined}>
              <Save className="icon" aria-hidden="true" />
              {t('costs.price.submit')}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
              <X className="icon" aria-hidden="true" />
              {t('costs.budget.cancel')}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

export function CostsPage() {
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [period, setPeriod] = useState<string | undefined>(undefined);
  const [requested, setRequested] = useState<ApprovalDetailView | null>(null);

  const reload = useCallback(async (chosen?: string) => {
    const [view, prices] = await Promise.all([api.getCosts(chosen), api.getModelPrices()]);
    setLoad(
      view.ok && prices.ok
        ? { status: 'ready', view: view.data, prices: prices.data }
        : { status: 'error' },
    );
  }, []);

  useEffect(() => {
    void reload(period);
  }, [reload, period]);

  const head = (actions?: ReactNode) => (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('costs.title')}</h1>
        <p className="page-sub">{t('costs.sub')}</p>
      </div>
      {actions}
    </div>
  );

  if (load.status === 'loading') {
    return (
      <>
        {head()}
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
        {head()}
        <Alert
          kind="error"
          title={t('costs.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload(period) }}
        />
      </>
    );
  }

  const { view, prices } = load;
  const withoutBudget = view.actors.some((line) => line.kind === 'agent' && !line.budget);
  const changed = (approval: ApprovalDetailView | null) => {
    setRequested(approval);
    void reload(period);
  };
  return (
    <>
      {head(
        <div className="page-actions">
          <SelectField
            id="costs-period"
            label={t('costs.period')}
            value={view.period}
            onChange={(event) => setPeriod(event.target.value)}
          >
            {view.periods.map((value) => (
              <option key={value} value={value}>
                {monthName(value, language)}
              </option>
            ))}
          </SelectField>
        </div>,
      )}
      {requested ? (
        <Alert
          kind="info"
          title={t('costs.requested.title')}
          body={t('costs.requested.body', { decider: requested.decider.displayName })}
          action={{
            label: t('approvals.open'),
            icon: ArrowRight,
            onClick: () => navigate(`/approvals/${requested.id}`),
          }}
        />
      ) : null}
      {withoutBudget ? (
        <Alert kind="info" title={t('costs.noBudget.title')} body={t('costs.noBudget.body')} />
      ) : null}
      <div className="org-layout">
        <div className="stack">
          <BudgetCard view={view} onChanged={changed} />
          <TaskTable view={view} />
          <CallTable calls={view.recent} />
        </div>
        <div className="stack">
          <TotalsCard view={view} />
          <PriceCard
            prices={prices}
            onSaved={(next, approval) => {
              if (next) setLoad({ ...load, prices: next });
              setRequested(approval);
            }}
          />
        </div>
      </div>
    </>
  );
}
