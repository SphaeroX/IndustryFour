import { ArrowLeft, ChevronDown, CircleMinus, History, Info, Lock, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import type { ActorView, EventDetailView, EventView, JsonValue } from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { ActorAvatar } from '../components/avatar.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { format } from '../i18n/translate.ts';
import {
  EVENT_NAMES,
  eventLabelKey,
  eventSentence,
  queryOfFilters,
  segmentsOf,
  SUBJECT_TYPES,
  type EventFilters,
} from '../lib/event-text.ts';

/**
 * Audit trail (design "pruefpfad"): filters, the events of the company by day,
 * details of one event with cause, payload and hash chain. Filters live in the
 * address bar, the chosen event in the path (/audit-trail/:eventId).
 */

const FILTER_KEYS = ['from', 'to', 'actor', 'subjectType', 'subjectId', 'name'] as const;

type ListState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'forbidden' }
  | { status: 'ready'; items: EventView[]; nextCursor: string | null; loadingMore: boolean };

type DetailState =
  | { status: 'loading'; id: string }
  | { status: 'ready'; event: EventDetailView }
  | { status: 'missing'; id: string };

function filtersOf(params: URLSearchParams): EventFilters {
  const filters: EventFilters = {};
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }
  return filters;
}

/** JSON with sorted keys, so the same content always reads the same. */
function sortedJson(value: JsonValue): string {
  const sort = (item: JsonValue): JsonValue => {
    if (Array.isArray(item)) return item.map(sort);
    if (item !== null && typeof item === 'object') {
      return Object.fromEntries(
        Object.keys(item)
          .sort()
          .map((key) => [key, sort(item[key]!)]),
      );
    }
    return item;
  };
  return JSON.stringify(sort(value), null, 2);
}

function useDates() {
  const { language } = useI18n();
  return useMemo(() => {
    const day = new Intl.DateTimeFormat(language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' });
    const seconds = new Intl.DateTimeFormat(language, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return {
      day: (iso: string) => day.format(new Date(iso)),
      time: (iso: string) => time.format(new Date(iso)),
      full: (iso: string) => `${day.format(new Date(iso))}, ${seconds.format(new Date(iso))}`,
      /** Local calendar day, for grouping. */
      key: (iso: string) => new Date(iso).toDateString(),
    };
  }, [language]);
}

/** The sentence of an event with the names in bold ("Petra Lang hat die Firma angelegt"). */
function EventSentence({ event }: { event: EventView }) {
  const { t, template } = useI18n();
  const { key, names } = eventSentence(event);
  return (
    <>
      {segmentsOf(template(key), names).map((segment, index) => {
        if (segment.placeholder === 'actor' && event.actor.kind === 'system') {
          return (
            <span className="nowrap" key={index}>
              <strong>{t('actor.system')}</strong>{' '}
              <span className="actor-tag actor-tag-system">{t('actor.systemTag')}</span>
            </span>
          );
        }
        if (segment.placeholder === 'actor' || segment.placeholder === 'subject') {
          return <strong key={index}>{segment.text}</strong>;
        }
        return <span key={index}>{segment.text}</span>;
      })}
    </>
  );
}

/** The sentence as plain text (headings, links). */
function useSentenceText(): (event: EventView) => string {
  const { t, template } = useI18n();
  return (event) => {
    const { key, names } = eventSentence(event);
    const actor = event.actor.kind === 'system' ? t('actor.system') : names.actor!;
    return format(template(key), { ...names, actor });
  };
}

function EventEntry({
  event,
  selected,
  onOpen,
}: {
  event: EventView;
  selected: boolean;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const dates = useDates();
  const label = eventLabelKey(event);
  const onKeyDown = (keyEvent: KeyboardEvent) => {
    if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
      keyEvent.preventDefault();
      onOpen();
    }
  };
  return (
    <li
      className="event"
      aria-current={selected ? 'true' : undefined}
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={onKeyDown}
    >
      <time className="event-time" dateTime={event.occurredAt}>
        {dates.time(event.occurredAt)}
      </time>
      <ActorAvatar kind={event.actor.kind} name={event.actor.displayName} />
      <span className="event-main">
        <span className="event-text">
          <EventSentence event={event} />
        </span>
        <span className="event-meta">
          {label ? <span>{t(label)}</span> : null}
          <span>{t('auditTrail.number', { seq: event.seq })}</span>
        </span>
      </span>
    </li>
  );
}

function SelectBox({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <span className="control control-select">
        <select id={id} value={value} onChange={(change) => onChange(change.target.value)}>
          {children}
        </select>
        <ChevronDown className="icon icon-sm" aria-hidden="true" />
      </span>
    </div>
  );
}

function DateBox({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <span className="control">
        <input
          id={id}
          type="date"
          value={value}
          onChange={(change) => onChange(change.target.value)}
        />
      </span>
    </div>
  );
}

interface FilterBarProps {
  filters: EventFilters;
  actors: ActorView[];
  /** Name of the object of a "only this object" filter, if known. */
  objectLabel: string | null;
  onChange: (changes: Partial<Record<(typeof FILTER_KEYS)[number], string>>) => void;
  onReset: () => void;
}

function FilterBar({ filters, actors, objectLabel, onChange, onReset }: FilterBarProps) {
  const { t } = useI18n();
  const active = FILTER_KEYS.some((key) => filters[key]);
  const objectValue = filters.subjectId
    ? `only:${filters.subjectType ?? ''}:${filters.subjectId}`
    : (filters.subjectType ?? '');
  const onObject = (value: string) => {
    if (value.startsWith('only:')) return;
    onChange({ subjectType: value, subjectId: '' });
  };
  return (
    <section className="card filter-bar" aria-label={t('auditTrail.filters')}>
      <DateBox
        id="audit-from"
        label={t('auditTrail.filter.from')}
        value={filters.from ?? ''}
        onChange={(from) => onChange({ from })}
      />
      <DateBox
        id="audit-to"
        label={t('auditTrail.filter.to')}
        value={filters.to ?? ''}
        onChange={(to) => onChange({ to })}
      />
      <SelectBox
        id="audit-actor"
        label={t('auditTrail.filter.actor')}
        value={filters.actor ?? ''}
        onChange={(actor) => onChange({ actor })}
      >
        <option value="">{t('auditTrail.filter.actor.all')}</option>
        {actors.map((actor) => (
          <option key={actor.id} value={actor.id}>
            {actor.displayName}
          </option>
        ))}
        <option value="system">{t('actor.system')}</option>
      </SelectBox>
      <SelectBox
        id="audit-object"
        label={t('auditTrail.filter.object')}
        value={objectValue}
        onChange={onObject}
      >
        <option value="">{t('auditTrail.filter.object.all')}</option>
        {SUBJECT_TYPES.map((type) => (
          <option key={type} value={type}>
            {t(`auditTrail.filter.object.${type}`)}
          </option>
        ))}
        {filters.subjectId ? (
          <option value={objectValue}>
            {t('auditTrail.filter.object.only', { label: objectLabel ?? filters.subjectId })}
          </option>
        ) : null}
      </SelectBox>
      <SelectBox
        id="audit-name"
        label={t('auditTrail.filter.name')}
        value={filters.name ?? ''}
        onChange={(name) => onChange({ name })}
      >
        <option value="">{t('auditTrail.filter.name.all')}</option>
        {EVENT_NAMES.map((name) => (
          <option key={name} value={name}>
            {t(`event.kind.${name}`)}
          </option>
        ))}
      </SelectBox>
      <div className="filter-actions">
        <button
          type="button"
          className="btn btn-ghost"
          aria-label={t('auditTrail.filter.resetLabel')}
          disabled={!active}
          onClick={onReset}
        >
          <X className="icon" aria-hidden="true" />
          {t('auditTrail.filter.reset')}
        </button>
      </div>
    </section>
  );
}

interface EventListProps {
  items: EventView[];
  selectedId: string | undefined;
  nextCursor: string | null;
  loadingMore: boolean;
  onOpen: (id: string) => void;
  onMore: () => void;
}

function EventList({ items, selectedId, nextCursor, loadingMore, onOpen, onMore }: EventListProps) {
  const { t } = useI18n();
  const dates = useDates();
  const days: { key: string; first: string; events: EventView[] }[] = [];
  for (const event of items) {
    const key = dates.key(event.occurredAt);
    const last = days.at(-1);
    if (last && last.key === key) last.events.push(event);
    else days.push({ key, first: event.occurredAt, events: [event] });
  }
  return (
    <section className="stack audit-list" aria-label={t('auditTrail.events')}>
      {days.map((day) => (
        <DayGroup key={day.key} title={dates.day(day.first)} iso={day.first}>
          {day.events.map((event) => (
            <EventEntry
              key={event.id}
              event={event}
              selected={event.id === selectedId}
              onOpen={() => onOpen(event.id)}
            />
          ))}
        </DayGroup>
      ))}
      {nextCursor ? (
        <button
          type="button"
          className="btn btn-secondary audit-more"
          aria-busy={loadingMore || undefined}
          disabled={loadingMore}
          onClick={onMore}
        >
          {t('auditTrail.more')}
        </button>
      ) : items.at(-1)?.seq === 1 ? (
        <p className="hint-line">
          <History className="icon" aria-hidden="true" />
          {t('auditTrail.start')}
        </p>
      ) : null}
    </section>
  );
}

function DayGroup({ title, iso, children }: { title: string; iso: string; children: ReactNode }) {
  return (
    <>
      <h2 className="list-group-title">
        <time dateTime={iso.slice(0, 10)}>{title}</time>
      </h2>
      <ol className="stream">{children}</ol>
    </>
  );
}

interface DetailProps {
  event: EventDetailView;
  search: string;
  onBack: () => void;
  onOnlyObject: () => void;
}

function EventDetail({ event, search, onBack, onOnlyObject }: DetailProps) {
  const { t } = useI18n();
  const dates = useDates();
  const sentence = useSentenceText();
  const label = eventLabelKey(event);
  const actorText =
    event.actor.kind === 'system'
      ? t('actor.system')
      : `${event.actor.displayName ?? event.actor.id ?? ''} · ${t(event.actor.kind === 'agent' ? 'actor.agent' : 'actor.human')}`;
  const subjectTypeKey = `subject.${event.subject.type}`;
  const subjectType = (SUBJECT_TYPES as readonly string[]).includes(event.subject.type)
    ? t(subjectTypeKey as MessageKey)
    : event.subject.type;
  const none = t('auditTrail.detail.none');
  const hasDetails = Object.keys(event.details).length > 0;
  return (
    <section className="card detail audit-detail" aria-labelledby="audit-detail-title">
      <button type="button" className="btn btn-ghost btn-sm phone-only audit-back" onClick={onBack}>
        <ArrowLeft className="icon" aria-hidden="true" />
        {t('auditTrail.detail.back')}
      </button>
      <div className="detail-head">
        <ActorAvatar kind={event.actor.kind} name={event.actor.displayName} size="md" />
        <div className="stack audit-detail-title">
          <h2 className="section-title" id="audit-detail-title">
            {sentence(event)}
          </h2>
          <span className="card-meta">
            <time dateTime={event.occurredAt}>{dates.full(event.occurredAt)}</time>
          </span>
        </div>
      </div>
      <dl className="facts">
        <dt>{t('auditTrail.detail.event')}</dt>
        <dd>
          <span className="mono">{event.name}</span>
        </dd>
        <dt>{t('auditTrail.detail.actor')}</dt>
        <dd>{actorText}</dd>
        <dt>{t('auditTrail.detail.object')}</dt>
        <dd>
          {subjectType} · {event.subject.label ?? event.subject.id}
          <br />
          <button
            type="button"
            className="btn btn-ghost btn-sm audit-object"
            onClick={onOnlyObject}
          >
            {t('auditTrail.detail.onlyObject')}
          </button>
        </dd>
        <dt>{t('auditTrail.detail.cause')}</dt>
        <dd>
          {event.cause ? (
            <Link className="link" to={`/audit-trail/${event.cause.id}${search}`}>
              {t('auditTrail.number', { seq: event.cause.seq })} · {sentence(event.cause)}
            </Link>
          ) : (
            none
          )}
        </dd>
        <dt>{t('auditTrail.detail.action')}</dt>
        <dd>{event.action && label ? t(label) : (event.action ?? none)}</dd>
        <dt>{t('auditTrail.detail.dataClass')}</dt>
        <dd>{t(`dataClass.${event.dataClass}`)}</dd>
        <dt>{t('auditTrail.detail.seq')}</dt>
        <dd className="num">{event.seq}</dd>
        {event.simulatedAt ? (
          <>
            <dt>{t('auditTrail.detail.simulatedAt')}</dt>
            <dd>
              <time dateTime={event.simulatedAt}>{dates.full(event.simulatedAt)}</time>
            </dd>
          </>
        ) : null}
      </dl>
      <div className="stack">
        <h3 className="list-group-title">{t('auditTrail.detail.payload')}</h3>
        <pre className="quote mono payload">{sortedJson(event.payload)}</pre>
      </div>
      {hasDetails ? (
        <div className="stack">
          <h3 className="list-group-title">{t('auditTrail.detail.details')}</h3>
          <pre className="quote mono payload">{sortedJson(event.details)}</pre>
        </div>
      ) : null}
      <div className="stack">
        <h3 className="list-group-title">{t('auditTrail.detail.chain')}</h3>
        <dl className="facts">
          <dt>{t('auditTrail.detail.prevHash')}</dt>
          <dd className="mono hash">{event.prevHash}</dd>
          <dt>{t('auditTrail.detail.hash')}</dt>
          <dd className="mono hash">{event.hash}</dd>
        </dl>
        <p className="hint-line">
          <Info className="icon" aria-hidden="true" />
          {t('auditTrail.detail.chainHint')}
        </p>
      </div>
    </section>
  );
}

function ListSkeleton() {
  const { t } = useI18n();
  return (
    <section className="stack audit-list" aria-busy="true" aria-label={t('auditTrail.loading')}>
      <span className="skeleton" style={{ width: 220, height: 13 }} />
      <ol className="stream">
        {[80, 65, 50, 72].map((width) => (
          <li className="event" key={width}>
            <span className="event-time">
              <span className="skeleton" style={{ width: 36, height: 12 }} />
            </span>
            <span
              className="avatar avatar-sm is-loading"
              style={{ borderRadius: 'var(--radius-full)' }}
            />
            <span className="event-main" style={{ gap: 6 }}>
              <span className="skeleton" style={{ width: `${width}%`, height: 12 }} />
              <span className="skeleton" style={{ width: '30%', height: 10 }} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function AuditTrailPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const { eventId } = useParams();
  const [searchParams] = useSearchParams();
  const search = location.search;
  const filters = useMemo(() => filtersOf(searchParams), [searchParams]);
  const query = queryOfFilters(filters);

  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [actors, setActors] = useState<ActorView[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setList({ status: 'loading' });
    void api.listEvents(query).then((result) => {
      if (!current) return;
      if (result.ok) {
        setList({ status: 'ready', ...result.data, loadingMore: false });
      } else {
        setList({ status: result.status === 403 ? 'forbidden' : 'error' });
      }
    });
    return () => {
      current = false;
    };
  }, [query, attempt]);

  useEffect(() => {
    void api.listActors().then((result) => {
      if (result.ok) setActors(result.data);
    });
  }, []);

  useEffect(() => {
    if (!eventId) {
      setDetail(null);
      return;
    }
    let current = true;
    setDetail({ status: 'loading', id: eventId });
    void api.getEvent(eventId).then((result) => {
      if (!current) return;
      setDetail(
        result.ok ? { status: 'ready', event: result.data } : { status: 'missing', id: eventId },
      );
    });
    return () => {
      current = false;
    };
  }, [eventId]);

  const setFilters = useCallback(
    (changes: Partial<Record<(typeof FILTER_KEYS)[number], string>>) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      const nextSearch = next.toString();
      navigate(`${location.pathname}${nextSearch ? `?${nextSearch}` : ''}`);
    },
    [searchParams, navigate, location.pathname],
  );

  const loadMore = () => {
    if (list.status !== 'ready' || !list.nextCursor) return;
    setList({ ...list, loadingMore: true });
    void api.listEvents(queryOfFilters({ ...filters, cursor: list.nextCursor })).then((result) => {
      setList((state) => {
        if (state.status !== 'ready') return state;
        if (!result.ok) return { ...state, loadingMore: false };
        const known = new Set(state.items.map((item) => item.id));
        return {
          status: 'ready',
          items: [...state.items, ...result.data.items.filter((item) => !known.has(item.id))],
          nextCursor: result.data.nextCursor,
          loadingMore: false,
        };
      });
    });
  };

  const open = (id: string) => navigate(`/audit-trail/${id}${search}`);
  const reset = () => navigate(eventId ? `/audit-trail/${eventId}` : '/audit-trail');

  const head = (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('auditTrail.title')}</h1>
        <p className="page-sub">{t('auditTrail.subtitle')}</p>
      </div>
    </div>
  );

  if (list.status === 'forbidden') {
    return (
      <>
        {head}
        <div className="alert" role="status">
          <Lock className="icon" aria-hidden="true" />
          <span className="alert-title">{t('auditTrail.forbidden.title')}</span>
          <span className="alert-body">{t('auditTrail.forbidden.body')}</span>
        </div>
      </>
    );
  }

  const items = list.status === 'ready' ? list.items : [];
  const objectLabel =
    items.find((item) => item.subject.id === filters.subjectId)?.subject.label ??
    (detail?.status === 'ready' && detail.event.subject.id === filters.subjectId
      ? detail.event.subject.label
      : null);
  const filterBar = (
    <FilterBar
      filters={filters}
      actors={actors}
      objectLabel={objectLabel}
      onChange={setFilters}
      onReset={reset}
    />
  );

  let detailPane: ReactNode;
  if (!detail) {
    detailPane = (
      <section className="card audit-detail audit-detail-empty">
        <p className="hint-line">
          <Info className="icon" aria-hidden="true" />
          {t('auditTrail.noSelection')}
        </p>
      </section>
    );
  } else if (detail.status === 'loading') {
    detailPane = (
      <section className="card detail audit-detail" aria-busy="true">
        <span className="skeleton" style={{ width: '70%', height: 16 }} />
        <span className="skeleton" style={{ width: '40%', height: 12 }} />
      </section>
    );
  } else if (detail.status === 'missing') {
    detailPane = (
      <section className="card detail audit-detail">
        <button
          type="button"
          className="btn btn-ghost btn-sm phone-only audit-back"
          onClick={() => navigate(`/audit-trail${search}`)}
        >
          <ArrowLeft className="icon" aria-hidden="true" />
          {t('auditTrail.detail.back')}
        </button>
        <p className="hint-line">
          <Info className="icon" aria-hidden="true" />
          {t('auditTrail.detail.notFound')}
        </p>
      </section>
    );
  } else {
    const event = detail.event;
    detailPane = (
      <EventDetail
        event={event}
        search={search}
        onBack={() => navigate(`/audit-trail${search}`)}
        onOnlyObject={() =>
          navigate(
            `/audit-trail?${new URLSearchParams({
              subjectType: event.subject.type,
              subjectId: event.subject.id,
            }).toString()}`,
          )
        }
      />
    );
  }

  let body: ReactNode;
  if (list.status === 'error') {
    body = (
      <Alert
        kind="error"
        title={t('auditTrail.error.title')}
        body={t('auditTrail.error.body')}
        action={{ label: t('auditTrail.retry'), onClick: () => setAttempt((n) => n + 1) }}
      />
    );
  } else if (list.status === 'ready' && list.items.length === 0) {
    body = (
      <div className="alert" role="status">
        <CircleMinus className="icon" aria-hidden="true" />
        <span className="alert-title">{t('auditTrail.empty.title')}</span>
        <span className="alert-body">{t('auditTrail.empty.body')}</span>
        <span className="alert-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={reset}>
            <X className="icon" aria-hidden="true" />
            {t('auditTrail.filter.resetLabel')}
          </button>
        </span>
      </div>
    );
  } else {
    body = (
      <div className={eventId ? 'audit-layout is-detail-open' : 'audit-layout'}>
        {list.status === 'loading' ? (
          <ListSkeleton />
        ) : (
          <EventList
            items={list.items}
            selectedId={eventId}
            nextCursor={list.nextCursor}
            loadingMore={list.loadingMore}
            onOpen={open}
            onMore={loadMore}
          />
        )}
        {list.status === 'loading' ? null : detailPane}
      </div>
    );
  }

  return (
    <>
      {head}
      {filterBar}
      {body}
    </>
  );
}
