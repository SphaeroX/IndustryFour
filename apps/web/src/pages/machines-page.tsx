import { ArrowLeft, Factory, Gauge, RotateCcw, Wrench } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import type {
  MachinesPageView,
  MachineState,
  MachineView,
  OeeFigure,
  ProductionOrderView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { SelectField, TextAreaField, TextField } from '../components/fields.tsx';
import { SubmitButton } from '../components/submit-button.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { kindText } from '../lib/machines.ts';
import { useDateFormats } from '../lib/use-dates.ts';
import { fieldErrorText } from './field-errors.ts';

/**
 * Machines of a simulated company (Task_21, design addition for approval):
 * the machines the viewer may read with their state, the overall equipment
 * effectiveness (availability × performance × quality, ISO 22400-2), the
 * production orders and, per machine, its hours, faults, maintenance and
 * logbook. Orders, fault reports and maintenance requests are actions of the
 * catalog; nothing here changes a machine or a control directly.
 */

type Notice = { kind: 'info' | 'error'; title: string };
type Translate = ReturnType<typeof useI18n>['t'];

const DENIALS = ['already_faulted', 'already_requested', 'no_factory'] as const;

function deniedText(t: Translate, reason: string | undefined, fallback: MessageKey): string {
  return reason && (DENIALS as readonly string[]).includes(reason)
    ? t(`machines.denied.${reason}` as MessageKey)
    : t(fallback);
}

const STATE_BADGES: Record<MachineState, string> = {
  running: 'badge-ok',
  idle: '',
  no_material: 'badge-warning',
  fault: 'badge-error',
  maintenance: 'badge-info',
};

function StateBadge({ state }: { state: MachineState }) {
  const { t } = useI18n();
  return (
    <span className={`badge${STATE_BADGES[state] ? ` ${STATE_BADGES[state]}` : ''}`}>
      {t(`machines.state.${state}` as MessageKey)}
    </span>
  );
}

function usePercent() {
  const { language } = useI18n();
  const format = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (value: number | null) => (value === null ? '—' : `${format.format(value * 100)} %`);
}

/** The figure with its three factors and the definition in words. */
function Figure({ figure, label }: { figure: OeeFigure; label: string }) {
  const { t } = useI18n();
  const percent = usePercent();
  return (
    <div className="stack" style={{ gap: 4 }}>
      <span className="muted" style={{ fontSize: 13 }}>
        {label}
      </span>
      <span className="kpi-value">{percent(figure.oee)}</span>
      <dl className="mini-facts">
        <dt>{t('machines.oee.availability')}</dt>
        <dd>{percent(figure.availability)}</dd>
        <dt>{t('machines.oee.performance')}</dt>
        <dd>{percent(figure.performance)}</dd>
        <dt>{t('machines.oee.quality')}</dt>
        <dd>{percent(figure.quality)}</dd>
      </dl>
    </div>
  );
}

function OrdersTable({
  orders,
  names,
}: {
  orders: ProductionOrderView[];
  names: Map<string, string>;
}) {
  const { t, language } = useI18n();
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  if (orders.length === 0)
    return (
      <p className="muted" style={{ fontSize: 14, margin: 0 }}>
        {t('machines.orders.none')}
      </p>
    );
  return (
    <div className="table-wrap">
      <table className="ds-table">
        <thead>
          <tr>
            <th>{t('machines.orders.number')}</th>
            <th>{t('machines.orders.machine')}</th>
            <th>{t('machines.orders.product')}</th>
            <th className="num">{t('machines.orders.quantity')}</th>
            <th className="num">{t('machines.orders.good')}</th>
            <th className="num">{t('machines.orders.scrap')}</th>
            <th>{t('machines.orders.state')}</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} data-order={order.number}>
              <td>{order.number}</td>
              <td>{names.get(order.machineId) ?? '—'}</td>
              <td>{order.productName}</td>
              <td className="num">{number.format(order.quantity)}</td>
              <td className="num">{number.format(order.good)}</td>
              <td className="num">{number.format(order.scrap)}</td>
              <td>
                <span className={`badge ${order.state === 'done' ? 'badge-ok' : 'badge-info'}`}>
                  {t(`machines.orders.state.${order.state}` as MessageKey)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrderForm({ view, onDone }: { view: MachinesPageView; onDone: (notice: Notice) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [machineId, setMachineId] = useState(view.machines[0]?.id ?? '');
  const [productKind, setProductKind] = useState(view.productKinds[0]?.key ?? '');
  const [quantity, setQuantity] = useState('1000');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount < 1) {
      setError(t('field.error.invalid_format'));
      return;
    }
    setBusy(true);
    const result = await api.createProductionOrder({ machineId, productKind, quantity: amount });
    setBusy(false);
    if (!result.ok) {
      setError(
        fieldErrorText(i18n, 'machines.order', 'quantity', result.error.fields?.quantity) ??
          fieldErrorText(i18n, 'machines.order', 'productKind', result.error.fields?.productKind) ??
          deniedText(t, result.error.reason, 'machines.order.forbidden'),
      );
      return;
    }
    setError(null);
    onDone({ kind: 'info', title: t('machines.order.done', { number: result.data.order.number }) });
  }
  return (
    <section className="card" aria-labelledby="machines-h-order">
      <h2 className="card-title" id="machines-h-order">
        {t('machines.order.title')}
      </h2>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <SelectField
          id="order-machine"
          label={t('machines.order.machine')}
          value={machineId}
          onChange={(event) => setMachineId(event.target.value)}
        >
          {view.machines.map((machine) => (
            <option key={machine.id} value={machine.id}>
              {machine.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="order-product"
          label={t('machines.order.product')}
          value={productKind}
          onChange={(event) => setProductKind(event.target.value)}
        >
          {view.productKinds.map((kind) => (
            <option key={kind.key} value={kind.key}>
              {kind.name}
            </option>
          ))}
        </SelectField>
        <TextField
          id="order-quantity"
          label={t('machines.order.quantity')}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          error={error ?? undefined}
          inputMode="numeric"
          suffix={t('machines.pieces')}
        />
        <SubmitButton
          busy={busy}
          label={t('machines.order.submit')}
          busyLabel={t('machines.order.busy')}
        />
      </form>
    </section>
  );
}

function Loading() {
  return (
    <div className="card" aria-busy="true">
      <span className="skeleton" style={{ width: '50%', height: 16 }} />
      <span className="skeleton" style={{ width: '100%', height: 80 }} />
    </div>
  );
}

export function MachinesPage() {
  const i18n = useI18n();
  const { t, language } = i18n;
  const [view, setView] = useState<MachinesPageView | null | 'error'>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const reload = useCallback(async () => {
    const result = await api.getMachines();
    setView(result.ok ? result.data : 'error');
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const percent = usePercent();

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">{t('machines.title')}</h1>
          <p className="page-sub">{t('machines.sub')}</p>
        </div>
      </div>
      {notice ? <Alert kind={notice.kind} title={notice.title} body="" /> : null}
      {view === null ? (
        <Loading />
      ) : view === 'error' ? (
        <Alert
          kind="error"
          title={t('machines.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload(), icon: RotateCcw }}
        />
      ) : view.machines.length === 0 ? (
        <section className="card">
          <h2 className="card-title">{t('machines.none.title')}</h2>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>
            {t('machines.none.body')}
          </p>
        </section>
      ) : (
        <>
          <section className="card" aria-labelledby="machines-h-list">
            <h2 className="card-title" id="machines-h-list">
              <Factory className="icon" aria-hidden="true" />
              {t('machines.list.title')}
            </h2>
            <div className="table-wrap">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th>{t('controlRoom.machines.machine')}</th>
                    <th>{t('controlRoom.machines.state')}</th>
                    <th className="num">{t('controlRoom.machines.output')}</th>
                  </tr>
                </thead>
                <tbody>
                  {view.machines.map((machine) => (
                    <tr key={machine.id} data-machine={machine.key}>
                      <td>
                        <Link to={`/machines/${machine.id}`}>{machine.name}</Link>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {kindText(i18n, machine.kind)}
                        </div>
                      </td>
                      <td>
                        <StateBadge state={machine.state} />
                      </td>
                      <td className="num">
                        {machine.state === 'idle' || machine.state === 'maintenance'
                          ? '–'
                          : t('controlRoom.machines.perHour', {
                              pieces: number.format(machine.piecesPerHour),
                            })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          {view.oee ? (
            <section className="card" aria-labelledby="machines-h-oee">
              <h2 className="card-title" id="machines-h-oee">
                <Gauge className="icon" aria-hidden="true" />
                {t('controlRoom.oee.title')}
              </h2>
              <Figure figure={view.oee} label={t('machines.oee.today')} />
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                {t('controlRoom.oee.definition')}{' '}
                {t('machines.oee.targetLine', { target: percent(view.oee.targetPermille / 1000) })}
              </p>
            </section>
          ) : null}
          {view.may.order && view.productKinds.length > 0 ? (
            <OrderForm
              view={view}
              onDone={(next) => {
                setNotice(next);
                void reload();
              }}
            />
          ) : null}
          <section className="card" aria-labelledby="machines-h-orders">
            <h2 className="card-title" id="machines-h-orders">
              {t('machines.orders.title')}
            </h2>
            <OrdersTable
              orders={view.orders}
              names={new Map(view.machines.map((machine) => [machine.id, machine.name]))}
            />
          </section>
        </>
      )}
    </>
  );
}

function FaultForm({ machine, onDone }: { machine: MachineView; onDone: (n: Notice) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const dates = useDateFormats();
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const earlier = machine.faults.filter((fault) => fault.state === 'resolved').slice(0, 3);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await api.reportMachineFault({ machineId: machine.id, description });
    setBusy(false);
    if (!result.ok) {
      setError(
        fieldErrorText(i18n, 'machines.fault', 'description', result.error.fields?.description) ??
          deniedText(t, result.error.reason, 'machines.fault.forbidden'),
      );
      return;
    }
    setDescription('');
    setError(null);
    onDone({ kind: 'info', title: t('machines.fault.done') });
  }
  return (
    <section className="card" aria-labelledby="machine-h-fault">
      <h2 className="card-title" id="machine-h-fault">
        {t('machines.fault.title')}
      </h2>
      {earlier.length > 0 ? (
        <div className="stack" style={{ gap: 4 }}>
          <span className="muted" style={{ fontSize: 13 }}>
            {t('machines.fault.earlier')}
          </span>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
            {earlier.map((fault) => (
              <li key={fault.id}>
                {dates.dateTime(fault.occurredAt)} · {fault.modeName}
                {fault.log ? ` · ${fault.log.text}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form onSubmit={(event) => void submit(event)} noValidate>
        <TextAreaField
          id="fault-description"
          label={t('machines.fault.description')}
          hint={t('machines.fault.hint')}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          error={error ?? undefined}
          rows={3}
        />
        <SubmitButton
          busy={busy}
          label={t('machines.fault.submit')}
          busyLabel={t('machines.fault.busy')}
        />
      </form>
    </section>
  );
}

function MaintenanceForm({
  machine,
  onDone,
}: {
  machine: MachineView;
  onDone: (n: Notice) => void;
}) {
  const { t } = useI18n();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await api.requestMachineMaintenance({
      machineId: machine.id,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
    setBusy(false);
    if (!result.ok) {
      setError(deniedText(t, result.error.reason, 'machines.maintenance.forbidden'));
      return;
    }
    setNote('');
    setError(null);
    onDone({ kind: 'info', title: t('machines.maintenance.done') });
  }
  return (
    <section className="card" aria-labelledby="machine-h-maintenance">
      <h2 className="card-title" id="machine-h-maintenance">
        {t('machines.maintenance.title')}
      </h2>
      <p className="muted" style={{ fontSize: 14, margin: 0 }}>
        {t('machines.maintenance.hint', { hours: String(machine.maintenanceHours) })}
      </p>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <TextField
          id="maintenance-note"
          label={t('machines.maintenance.note')}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          error={error ?? undefined}
        />
        <SubmitButton
          busy={busy}
          label={t('machines.maintenance.submit')}
          busyLabel={t('machines.maintenance.busy')}
        />
      </form>
    </section>
  );
}

export function MachinePage() {
  const { machineId = '' } = useParams();
  const { t, language } = useI18n();
  const dates = useDateFormats();
  const [view, setView] = useState<MachineView | null | 'error' | 'missing'>(null);
  const [may, setMay] = useState<MachinesPageView['may'] | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const reload = useCallback(async () => {
    const [machine, list] = await Promise.all([api.getMachine(machineId), api.getMachines()]);
    setView(machine.ok ? machine.data : machine.status === 404 ? 'missing' : 'error');
    if (list.ok) setMay(list.data.may);
  }, [machineId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const changed = (next: Notice) => {
    setNotice(next);
    void reload();
  };

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <Link to="/machines" className="btn btn-ghost btn-sm" style={{ textDecoration: 'none' }}>
            <ArrowLeft className="icon" aria-hidden="true" />
            {t('machines.back')}
          </Link>
          <h1 className="page-title">
            {typeof view === 'object' && view ? view.name : t('machines.title')}
          </h1>
          {typeof view === 'object' && view ? (
            <p className="page-sub">
              <StateBadge state={view.state} />{' '}
              {t('machines.detail.age', { hours: number.format(view.ageHours) })}
            </p>
          ) : null}
        </div>
      </div>
      {notice ? <Alert kind={notice.kind} title={notice.title} body="" /> : null}
      {view === null ? (
        <Loading />
      ) : view === 'missing' ? (
        <Alert kind="error" title={t('machines.missing')} body="" />
      ) : view === 'error' ? (
        <Alert
          kind="error"
          title={t('machines.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload(), icon: RotateCcw }}
        />
      ) : (
        <>
          <section className="card" aria-labelledby="machine-h-oee">
            <h2 className="card-title" id="machine-h-oee">
              <Gauge className="icon" aria-hidden="true" />
              {t('controlRoom.oee.title')}
            </h2>
            <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
              <Figure figure={view.today} label={t('machines.oee.today')} />
              <Figure figure={view.lastSevenDays} label={t('machines.oee.week')} />
            </div>
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>
              {t('controlRoom.oee.definition')}
            </p>
          </section>
          {may?.report && view.state !== 'fault' ? (
            <FaultForm machine={view} onDone={changed} />
          ) : null}
          {may?.maintain && !view.maintenances.some((work) => work.state !== 'done') ? (
            <MaintenanceForm machine={view} onDone={changed} />
          ) : null}
          <section className="card" aria-labelledby="machine-h-faults">
            <h2 className="card-title" id="machine-h-faults">
              {t('machines.faults.title')}
            </h2>
            {view.faults.length === 0 ? (
              <p className="muted" style={{ fontSize: 14, margin: 0 }}>
                {t('machines.faults.none')}
              </p>
            ) : (
              <div className="table-wrap">
                <table className="ds-table">
                  <thead>
                    <tr>
                      <th>{t('machines.faults.when')}</th>
                      <th>{t('machines.faults.kind')}</th>
                      <th>{t('machines.faults.task')}</th>
                      <th>{t('machines.faults.state')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.faults.map((fault) => (
                      <tr key={fault.id}>
                        <td>{dates.dateTime(fault.occurredAt)}</td>
                        <td>
                          {fault.modeName}
                          {fault.description ? (
                            <div className="muted" style={{ fontSize: 12 }}>
                              {fault.description}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <Link to={`/tasks/${fault.taskId}`}>
                            {fault.assigneeName ?? t('machines.faults.open')}
                          </Link>
                        </td>
                        <td>
                          <span
                            className={`badge ${fault.state === 'open' ? 'badge-error' : 'badge-ok'}`}
                          >
                            {t(`machines.faults.state.${fault.state}` as MessageKey)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="card" aria-labelledby="machine-h-log">
            <h2 className="card-title" id="machine-h-log">
              <Wrench className="icon" aria-hidden="true" />
              {t('machines.log.title')}
            </h2>
            {view.logbook.length === 0 ? (
              <p className="muted" style={{ fontSize: 14, margin: 0 }}>
                {t('machines.log.none')}
              </p>
            ) : (
              <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 12 }}>
                {view.logbook.map((entry) => (
                  <li key={entry.id} data-log={entry.kind}>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {dates.dateTime(entry.createdAt)} ·{' '}
                      {entry.about ?? t('machines.log.maintenance')} · {entry.authorName} (
                      {t(`machines.log.origin.${entry.authorKind}` as MessageKey)})
                    </div>
                    <div style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{entry.text}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card" aria-labelledby="machine-h-hours">
            <h2 className="card-title" id="machine-h-hours">
              {t('machines.hours.title')}
            </h2>
            {view.hours.length === 0 ? (
              <p className="muted" style={{ fontSize: 14, margin: 0 }}>
                {t('machines.hours.none')}
              </p>
            ) : (
              <div className="table-wrap">
                <table className="ds-table">
                  <thead>
                    <tr>
                      <th>{t('machines.hours.hour')}</th>
                      <th>{t('controlRoom.machines.state')}</th>
                      <th className="num">{t('machines.orders.good')}</th>
                      <th className="num">{t('machines.orders.scrap')}</th>
                      <th className="num">{t('machines.hours.down')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...view.hours].reverse().map((hour) => (
                      <tr key={hour.tick}>
                        <td>{dates.dateTime(hour.hourStart)}</td>
                        <td>
                          <StateBadge state={hour.state} />
                        </td>
                        <td className="num">{hour.good}</td>
                        <td className="num">{hour.scrap}</td>
                        <td className="num">
                          {hour.unplannedDownMinutes + hour.plannedDownMinutes}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="card" aria-labelledby="machine-h-orders">
            <h2 className="card-title" id="machine-h-orders">
              {t('machines.orders.title')}
            </h2>
            <OrdersTable orders={view.orders} names={new Map([[view.id, view.name]])} />
          </section>
        </>
      )}
    </>
  );
}
