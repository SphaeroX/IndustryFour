import {
  ArrowRight,
  Bot,
  CircleCheck,
  CircleMinus,
  Clock,
  Factory,
  Gauge,
  History,
  Info,
  ListChecks,
  Lock,
  Minus,
  Package,
  OctagonX,
  Pause,
  Play,
  RotateCcw,
  Scale,
  SkipForward,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  formatMicros,
  formatMinorUnits,
  SIMULATION_MAIL_SUFFIX,
  SIMULATION_TEMPOS,
  type SimulationTempo,
  type ComparisonView,
  type EventView,
  type MachineState,
  type SimulationView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { ActorAvatar } from '../components/avatar.tsx';
import { EventSentence } from '../components/event-sentence.tsx';
import { SelectField, TextField } from '../components/fields.tsx';
import { SubmitButton } from '../components/submit-button.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { eventLabelKey } from '../lib/event-text.ts';
import { kindText } from '../lib/machines.ts';
import { latestOnly } from '../lib/latest-only.ts';
import { useSession } from '../session/session.tsx';
import { fieldErrorText } from './field-errors.ts';

/**
 * Simulation control room (Task_17, design "leitstand"): the clock tile with
 * simulation time, state and the emergency stop; pause, continue, one step and
 * tempo. "Uhr anhalten" steers only the simulation time; the emergency stop of
 * the agents lives in the org chart. Beside it the real model costs of the
 * run and the event stream of the simulation. The page asks the server every
 * two seconds (decision of Task_17: polling, no push channel). The other
 * tiles come with Tasks 18 to 21.
 */

/** How many events the stream shows. */
const STREAM_LENGTH = 8;

/** How often the control room asks for the clock (real time). */
export const CONTROL_ROOM_POLL_MS = 2_000;

type Running = Extract<SimulationView, { simulated: true }>;
type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; view: SimulationView };

export function ControlRoomPage() {
  const { t, language } = useI18n();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [denied, setDenied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [events, setEvents] = useState<EventView[] | null>(null);

  // Polled answers can overtake each other under load: only the newest counts,
  // so a late answer from before a new run never shows the old run again.
  const reload = useMemo(
    () =>
      latestOnly(
        () => Promise.all([api.getSimulation(), api.listEvents(`?limit=${STREAM_LENGTH * 3}`)]),
        ([result, page]) => {
          // Without the right to read the audit trail the stream stays away.
          if (page.ok) setEvents(page.data.items);
          else if (page.status === 403) setEvents(null);
          setLoad((current) =>
            result.ok
              ? { status: 'ready', view: result.data }
              : current.status === 'ready'
                ? current
                : { status: 'error' },
          );
        },
      ),
    [],
  );

  useEffect(() => {
    void reload();
    const timer = setInterval(() => void reload(), CONTROL_ROOM_POLL_MS);
    return () => clearInterval(timer);
  }, [reload]);

  async function steer(run: () => ReturnType<typeof api.getSimulation>) {
    setBusy(true);
    setDenied(null);
    const result = await run();
    setBusy(false);
    if (result.ok) setLoad({ status: 'ready', view: result.data });
    else setDenied(result.error.reason ?? 'forbidden');
  }

  const view = load.status === 'ready' ? load.view : null;
  const run = view?.simulated ? view : null;

  return (
    <div data-density="compact" className="control-room" style={{ display: 'contents' }}>
      <div className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">
            {t('controlRoom.title')}{' '}
            <span className="mode-chip">
              <Info className="icon icon-sm" aria-hidden="true" />
              {t('controlRoom.mode')}
            </span>
          </h1>
          <p className="page-sub">{subLine(t, language, load, run)}</p>
        </div>
      </div>
      {run?.emergencyStop ? (
        <div className="alert alert-error" role="alert">
          <OctagonX className="icon" aria-hidden="true" />
          <span className="alert-title">
            {t('controlRoom.stop.title', {
              time: clockParts({ ...run, simTime: run.emergencyStop.since }, language).time,
            })}
          </span>
          <span className="alert-body">
            {t('controlRoom.stop.body', {
              name: run.emergencyStop.byName ?? t('controlRoom.stop.someone'),
            })}
          </span>
          <span className="alert-actions">
            <Link
              className="btn btn-secondary btn-sm"
              to="/organization"
              style={{ textDecoration: 'none' }}
            >
              {t('controlRoom.stop.action')}
            </Link>
          </span>
        </div>
      ) : null}
      {load.status === 'error' ? (
        <Alert
          kind="error"
          title={t('controlRoom.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload() }}
        />
      ) : null}
      <div className="phone-only">
        <div className="hint-line">
          <Info className="icon" aria-hidden="true" />
          <span>{t('controlRoom.phoneHint')}</span>
        </div>
      </div>
      {view && !view.simulated ? (
        <section className="card" aria-label={t('controlRoom.none.title')}>
          <div className="empty">
            <CircleMinus className="icon icon-lg" aria-hidden="true" />
            <span className="empty-title">{t('controlRoom.none.title')}</span>
            <span style={{ fontSize: 14 }}>{t('controlRoom.none.body')}</span>
          </div>
          <NewScenarioCompany />
        </section>
      ) : (
        <div className="tiles">
          {load.status === 'loading' ? (
            <section className="tile span-4" data-tile="uhr" aria-busy="true">
              <span className="skeleton" style={{ width: '40%', height: 12 }} />
              <span className="skeleton" style={{ width: '70%', height: 24 }} />
              <span className="skeleton" style={{ width: '100%', height: 60 }} />
            </section>
          ) : run ? (
            <ClockTile
              run={run}
              busy={busy}
              denied={denied}
              onStart={(tempo) => void steer(() => api.startSimulation(tempo))}
              onPause={() => void steer(() => api.pauseSimulation())}
              onStep={() =>
                void steer(async () => {
                  // One step while the clock runs: it pauses first, then steps once.
                  if (run.state === 'running') {
                    const paused = await api.pauseSimulation();
                    if (!paused.ok) return paused;
                  }
                  return api.stepSimulation();
                })
              }
              onTempo={(tempo) => void steer(() => api.setSimulationTempo(tempo))}
            />
          ) : null}
          {run ? <BalanceTile run={run} /> : null}
          {run ? <CostTile run={run} /> : null}
          {run ? <OrderBookTile run={run} /> : null}
          {run ? <StockTile run={run} /> : null}
          {run?.machines ? <MachinesTile run={run} /> : null}
          {run?.oee ? <OeeTile run={run} /> : null}
          {run ? <AgentsTile run={run} /> : null}
          {run && events ? <StreamTile run={run} events={events} /> : null}
          {run?.comparison ? <ComparisonTile run={run} comparison={run.comparison} /> : null}
          {run ? <ResetTile run={run} onReset={() => void reload()} /> : null}
        </div>
      )}
    </div>
  );
}

type Translate = ReturnType<typeof useI18n>['t'];

function scenarioName(run: Running, language: string): string {
  if (!run.scenario.name) return run.scenario.code;
  return language === 'en' ? run.scenario.name.en : run.scenario.name.de;
}

function subLine(t: Translate, language: string, load: Load, run: Running | null): string {
  if (load.status === 'loading') return t('app.loading');
  if (!run) return t('controlRoom.sub.none');
  const scenario = scenarioName(run, language);
  if (notStarted(run) && !run.emergencyStop) return t('controlRoom.sub.notStarted', { scenario });
  if (run.state === 'running') return t('controlRoom.sub.running', { scenario, seed: run.seed });
  return t('controlRoom.sub.other', { scenario, seed: run.seed });
}

function notStarted(run: Running): boolean {
  return run.state === 'paused' && run.tick === 0;
}

/** Weekday and time in the time zone of the company. */
function clockParts(run: Running, language: string) {
  const at = new Date(run.simTime);
  const locale = language === 'en' ? 'en-GB' : 'de-DE';
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: run.timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: run.timeZone, weekday: 'short' })
    .format(at)
    .replace(/\.$/, '');
  return { time, weekday };
}

function ClockTile(props: {
  run: Running;
  busy: boolean;
  denied: string | null;
  onStart: (tempo?: SimulationTempo) => void;
  onPause: () => void;
  onStep: () => void;
  onTempo: (tempo: SimulationTempo) => void;
}) {
  const { run, busy, denied } = props;
  const { t, language } = useI18n();
  const { time, weekday } = clockParts(run, language);
  const stopped = run.emergencyStop !== null || run.haltReason === 'emergency_stop';
  const budget = !stopped && run.haltReason === 'budget_exhausted';
  const fresh = notStarted(run);
  const running = run.state === 'running';
  const value =
    running || (!fresh && !stopped)
      ? t('controlRoom.clock.valueWeekday', { day: run.day, weekday, time })
      : t('controlRoom.clock.value', { day: run.day, time });
  const tileClass = `tile span-4${stopped ? ' is-error' : budget ? ' is-warning' : ''}`;

  return (
    <section className={tileClass} data-tile="uhr" aria-labelledby="t-uhr">
      <div className="tile-head">
        <h2 className="tile-title" id="t-uhr">
          <Clock className="icon" aria-hidden="true" />
          {t('controlRoom.clock.title')}
        </h2>
      </div>
      <span className="clock-value">{value}</span>
      {stopped ? (
        <span className="badge badge-error">
          <OctagonX className="icon" aria-hidden="true" />
          {t('controlRoom.clock.byStop')}
        </span>
      ) : budget ? (
        <span className="badge badge-warning">
          <TriangleAlert className="icon" aria-hidden="true" />
          {t('controlRoom.clock.byBudget')}
        </span>
      ) : fresh ? (
        <span className="badge">
          <CircleMinus className="icon" aria-hidden="true" />
          {t('controlRoom.clock.notStarted')}
        </span>
      ) : (
        <span className="row" style={{ gap: 'var(--space-2)' }}>
          {running ? (
            <span className="badge badge-ok">
              <CircleCheck className="icon" aria-hidden="true" />
              {t('controlRoom.clock.running')}
            </span>
          ) : (
            <span className="badge">
              <Pause className="icon" aria-hidden="true" />
              {t('controlRoom.clock.paused')}
            </span>
          )}
          <span className="badge">
            <CircleMinus className="icon" aria-hidden="true" />
            {t('controlRoom.clock.noStop')}
          </span>
        </span>
      )}
      <div className="clock-controls">
        {fresh && !stopped ? (
          <button type="button" className="btn" disabled={busy} onClick={() => props.onStart()}>
            <Play className="icon" aria-hidden="true" />
            {t('controlRoom.clock.start')}
          </button>
        ) : running ? (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={props.onPause}
          >
            <Pause className="icon" aria-hidden="true" />
            {t('controlRoom.clock.pause')}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy || stopped}
            onClick={() => props.onStart()}
          >
            <Play className="icon" aria-hidden="true" />
            {t('controlRoom.clock.resume')}
          </button>
        )}
        {fresh && !stopped ? null : (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy || stopped}
            onClick={props.onStep}
          >
            <SkipForward className="icon" aria-hidden="true" />
            {t('controlRoom.clock.step')}
          </button>
        )}
        <SelectField
          id="tempo"
          label={t('controlRoom.clock.tempo')}
          value={run.tempo}
          disabled={busy || stopped}
          onChange={(event) => props.onTempo(event.target.value as SimulationTempo)}
        >
          {SIMULATION_TEMPOS.map((tempo) => (
            <option key={tempo} value={tempo}>
              {t(`controlRoom.tempo.${tempo}` as MessageKey)}
            </option>
          ))}
        </SelectField>
      </div>
      {denied ? (
        <span className="field-error" role="alert">
          <OctagonX className="icon icon-sm" aria-hidden="true" />
          {t(deniedKey(denied))}
        </span>
      ) : null}
      <span className="hint-line">
        {stopped ? (
          <Lock className="icon" aria-hidden="true" />
        ) : (
          <Info className="icon" aria-hidden="true" />
        )}
        <span>{hintOf(t, run, { stopped, budget, fresh, language })}</span>
      </span>
    </section>
  );
}

const DENIALS = [
  'no_company_budget',
  'budget_exhausted',
  'emergency_stop',
  'already_running',
  'not_running',
] as const;

function deniedKey(reason: string): MessageKey {
  return (DENIALS as readonly string[]).includes(reason)
    ? (`controlRoom.denied.${reason}` as MessageKey)
    : 'controlRoom.denied.forbidden';
}

function hintOf(
  t: Translate,
  run: Running,
  state: { stopped: boolean; budget: boolean; fresh: boolean; language: string },
): string {
  if (state.stopped) return t('controlRoom.hint.stop');
  if (state.budget) return t('controlRoom.hint.budget');
  if (state.fresh) {
    const capital = run.scenario.capital
      ? new Intl.NumberFormat(state.language === 'en' ? 'en-GB' : 'de-DE', {
          style: 'currency',
          currency: run.scenario.capital.currency,
          maximumFractionDigits: 0,
        }).format(run.scenario.capital.amountMinor / 100)
      : '';
    return t('controlRoom.hint.notStarted', {
      scenario: scenarioName(run, state.language),
      seed: run.seed,
      capital,
    });
  }
  return t('controlRoom.hint.running');
}

/**
 * Addition without its own design picture (docs/design.md): a new run of the
 * scenario as a new company. Says honestly what repeats and what does not.
 */
/** Whole units of a balance for the KPI ("48.250" / "48,250"); the cents stay in the ledger. */
function wholeUnits(amountMinor: number, language: string): string {
  return new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(
    Math.trunc(amountMinor / 100),
  );
}

/**
 * Tile "Kontostand" (Task_18): the balance of the simulated bank in play money
 * and its change since the end of the previous simulated day.
 */
function BalanceTile({ run }: { run: Running }) {
  const { t, language } = useI18n();
  const bank = run.bank;
  const head = (
    <div className="tile-head">
      <h2 className="tile-title" id="t-kontostand">
        <Wallet className="icon" aria-hidden="true" />
        {t('controlRoom.balance.title')}
      </h2>
    </div>
  );
  if (!bank) {
    return (
      <section className="tile span-4" data-tile="kontostand" aria-labelledby="t-kontostand">
        {head}
        <div className="kpi">
          <span className="kpi-empty">{t('controlRoom.balance.empty')}</span>
          <span className="kpi-delta delta-flat">{t('controlRoom.balance.emptyHint')}</span>
        </div>
      </section>
    );
  }
  const previous = bank.previousDayMinor;
  const day = String(Math.max(0, run.day - 1));
  let delta: { className: string; text: string; Icon: typeof TrendingUp | null };
  if (previous === null) {
    delta = { className: 'delta-flat', text: t('controlRoom.balance.firstDay'), Icon: null };
  } else if (previous === bank.balanceMinor) {
    delta = {
      className: 'delta-flat',
      text: t('controlRoom.balance.unchanged', { day }),
      Icon: null,
    };
  } else if (previous <= 0) {
    delta = {
      className: 'delta-up',
      text: t('controlRoom.balance.fromZero', { day }),
      Icon: TrendingUp,
    };
  } else {
    // Tenths of a percent, rounded half away from zero, in whole numbers.
    const change = bank.balanceMinor - previous;
    const tenths = Math.round((Math.abs(change) * 1000) / previous) * Math.sign(change);
    const percent = new Intl.NumberFormat(language, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
      signDisplay: 'always',
    }).format(tenths / 10);
    delta = {
      className: change > 0 ? 'delta-up' : 'delta-down',
      text: t('controlRoom.balance.change', { percent, day }),
      Icon: change > 0 ? TrendingUp : TrendingDown,
    };
  }
  const Icon = delta.Icon;
  return (
    <section className="tile span-4" data-tile="kontostand" aria-labelledby="t-kontostand">
      {head}
      <div className="kpi">
        <span className="kpi-value">
          {wholeUnits(bank.balanceMinor, language)}
          <span className="kpi-unit">{bank.currency === 'EUR' ? '€' : bank.currency}</span>
        </span>
        <span className={`kpi-delta ${delta.className}`}>
          {Icon ? <Icon className="icon icon-sm" aria-hidden="true" /> : null}
          {delta.text}
        </span>
      </div>
      <span className="source-tag">{t('controlRoom.balance.source')}</span>
    </section>
  );
}

/**
 * Tile "Auftragsbestand" (Task_20, design "leitstand"): the pieces customers
 * asked for that are still open, with the open inquiries and order requests;
 * Task_26 adds the open offers, the orders not yet delivered and the turnover.
 */
function OrderBookTile({ run }: { run: Running }) {
  const { t, language } = useI18n();
  const book = run.orderBook;
  // Task_26: offers, orders and turnover of the same tile.
  const sales = run.salesBook;
  const head = (
    <div className="tile-head">
      <h2 className="tile-title" id="t-auftragsbestand">
        <ListChecks className="icon" aria-hidden="true" />
        {t('controlRoom.orderBook.title')}
      </h2>
    </div>
  );
  if (!book) {
    return (
      <section
        className="tile span-4 desk-tile"
        data-tile="auftragsbestand"
        aria-labelledby="t-auftragsbestand"
      >
        {head}
        <div className="kpi">
          <span className="kpi-empty">{t('controlRoom.orderBook.empty')}</span>
          <span className="kpi-delta delta-flat">{t('controlRoom.orderBook.emptyHint')}</span>
        </div>
      </section>
    );
  }
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  return (
    <section
      className="tile span-4 desk-tile"
      data-tile="auftragsbestand"
      aria-labelledby="t-auftragsbestand"
    >
      {head}
      <div className="kpi">
        <span className="kpi-value">
          {number.format(book.openPieces)}
          <span className="kpi-unit">{t('controlRoom.orderBook.unit')}</span>
        </span>
        <span className="kpi-delta delta-flat">{t('controlRoom.orderBook.open')}</span>
      </div>
      <dl className="mini-facts">
        <dt>{t('controlRoom.orderBook.inquiries')}</dt>
        <dd>{number.format(book.openInquiries)}</dd>
        <dt>{t('controlRoom.orderBook.orders')}</dt>
        <dd>{number.format(book.openOrders)}</dd>
        {sales ? (
          <>
            <dt>{t('controlRoom.orderBook.offers')}</dt>
            <dd>{number.format(sales.openOffers)}</dd>
            <dt>{t('controlRoom.orderBook.salesOrders')}</dt>
            <dd>{number.format(sales.openSalesOrders)}</dd>
            <dt>{t('controlRoom.orderBook.revenue')}</dt>
            <dd>{formatMinorUnits(sales.revenueMinor, sales.currency, language)}</dd>
          </>
        ) : null}
      </dl>
    </section>
  );
}

/**
 * Tile "Lager" (Task_19, design "leitstand"): every item with its stock and how
 * many days it lasts at its daily use; below the minimum the reach is a warning.
 * Only on wide screens (desk tile), like the design.
 */
function StockTile({ run }: { run: Running }) {
  const { t, language } = useI18n();
  const stock = run.stock;
  const head = (
    <div className="tile-head">
      <h2 className="tile-title" id="t-lager">
        <Package className="icon" aria-hidden="true" />
        {t('controlRoom.stock.title')}
      </h2>
    </div>
  );
  if (!stock) {
    return (
      <section className="tile span-4 desk-tile" data-tile="lager" aria-labelledby="t-lager">
        {head}
        <div className="kpi">
          <span className="kpi-empty">{t('controlRoom.stock.empty')}</span>
          <span className="kpi-delta delta-flat">{t('controlRoom.stock.emptyHint')}</span>
        </div>
      </section>
    );
  }
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  return (
    <section className="tile span-4 desk-tile" data-tile="lager" aria-labelledby="t-lager">
      {head}
      <div className="table-wrap">
        <table className="ds-table">
          <thead>
            <tr>
              <th>{t('controlRoom.stock.item')}</th>
              <th className="num">{t('controlRoom.stock.quantity')}</th>
              <th>{t('controlRoom.stock.reach')}</th>
            </tr>
          </thead>
          <tbody>
            {stock.items.map((item) => (
              <tr key={item.key} data-item={item.key}>
                <td>{item.name}</td>
                <td className="num">
                  {number.format(item.quantity)} {item.unit}
                </td>
                <td>
                  {item.reachDays === null && !item.belowMinimum ? (
                    <span className="muted">{t('controlRoom.stock.noUse')}</span>
                  ) : (
                    <span
                      className={`badge ${item.belowMinimum ? 'badge-warning' : 'badge-ok'}`}
                      title={item.belowMinimum ? t('controlRoom.stock.below') : undefined}
                    >
                      {item.belowMinimum ? (
                        <TriangleAlert className="icon" aria-hidden="true" />
                      ) : (
                        <CircleCheck className="icon" aria-hidden="true" />
                      )}
                      {item.reachDays === null
                        ? t('controlRoom.stock.below')
                        : item.reachDays === 1
                          ? t('controlRoom.stock.oneDay')
                          : t('controlRoom.stock.days', { days: String(item.reachDays) })}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const MACHINE_BADGES: Record<MachineState, string> = {
  running: 'badge-ok',
  // The design's "Aus": a neutral badge.
  idle: '',
  no_material: 'badge-warning',
  fault: 'badge-error',
  maintenance: 'badge-info',
};

function MachineStateBadge({ state }: { state: MachineState }) {
  const { t } = useI18n();
  const Icon =
    state === 'running'
      ? CircleCheck
      : state === 'fault'
        ? OctagonX
        : state === 'no_material'
          ? TriangleAlert
          : CircleMinus;
  return (
    <span className={`badge${MACHINE_BADGES[state] ? ` ${MACHINE_BADGES[state]}` : ''}`}>
      <Icon className="icon" aria-hidden="true" />
      <span>{t(`machines.state.${state}` as MessageKey)}</span>
    </span>
  );
}

/**
 * Tile "Maschinen" (Task_21, design "leitstand"): every machine the viewer may
 * read with its state and the pieces of the last hour; a fault names since when
 * and who has its task. Only shown with machines the viewer may read.
 */
function MachinesTile({ run }: { run: Running }) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const rows = run.machines!.machines;
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const time = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'de-DE', {
    timeZone: run.timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const faulted = rows.some((row) => row.state === 'fault');
  return (
    <section
      className={`tile span-4 desk-tile${faulted ? ' is-error' : ''}`}
      data-tile="maschinen"
      aria-labelledby="t-maschinen"
    >
      <div className="tile-head">
        <h2 className="tile-title" id="t-maschinen">
          <Factory className="icon" aria-hidden="true" />
          {t('controlRoom.machines.title')}
        </h2>
      </div>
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
            {rows.map((row) => (
              <tr key={row.id} data-machine={row.key}>
                <td>
                  <span className="stack" style={{ gap: 0 }}>
                    <span>{row.name}</span>
                    <span className="actor-role" style={{ fontSize: 12 }}>
                      {row.faultSince
                        ? [
                            t('controlRoom.machines.since', {
                              time: time.format(new Date(row.faultSince)),
                            }),
                            row.faultAssignee,
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : kindText(i18n, row.kind)}
                    </span>
                  </span>
                </td>
                <td>
                  <MachineStateBadge state={row.state} />
                </td>
                <td className="num">
                  {row.state === 'idle' || row.state === 'maintenance'
                    ? '–'
                    : t('controlRoom.machines.perHour', {
                        pieces: number.format(row.piecesPerHour),
                      })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * Tile "Gesamtanlageneffektivität" (Task_21, design "leitstand"): availability ×
 * performance × quality of the visible machines today (ISO 22400-2), against the
 * target of the scenario; the source line says the definition.
 */
function OeeTile({ run }: { run: Running }) {
  const { t, language } = useI18n();
  const oee = run.oee!;
  const percent = (value: number) =>
    new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
      value * 100,
    );
  const target = new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(
    oee.targetPermille / 10,
  );
  const below = oee.oee !== null && oee.oee * 1000 < oee.targetPermille;
  const factors =
    oee.oee === null
      ? ''
      : t('controlRoom.oee.factors', {
          availability: percent(oee.availability ?? 0),
          performance: percent(oee.performance ?? 0),
          quality: percent(oee.quality ?? 0),
        });
  return (
    <section
      className={`tile span-3 desk-tile${below ? ' is-warning' : ''}`}
      data-tile="oee"
      aria-labelledby="t-oee"
    >
      <div className="tile-head">
        <h2 className="tile-title" id="t-oee" title={t('controlRoom.oee.definition')}>
          <Gauge className="icon" aria-hidden="true" />
          {t('controlRoom.oee.title')}
        </h2>
      </div>
      {oee.oee === null ? (
        <div className="kpi">
          <span className="kpi-empty">{t('controlRoom.oee.empty')}</span>
          <span className="kpi-delta delta-flat">{t('controlRoom.oee.emptyHint')}</span>
        </div>
      ) : (
        <div className="kpi">
          <span className="kpi-value" title={factors}>
            {percent(oee.oee)}
            <span className="kpi-unit">%</span>
          </span>
          <span className="kpi-delta delta-flat">
            <Minus className="icon icon-sm" aria-hidden="true" />
            {t('controlRoom.oee.target', { target })}
          </span>
        </div>
      )}
      {oee.oee === null ? null : below ? (
        <span className="badge badge-warning">
          <TriangleAlert className="icon" aria-hidden="true" />
          {t('controlRoom.oee.below')}
        </span>
      ) : (
        <span className="badge badge-ok">
          <CircleCheck className="icon" aria-hidden="true" />
          {t('controlRoom.oee.reached')}
        </span>
      )}
      {oee.oee === null ? null : (
        <span className="source-tag" title={t('controlRoom.oee.definition')}>
          {t('controlRoom.oee.source')}
        </span>
      )}
    </section>
  );
}

/** Task_28: tile "Tätigkeit der Agenten" (agents of the company by status). */
function AgentsTile({ run }: { run: Running }) {
  const { t } = useI18n();
  const agents = run.agents;
  const rows = [
    {
      key: 'working',
      count: agents.working,
      dot: { className: 'dot-busy', label: t('controlRoom.agents.dotBusy') },
    },
    { key: 'waiting', count: agents.waitingApproval, dot: null },
    { key: 'resting', count: agents.resting, dot: null },
    {
      key: 'stopped',
      count: agents.stopped,
      dot: { className: 'dot-paused', label: t('controlRoom.agents.dotPaused') },
    },
  ] as const;
  return (
    <section className="tile span-3 desk-tile" data-tile="agenten" aria-labelledby="t-agenten">
      <div className="tile-head">
        <h2 className="tile-title" id="t-agenten">
          <Users className="icon" aria-hidden="true" />
          {t('controlRoom.agents.title')}
        </h2>
      </div>
      {agents.total === 0 ? (
        <div className="empty">
          <span className="empty-title">{t('controlRoom.agents.empty')}</span>
          <span style={{ fontSize: 14 }}>{t('controlRoom.agents.emptyHint')}</span>
        </div>
      ) : (
        <>
          <ul className="actor-counts" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {rows.map((row) => (
              <li className="actor-count" key={row.key}>
                <span className="actor">
                  <ActorAvatar kind="agent" name={null} dot={row.dot} />
                  <span>{t(`controlRoom.agents.${row.key}`)}</span>
                </span>
                <span className="num">{row.count}</span>
              </li>
            ))}
          </ul>
          <span className="source-tag">
            {t('controlRoom.agents.total', { count: agents.total })} ·{' '}
            <Link className="link" to="/organization">
              {t('controlRoom.agents.orgChart')}
            </Link>
          </span>
        </>
      )}
    </section>
  );
}

/** Whole units with the currency ("48.250 €" / "€48,250"). */
function wholeMoney(amountMinor: number, currency: string, language: string): string {
  const symbol = currency === 'EUR' ? '€' : currency;
  const units = wholeUnits(amountMinor, language);
  return language.startsWith('de') ? `${units} ${symbol}` : `${symbol}${units}`;
}

/**
 * Tile "Vergleichsfirma" (Task_28): this company, the rule firm and the firm
 * where nobody acts on the same day of the same world (same scenario, same
 * seed, separate companies). The rule firm has no model costs.
 */
function ComparisonTile({ run, comparison }: { run: Running; comparison: ComparisonView }) {
  const { t, language } = useI18n();
  const percent = (permille: number | null, digits: number) =>
    permille === null
      ? '–'
      : new Intl.NumberFormat(language, {
          style: 'percent',
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(permille / 1000);
  const firms = comparison.firms;
  const best = Math.max(...firms.map((firm) => firm.bankMinor));
  const leaders = firms.filter((firm) => firm.bankMinor === best);
  const leader =
    leaders.length === 1
      ? t(`controlRoom.comparison.leader.${leaders[0]!.kind}`)
      : t('controlRoom.comparison.leader.tie');
  const rows = [
    {
      key: 'bank',
      cell: (firm: ComparisonView['firms'][number]) =>
        wholeMoney(firm.bankMinor, comparison.currency, language),
    },
    {
      key: 'revenue',
      cell: (firm: ComparisonView['firms'][number]) =>
        wholeMoney(firm.revenueMinor, comparison.currency, language),
    },
    { key: 'oee', cell: (firm: ComparisonView['firms'][number]) => percent(firm.oeePermille, 1) },
    {
      key: 'onTime',
      cell: (firm: ComparisonView['firms'][number]) => percent(firm.onTimePermille, 0),
    },
  ] as const;
  return (
    <section className="tile span-6 desk-tile" data-tile="vergleich" aria-labelledby="t-vergleich">
      <div className="tile-head">
        <h2 className="tile-title" id="t-vergleich">
          <Scale className="icon" aria-hidden="true" />
          {t('controlRoom.comparison.title')}
        </h2>
      </div>
      {run.tick === 0 ? (
        <div className="kpi">
          <span className="kpi-empty">{t('controlRoom.comparison.empty')}</span>
          <span className="kpi-delta delta-flat">{t('controlRoom.comparison.emptyHint')}</span>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="ds-table">
              <thead>
                <tr>
                  <th>{t('controlRoom.comparison.figure', { day: String(comparison.day) })}</th>
                  {firms.map((firm) => (
                    <th className="num" key={firm.kind}>
                      {t(`controlRoom.comparison.firm.${firm.kind}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td>{t(`controlRoom.comparison.${row.key}`)}</td>
                    {firms.map((firm) => (
                      <td className="num" key={firm.kind}>
                        {row.cell(firm)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <span className="source-tag">
            {t('controlRoom.comparison.seed', { seed: comparison.seed })} {leader}
          </span>
        </>
      )}
    </section>
  );
}

/** Tile "Agentenkosten (echtes Geld)": real model costs of the run against the cap. */
function CostTile({ run }: { run: Running }) {
  const { t, language } = useI18n();
  const money = (micros: number) => formatMicros(micros, 'USD', language);
  const spent = run.costs.measuredMicros + run.costs.estimatedMicros;
  const limit = run.cap?.limitMicros ?? 0;
  const percent = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
  const label = t('controlRoom.costs.label');
  return (
    <section className="tile span-4" data-tile="agentenkosten" aria-labelledby="t-agentenkosten">
      <div className="tile-head">
        <h2 className="tile-title" id="t-agentenkosten">
          <Bot className="icon" aria-hidden="true" />
          {t('controlRoom.costs.title')}
        </h2>
      </div>
      <div
        className="meter"
        role="meter"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="meter-head">
          <span className="meter-label">{label}</span>
          <span className="meter-value">
            {run.cap
              ? t('costs.meter.value', { spent: money(spent), limit: money(limit) })
              : money(spent)}
          </span>
        </div>
        <div className="meter-track">
          <span className="meter-fill" style={{ width: `${percent}%` }} />
        </div>
        <span className="meter-foot">
          {run.costs.calls === 0
            ? t('controlRoom.costs.none')
            : run.cap
              ? t('controlRoom.costs.haltsAt', { limit: money(limit) })
              : t('controlRoom.costs.noCap')}
        </span>
      </div>
      {run.costs.calls > 0 ? (
        <>
          <dl className="mini-facts">
            <dt>{t('controlRoom.costs.measured')}</dt>
            <dd>{money(run.costs.measuredMicros)}</dd>
            <dt>
              {t('controlRoom.costs.estimated')}{' '}
              <span className="badge">
                <CircleMinus className="icon" aria-hidden="true" />
                {t('controlRoom.costs.estimateBadge')}
              </span>
            </dt>
            <dd>{money(run.costs.estimatedMicros)}</dd>
            <dt>{t('controlRoom.costs.today', { day: String(run.day) })}</dt>
            <dd>{money(run.costs.todayMicros)}</dd>
          </dl>
          <span className="source-tag">{t('controlRoom.costs.source')}</span>
        </>
      ) : null}
    </section>
  );
}

/**
 * Tile "Ereignisstrom": the newest events of the simulation with their time on
 * the company's clock; empty until the clock has run.
 */
function StreamTile({ run, events }: { run: Running; events: EventView[] }) {
  const { t, language } = useI18n();
  const shown = notStarted(run)
    ? []
    : events.filter((event) => event.simulatedAt !== null).slice(0, STREAM_LENGTH);
  return (
    <section
      className="tile span-6 rows-2"
      data-tile="ereignisstrom"
      aria-labelledby="t-ereignisstrom"
    >
      <div className="tile-head">
        <h2 className="tile-title" id="t-ereignisstrom">
          <History className="icon" aria-hidden="true" />
          {t('controlRoom.stream.title')}
        </h2>
      </div>
      <ol className="stream">
        {shown.length === 0 ? (
          <li className="empty">
            <span className="empty-title">{t('controlRoom.stream.empty.title')}</span>
            <span style={{ fontSize: 14 }}>{t('controlRoom.stream.empty.body')}</span>
          </li>
        ) : (
          shown.map((event) => {
            const label = eventLabelKey(event);
            return (
              <li className="event" key={event.id}>
                <time className="event-time" dateTime={event.simulatedAt!}>
                  {clockParts({ ...run, simTime: event.simulatedAt! }, language).time}
                </time>
                <ActorAvatar kind={event.actor.kind} name={event.actor.displayName} />
                <span className="event-main">
                  <span className="event-text">
                    <EventSentence event={event} />
                  </span>
                  {label ? (
                    <span className="event-meta">
                      <span>{t(label)}</span>
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })
        )}
      </ol>
    </section>
  );
}

function ResetTile({ run, onReset }: { run: Running; onReset: () => void }) {
  const { t } = useI18n();
  const { signedIn } = useSession();
  const [password, setPassword] = useState('');
  const [seed, setSeed] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await api.resetSimulation({
      password,
      ...(seed.trim() ? { seed: seed.trim() } : {}),
    });
    setBusy(false);
    if (result.ok) {
      signedIn(result.data);
      // The new run is shown at once, not only at the next poll.
      onReset();
      return;
    }
    setErrors(result.error.fields ?? { form: result.error.reason ?? 'forbidden' });
  }

  const fieldError = (field: string) => {
    const code = errors[field];
    if (!code) return undefined;
    if (field === 'seed') return t('controlRoom.reset.seedInvalid');
    if (field === 'password') return t('controlRoom.reset.passwordInvalid');
    return code;
  };

  return (
    <section className="tile span-4" data-tile="lauf" aria-labelledby="t-lauf">
      <div className="tile-head">
        <h2 className="tile-title" id="t-lauf">
          <RotateCcw className="icon" aria-hidden="true" />
          {t('controlRoom.reset.title', { run: run.runNumber })}
        </h2>
      </div>
      <span className="hint-line">
        <Info className="icon" aria-hidden="true" />
        <span>{t('controlRoom.reset.body')}</span>
      </span>
      <form className="form" onSubmit={(event) => void submit(event)} noValidate>
        <TextField
          id="reset-password"
          type="password"
          autoComplete="new-password"
          label={t('controlRoom.reset.password')}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fieldError('password')}
        />
        <TextField
          id="reset-seed"
          inputMode="numeric"
          label={t('controlRoom.reset.seed')}
          hint={t('controlRoom.reset.seedHint', { seed: run.seed })}
          value={seed}
          onChange={(event) => setSeed(event.target.value)}
          error={fieldError('seed')}
        />
        {errors.form ? (
          <span className="field-error" role="alert">
            <OctagonX className="icon icon-sm" aria-hidden="true" />
            {t('controlRoom.denied.forbidden')}
          </span>
        ) : null}
        <SubmitButton
          busy={busy}
          label={t('controlRoom.reset.submit')}
          busyLabel={t('controlRoom.reset.busy')}
        />
      </form>
      {run.previousTenantId ? (
        <span className="hint-line">
          <ArrowRight className="icon" aria-hidden="true" />
          <span>{t('controlRoom.reset.previous')}</span>
        </span>
      ) : null}
    </section>
  );
}

/**
 * Addition without its own design picture: a company that lives on real time
 * starts a scenario as a new company of its own, with the same person and
 * login name (the address is new).
 */
function NewScenarioCompany() {
  const i18n = useI18n();
  const { t } = i18n;
  const { state, signedIn } = useSession();
  const [form, setForm] = useState({ tenantName: '', mailDomainLabel: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (state.status !== 'authenticated') return null;
  const actor = state.session.actor;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await api.createTenant({
      ...form,
      operatingMode: 'simulation',
      displayName: actor.displayName,
      loginName: actor.email.split('@')[0] ?? '',
      scenario: 'schraubenhersteller',
      // Task_28: the rule firm and the firm where nobody acts start with it.
      comparison: true,
    } as Parameters<typeof api.createTenant>[0]);
    setBusy(false);
    if (result.ok) {
      signedIn(result.data);
      return;
    }
    setErrors(result.error.fields ?? { form: 'unexpected' });
  }

  const bind = (field: keyof typeof form) => ({
    value: form[field],
    disabled: busy,
    error: fieldErrorText(i18n, 'signup', field, errors[field] as never),
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [field]: event.target.value })),
  });

  return (
    <form className="form" onSubmit={(event) => void submit(event)} noValidate>
      <h2 className="section-title">{t('controlRoom.new.title')}</h2>
      <TextField id="sc-name" type="text" label={t('signup.tenantName')} {...bind('tenantName')} />
      <TextField
        id="sc-domain"
        type="text"
        label={t('signup.mailDomain')}
        hint={t('signup.mailDomain.hint')}
        suffix={SIMULATION_MAIL_SUFFIX}
        autoCapitalize="none"
        spellCheck={false}
        {...bind('mailDomainLabel')}
      />
      <TextField
        id="sc-pw"
        type="password"
        autoComplete="new-password"
        label={t('signup.password')}
        {...bind('password')}
      />
      {errors.form ? (
        <span className="field-error" role="alert">
          <OctagonX className="icon icon-sm" aria-hidden="true" />
          {t('error.unexpected.title')}
        </span>
      ) : null}
      <SubmitButton
        busy={busy}
        label={t('controlRoom.new.submit')}
        busyLabel={t('controlRoom.reset.busy')}
      />
    </form>
  );
}
