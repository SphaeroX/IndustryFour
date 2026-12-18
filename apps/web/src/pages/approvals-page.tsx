import {
  ArrowLeft,
  Check,
  CircleDot,
  FileCheck,
  Inbox,
  Lock,
  Pencil,
  Repeat,
  ScrollText,
  Send,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  formatMinorUnits,
  parseMoneyInput,
  type ActorRefView,
  type ApprovalDetailView,
  type ApprovalHistoryEntryView,
  type ApprovalListItemView,
  type ApprovalListView,
  type ApprovalState,
} from '@industryfour/core';
import { api, type ApprovalDecision } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { ActorAvatar } from '../components/avatar.tsx';
import { TextAreaField, TextField, useFirstErrorFocus } from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import {
  approvalFacts,
  approvalTitle,
  approvalWhy,
  revisableFields,
  type FactsI18n,
} from '../lib/approval-facts.ts';
import { announceApprovalsChanged } from '../lib/task-count.ts';
import { fieldErrorText } from './field-errors.ts';
import { OfferCard } from './offer-card.tsx';
import { ActorName, useDates, useSave } from './tasks-page.tsx';

/** Task_25: actions about an offer; the card shows its terms beside the facts. */
const OFFER_ACTIONS = new Set(['offer.send', 'offer.discount']);

/**
 * Approvals of the inbox (design "eingang", states normal, liste, ohne-recht,
 * leer, laedt, fehler; Task_08). Requests I decide first, then my own. The
 * decision card shows exactly the frozen values; the three outcomes run as
 * actions on the server with the check value of what was shown.
 */

/** The translator for the pure helpers of lib/approval-facts.ts (keys checked at run time). */
function factsI18n(i18n: ReturnType<typeof useI18n>): FactsI18n {
  return {
    t: (key, params) => (i18n.has(key) ? i18n.t(key, params) : key),
    has: i18n.has,
    language: i18n.language,
  };
}

type ListState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; list: ApprovalListView };
type DetailState =
  { status: 'loading' } | { status: 'missing' } | { status: 'ready'; approval: ApprovalDetailView };

const BADGE: Record<ApprovalState, string> = {
  pending: 'badge badge-warning',
  revision_requested: 'badge badge-info',
  approved: 'badge badge-ok',
  rejected: 'badge',
};

function StateBadge({ state, children }: { state: ApprovalState; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <span className={BADGE[state]}>
      <CircleDot className="icon icon-sm" aria-hidden="true" />
      {children ?? t(`approvals.state.${state}`)}
    </span>
  );
}

function ApprovalItem({
  approval,
  toDecide,
  selected,
  onOpen,
}: {
  approval: ApprovalListItemView;
  toDecide: boolean;
  selected: boolean;
  onOpen: () => void;
}) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const dates = useDates();
  const who = toDecide ? approval.requester : approval.decider;
  const parts = [
    toDecide
      ? approval.requesterCreator
        ? t('approvals.meta.helper', {
            name: who.displayName,
            creator: approval.requesterCreator.displayName,
          })
        : who.displayName
      : t('approvals.meta.decider', { name: who.displayName }),
    approval.amount
      ? formatMinorUnits(approval.amount.amountMinor, approval.amount.currency, language)
      : null,
    dates.moment(approval.updatedAt),
  ].filter(Boolean);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen();
    }
  };
  return (
    <li
      className="list-item"
      tabIndex={0}
      aria-current={selected ? 'true' : undefined}
      onClick={onOpen}
      onKeyDown={onKeyDown}
    >
      <ActorAvatar kind={who.kind} name={who.displayName} />
      <span className="list-main">
        <span className="list-title">
          {approvalTitle({ ...approval, names: {} }, factsI18n(i18n))}
        </span>
        <span className="list-meta">{parts.join(' · ')}</span>
      </span>
      <StateBadge state={approval.state} />
    </li>
  );
}

function EmptyItem() {
  const { t } = useI18n();
  return (
    <li className="empty">
      <Inbox className="icon icon-lg" aria-hidden="true" />
      <span className="empty-title">{t('approvals.empty.title')}</span>
      <span style={{ fontSize: 14 }}>{t('approvals.empty.body')}</span>
    </li>
  );
}

function ApprovalGroup({
  id,
  title,
  items,
  toDecide,
  selectedId,
  onOpen,
}: {
  id: string;
  title: string;
  items: ApprovalListItemView[];
  toDecide: boolean;
  selectedId: string | undefined;
  onOpen: (id: string) => void;
}) {
  const open = items.filter((item) => item.state === 'pending').length;
  return (
    <section aria-labelledby={id}>
      <h2 className="list-group-title" id={id}>
        <span>{title}</span>
        {/* To decide: the open ones in the accent colour; my own: all of them. */}
        <span className={toDecide && open > 0 ? 'count' : 'count count-neutral'}>
          {toDecide ? open : items.length}
        </span>
      </h2>
      <ul className="list">
        {items.length === 0 ? <EmptyItem /> : null}
        {items.map((item) => (
          <ApprovalItem
            key={item.id}
            approval={item}
            toDecide={toDecide}
            selected={item.id === selectedId}
            onOpen={() => onOpen(item.id)}
          />
        ))}
      </ul>
    </section>
  );
}

function HistoryEntry({ entry }: { entry: ApprovalHistoryEntryView }) {
  const { t, template, has } = useI18n();
  const dates = useDates();
  const actor: ActorRefView | null =
    entry.actor.kind === 'system' || !entry.actor.id
      ? null
      : {
          id: entry.actor.id,
          kind: entry.actor.kind,
          displayName: entry.actor.displayName ?? entry.actor.id,
        };
  const key = `approvals.history.${entry.name}`;
  const parts = (has(key) ? template(key) : entry.name).split(/(\{actor\}|\{decider\})/);
  const kind = `event.kind.${entry.name}`;
  return (
    <li className="event" tabIndex={0}>
      <time className="event-time" dateTime={entry.occurredAt}>
        {dates.time(entry.occurredAt)}
      </time>
      <ActorAvatar kind={entry.actor.kind} name={entry.actor.displayName} />
      <span className="event-main">
        <span className="event-text">
          {parts.map((part, index) =>
            part === '{actor}' ? (
              <ActorName key={index} actor={actor} />
            ) : part === '{decider}' ? (
              <ActorName key={index} actor={entry.decider} />
            ) : (
              <span key={index}>{part}</span>
            ),
          )}
        </span>
        <span className="event-meta">
          {has(kind) ? <span>{t(kind)}</span> : null}
          {entry.reason ? <span>„{entry.reason}“</span> : null}
        </span>
      </span>
    </li>
  );
}

function RevisionForm({
  approval,
  onDone,
}: {
  approval: ApprovalDetailView;
  onDone: (approval: ApprovalDetailView) => void;
}) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const { busy, errors, failure, run } = useSave();
  const formRef = useFirstErrorFocus(errors);
  const fields = revisableFields(approval.input);
  const [form, setForm] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields.map(([key, value]) => [
        key,
        key === 'amountMinor' && typeof value === 'number'
          ? formatMinorUnits(value, String(approval.input.currency), language)
              .replace(/\s?€|€/, '')
              .trim()
          : String(value),
      ]),
    ),
  );
  const [amountError, setAmountError] = useState(false);
  // Secrets are stored only sealed: the requester gives them again.
  const [secrets, setSecrets] = useState<Record<string, string>>({});

  async function submit() {
    const input: Record<string, unknown> = { ...approval.input, ...form, ...secrets };
    if ('amountMinor' in form) {
      const cents = parseMoneyInput(form.amountMinor ?? '');
      setAmountError(cents === null);
      if (cents === null) return;
      input.amountMinor = cents;
    }
    const data = await run(() => api.resubmitApproval(approval.id, input));
    if (data) onDone(data.approval);
  }

  return (
    <form
      ref={formRef}
      className="stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Alert
        kind="info"
        title={t('approvals.revision.title')}
        body={t('approvals.revision.body')}
      />
      {fields.map(([key]) => (
        <TextField
          key={key}
          id={`approval-edit-${key}`}
          label={factsI18n(i18n).t(`approvals.field.${key}`)}
          value={form[key] ?? ''}
          disabled={busy}
          error={
            key === 'amountMinor' && amountError
              ? t('approvals.amount.invalid')
              : fieldErrorText(i18n, 'approvals.edit', key, errors[key])
          }
          onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
        />
      ))}
      {approval.secretFields.map((key) => (
        <TextField
          key={key}
          id={`approval-edit-${key}`}
          type="password"
          autoComplete="new-password"
          label={factsI18n(i18n).t(`approvals.field.${key}`)}
          hint={t('approvals.revision.secret')}
          value={secrets[key] ?? ''}
          disabled={busy}
          error={fieldErrorText(i18n, 'approvals.edit', key, errors[key])}
          onChange={(event) => setSecrets((current) => ({ ...current, [key]: event.target.value }))}
        />
      ))}
      {failure ? (
        <Alert
          kind="error"
          title={t('approvals.error.title')}
          body={t(`approvals.error.${failure}`)}
        />
      ) : null}
      <div className="decision-actions">
        <button type="submit" className="btn" aria-busy={busy || undefined}>
          <Send className="icon" aria-hidden="true" />
          {t('approvals.resubmit')}
        </button>
      </div>
    </form>
  );
}

/** Design "eingang#normal": the decision card of one request. */
function ApprovalDetail({
  approval,
  viewerId,
  onChanged,
}: {
  approval: ApprovalDetailView;
  viewerId: string;
  onChanged: (approval: ApprovalDetailView) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const dates = useDates();
  const { busy, errors, failure, run } = useSave();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const facts = approvalFacts(approval, factsI18n(i18n));
  const mine = approval.requester.id === viewerId;

  async function decide(step: ApprovalDecision) {
    const needsReason = step !== 'approve';
    setMissing(needsReason && reason.trim() === '');
    if (needsReason && reason.trim() === '') return;
    const data = await run(() =>
      api.decideApproval(approval.id, step, {
        checksum: approval.checksum,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      }),
    );
    if (data) onChanged(data);
  }

  const stale = errors.checksum === 'stale';
  const head =
    approval.state === 'pending' && approval.actions.decide
      ? t('approvals.badge.waitingForYou', { when: dates.moment(approval.updatedAt) })
      : undefined;

  return (
    <article className="card decision" aria-labelledby="approvals-h-detail">
      <div className="decision-head">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <StateBadge state={approval.state}>{head}</StateBadge>
          <span className="mono muted">{approval.id.slice(0, 8)}</span>
        </div>
        <h2 className="decision-title" id="approvals-h-detail">
          {approvalTitle(approval, factsI18n(i18n))}
        </h2>
        <div className="decision-meta">
          <span className="actor">
            <ActorAvatar kind={approval.requester.kind} name={approval.requester.displayName} />
            <span>
              {t('approvals.requestedBy')} <ActorName actor={approval.requester} />
              {approval.requesterCreator ? (
                <>
                  {' '}
                  {t('approvals.helperOf')} <ActorName actor={approval.requesterCreator} />
                </>
              ) : null}
            </span>
          </span>
          {approval.deadline ? (
            <span>{t('approvals.deadline', { when: dates.moment(approval.deadline) })}</span>
          ) : null}
        </div>
      </div>
      <div className="frozen">
        <span className="frozen-title">
          <Lock className="icon icon-sm" aria-hidden="true" />
          {t('approvals.frozen')}
        </span>
        <dl className="facts">
          {facts.map((fact) => (
            <FactRow key={fact.label} label={fact.label} value={fact.value} num={fact.num} />
          ))}
        </dl>
      </div>
      {/* Task_25: what the decision approves, the current terms of the offer. */}
      {OFFER_ACTIONS.has(approval.actionName) && typeof approval.input.taskId === 'string' ? (
        <OfferCard taskId={approval.input.taskId} readOnly />
      ) : null}
      <Alert
        kind="info"
        title={t('approvals.why.title')}
        body={approvalWhy(approval, factsI18n(i18n))}
      />

      {approval.actions.decide ? (
        <div className="stack">
          <TextAreaField
            id="approval-reason"
            label={t('approvals.reason.label')}
            placeholder={t('approvals.reason.placeholder')}
            hint={t('approvals.reason.hint', { name: approval.requester.displayName })}
            value={reason}
            disabled={busy}
            error={
              missing
                ? t('approvals.reason.required')
                : fieldErrorText(i18n, 'approvals', 'reason', errors.reason)
            }
            onChange={(event) => setReason(event.target.value)}
          />
          {stale || failure ? (
            <Alert
              kind="error"
              title={t('approvals.error.title')}
              body={
                stale ? t('field.error.stale') : t(`approvals.error.${failure ?? 'unexpected'}`)
              }
            />
          ) : null}
          <div className="decision-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => void decide('reject')}
            >
              <X className="icon" aria-hidden="true" />
              {t('approvals.reject')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => void decide('request-revision')}
            >
              <Pencil className="icon" aria-hidden="true" />
              {t('approvals.requestRevision')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={() => void decide('approve')}
            >
              <Check className="icon" aria-hidden="true" />
              {t('approvals.approve')}
            </button>
          </div>
        </div>
      ) : approval.actions.resubmit ? (
        <RevisionForm approval={approval} onDone={onChanged} />
      ) : approval.state === 'pending' ? (
        <Alert
          kind="info"
          title={t(mine ? 'approvals.waiting.title' : 'approvals.notYours.title', {
            name: approval.decider.displayName,
          })}
          body={t(mine ? 'approvals.waiting.body' : 'approvals.notYours.body')}
        />
      ) : null}

      <section className="stack" aria-labelledby="approvals-h-history">
        <h3 className="section-title" id="approvals-h-history">
          {t('approvals.history')}
        </h3>
        <ol className="stream">
          {[...approval.history].reverse().map((entry) => (
            <HistoryEntry key={entry.id} entry={entry} />
          ))}
        </ol>
        <Link
          className="btn btn-ghost btn-sm"
          style={{ justifySelf: 'start', textDecoration: 'none' }}
          to={`/audit-trail?subjectType=approval&subjectId=${approval.id}`}
        >
          <ScrollText className="icon" aria-hidden="true" />
          {t('approvals.toAuditTrail')}
        </Link>
      </section>
    </article>
  );
}

function FactRow({ label, value, num }: { label: string; value: string; num: boolean }) {
  return (
    <>
      <dt>{label}</dt>
      {/* Task_16: a long check value (hash) wraps instead of widening the card. */}
      <dd className={num ? 'num' : /^\S{40,}$/.test(value) ? 'hash' : undefined}>{value}</dd>
    </>
  );
}

function PageHead({ sub, children }: { sub: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('approvals.title')}</h1>
        <p className="page-sub">{sub}</p>
      </div>
      {children}
    </div>
  );
}

function StandingLink() {
  const { t } = useI18n();
  return (
    <div className="page-actions">
      <Link
        className="btn btn-secondary"
        style={{ textDecoration: 'none' }}
        to="/approvals/standing"
      >
        <Repeat className="icon" aria-hidden="true" />
        {t('standing.title')}
      </Link>
    </div>
  );
}

function LoadingState() {
  const { t } = useI18n();
  return (
    <>
      <PageHead sub={t('approvals.loading')} />
      <div className="inbox-layout">
        <div className="inbox-list">
          <ul className="list" aria-busy="true">
            {['60%', '45%', '70%'].map((width) => (
              <li className="list-item" key={width}>
                <span className="avatar avatar-sm is-loading" aria-hidden="true" />
                <span className="list-main" style={{ gap: 6 }}>
                  <span className="skeleton" style={{ width, height: 12 }} />
                  <span className="skeleton" style={{ width: '40%', height: 10 }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card" aria-busy="true">
          <span className="skeleton" style={{ width: '30%', height: 16 }} />
          <span className="skeleton" style={{ width: '70%', height: 22 }} />
          <span className="skeleton" style={{ width: '100%', height: 150 }} />
        </div>
      </div>
    </>
  );
}

export function ApprovalsPage({ viewerId }: { viewerId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { approvalId } = useParams();
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(() => {
    setVersion((value) => value + 1);
    announceApprovalsChanged();
  }, []);

  useEffect(() => {
    let current = true;
    void api.listApprovals().then((result) => {
      if (!current) return;
      setList(result.ok ? { status: 'ready', list: result.data } : { status: 'error' });
    });
    return () => {
      current = false;
    };
  }, [version]);

  useEffect(() => {
    if (!approvalId) {
      setDetail(null);
      return;
    }
    let current = true;
    setDetail((state) =>
      state?.status === 'ready' && state.approval.id === approvalId ? state : { status: 'loading' },
    );
    void api.getApproval(approvalId).then((result) => {
      if (!current) return;
      setDetail(result.ok ? { status: 'ready', approval: result.data } : { status: 'missing' });
    });
    return () => {
      current = false;
    };
  }, [approvalId, version]);

  if (list.status === 'loading') return <LoadingState />;
  if (list.status === 'error') {
    return (
      <>
        <PageHead sub={t('approvals.loadError.sub')} />
        <Alert
          kind="error"
          title={t('approvals.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => setVersion((value) => value + 1) }}
        />
      </>
    );
  }

  const { toDecide, mine } = list.list;
  const open = toDecide.filter((item) => item.state === 'pending').length;
  const sub =
    open === 0
      ? t('approvals.sub.none')
      : t(open === 1 ? 'approvals.sub.one' : 'approvals.sub.other', { count: open });
  const openOne = (id: string) => navigate(`/approvals/${id}`);

  let right: ReactNode;
  if (approvalId && detail?.status === 'ready') {
    right = (
      <ApprovalDetail
        // A new request or a new version starts with an empty form.
        key={`${detail.approval.id}-${detail.approval.revision}-${detail.approval.state}`}
        approval={detail.approval}
        viewerId={viewerId}
        onChanged={(approval) => {
          setDetail({ status: 'ready', approval });
          refresh();
        }}
      />
    );
  } else if (approvalId && detail?.status === 'missing') {
    right = (
      <Alert
        kind="error"
        title={t('approvals.notFound.title')}
        body={t('approvals.notFound.body')}
      />
    );
  } else if (approvalId) {
    right = (
      <div className="card" aria-busy="true">
        <span className="skeleton" style={{ width: '30%', height: 16 }} />
        <span className="skeleton" style={{ width: '70%', height: 22 }} />
        <span className="skeleton" style={{ width: '100%', height: 150 }} />
      </div>
    );
  } else {
    right = (
      <section className="card desk-only">
        <div className="empty">
          <FileCheck className="icon icon-lg" aria-hidden="true" />
          <span className="empty-title">{t('approvals.noSelection.title')}</span>
          <span style={{ fontSize: 14 }}>{t('approvals.noSelection.body')}</span>
        </div>
      </section>
    );
  }

  return (
    <>
      <PageHead sub={sub}>
        <StandingLink />
      </PageHead>
      {approvalId ? (
        <Link
          className="btn btn-ghost btn-sm phone-only"
          style={{ justifySelf: 'start', textDecoration: 'none' }}
          to="/approvals"
        >
          <ArrowLeft className="icon" aria-hidden="true" />
          {t('approvals.back')}
        </Link>
      ) : null}
      <div className="inbox-layout">
        <div className={approvalId ? 'inbox-list desk-only' : 'inbox-list'}>
          <ApprovalGroup
            id="approvals-h-decide"
            title={t('approvals.group.toDecide')}
            items={toDecide}
            toDecide
            selectedId={approvalId}
            onOpen={openOne}
          />
          {mine.length > 0 ? (
            <ApprovalGroup
              id="approvals-h-mine"
              title={t('approvals.group.mine')}
              items={mine}
              toDecide={false}
              selectedId={approvalId}
              onOpen={openOne}
            />
          ) : null}
        </div>
        {right}
      </div>
    </>
  );
}
