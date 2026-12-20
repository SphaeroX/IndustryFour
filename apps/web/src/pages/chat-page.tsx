import {
  ArrowRight,
  AtSign,
  ChevronDown,
  CircleMinus,
  FileText,
  Folder,
  Info,
  ListChecks,
  type LucideIcon,
  Mail,
  MessageSquare,
  Network,
  OctagonX,
  Package,
  ScrollText,
  Search,
  Send,
  TriangleAlert,
  UserRound,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type {
  ChatAnswerCode,
  ChatEntryView,
  ChatMessageView,
  ChatOverviewView,
  ChatPartnerView,
  ChatSourceView,
  DirectConversationView,
  GoalView,
  KnowledgeConversationView,
  SessionView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { ActorAvatar, HumanAvatar } from '../components/avatar.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { useDateFormats } from '../lib/use-dates.ts';
import type { MessageKey } from '../i18n/messages.de.ts';
import {
  answerNotice,
  mentionOf,
  noticeFix,
  shownSources,
  sourceHref,
  figureLabel,
  sourceText,
  splitMention,
} from '../lib/chat.ts';
import { announceTasksChanged } from '../lib/task-count.ts';

/**
 * The central chat (design "chat", Task_13): questions to the company
 * knowledge with sources, and conversations with people and agents. The
 * answer comes from the server only from knowledge the asker may see; the
 * chat runs no action until the asker confirmed it. An agent's reply is its
 * statement, marked apart from confirmed knowledge.
 */

/** While an agent has not answered yet, the conversation is read again (Task_13, polling). */
const POLL_MS = 3000;
const POLL_LIMIT = 40;

type Load<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T };

/** B6: the way to the page that fixes a refusal, only for someone who may fix it there. */
function NoticeFixLink({ code }: { code: ChatAnswerCode }) {
  const { t } = useI18n();
  const [permissions, setPermissions] = useState<string[] | null>(null);
  useEffect(() => {
    let current = true;
    void api.getOwnPermissions().then((result) => {
      if (current && result.ok) setPermissions(result.data.grants.map((grant) => grant.permission));
    });
    return () => {
      current = false;
    };
  }, []);
  const fix = permissions ? noticeFix(code, permissions) : null;
  if (!fix) return null;
  return (
    <span className="alert-actions">
      <Link className="btn btn-secondary btn-sm" to={fix.href}>
        <ArrowRight className="icon" aria-hidden="true" />
        {t(fix.label)}
      </Link>
    </span>
  );
}

function AgentTag() {
  const { t } = useI18n();
  return (
    <span className="actor-tag" title={t('actor.agent')}>
      {t('actor.agentTag')}
    </span>
  );
}

function KnowledgeTitle() {
  const { t } = useI18n();
  return (
    <span className="nowrap">
      {t('chat.knowledge')} <AgentTag />
    </span>
  );
}

function PartnerTitle({ partner }: { partner: ChatPartnerView }) {
  return partner.kind === 'agent' ? (
    <span className="nowrap">
      {partner.displayName} <AgentTag />
    </span>
  ) : (
    <>{partner.displayName}</>
  );
}

// ---------------------------------------------------------------- list

function ConversationList({
  overview,
  current,
}: {
  overview: Load<ChatOverviewView>;
  current: string | null;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  if (overview.status === 'loading') {
    return (
      <div className="desk-only">
        <ul className="list" aria-busy="true">
          {['70%', '58%', '46%'].map((width) => (
            <li key={width} className="list-item">
              <span
                className="avatar avatar-sm is-loading"
                style={{ borderRadius: 'var(--radius-md)' }}
              />
              <span className="list-main" style={{ gap: 6 }}>
                <span className="skeleton" style={{ width, height: 12 }} />
                <span className="skeleton" style={{ width: '40%', height: 10 }} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const data = overview.status === 'ready' ? overview.data : null;
  const open = (to: string) => navigate(to);
  const item = (to: string, selected: boolean, children: ReactNode) => (
    <li
      key={to}
      className="list-item"
      tabIndex={0}
      aria-current={selected ? 'true' : undefined}
      onClick={() => open(to)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open(to);
        }
      }}
    >
      {children}
    </li>
  );
  return (
    <nav className="stack desk-only" aria-label={t('chat.conversations')}>
      <h2 className="list-group-title">{t('chat.conversations')}</h2>
      <ul className="list">
        {item(
          '/chat',
          current === null,
          <>
            <ActorAvatar kind="agent" name={null} />
            <span className="list-main">
              <span className="list-title">
                <KnowledgeTitle />
              </span>
              <span className="list-meta">
                {data?.knowledge.last
                  ? t('chat.you', { text: data.knowledge.last })
                  : t('chat.knowledge.meta')}
              </span>
            </span>
          </>,
        )}
        {(data?.conversations ?? []).map((conversation) =>
          item(
            `/chat/${conversation.partner.id}`,
            current === conversation.partner.id,
            <>
              <ActorAvatar
                kind={conversation.partner.kind}
                name={conversation.partner.displayName}
              />
              <span className="list-main">
                <span className="list-title">
                  <PartnerTitle partner={conversation.partner} />
                </span>
                <span className="list-meta">
                  {conversation.fromMe
                    ? t('chat.you', { text: conversation.last })
                    : conversation.last}
                </span>
              </span>
            </>,
          ),
        )}
      </ul>
    </nav>
  );
}

/** Phones have no side list: a row of the conversations above the pane, once there are any. */
function PhoneSwitcher({
  overview,
  current,
}: {
  overview: ChatOverviewView;
  current: string | null;
}) {
  const { t } = useI18n();
  if (overview.conversations.length === 0) return null;
  const link = (to: string, selected: boolean, label: ReactNode) => (
    <Link
      key={to}
      to={to}
      className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
      aria-current={selected ? 'page' : undefined}
    >
      {label}
    </Link>
  );
  return (
    <nav
      className="phone-only row"
      aria-label={t('chat.conversations')}
      style={{ flexWrap: 'wrap' }}
    >
      {link('/chat', current === null, t('chat.knowledge'))}
      {overview.conversations.map((conversation) =>
        link(
          `/chat/${conversation.partner.id}`,
          current === conversation.partner.id,
          conversation.partner.displayName,
        ),
      )}
    </nav>
  );
}

// ---------------------------------------------------------------- messages

export function Mine({
  name,
  at,
  children,
  failed,
}: {
  name: string;
  at: string | null;
  children: ReactNode;
  failed?: { onRetry: () => void };
}) {
  const { t } = useI18n();
  const dates = useDateFormats();
  return (
    <div className={`msg msg-human${failed ? ' is-error' : ''}`}>
      <HumanAvatar name={name} />
      <div className="msg-body">
        <span className="msg-head">
          <span className="actor-name">{name}</span>
          <time className="muted">{at ? dates.time(at) : t('chat.now')}</time>
        </span>
        <div className="msg-bubble">{children}</div>
        {failed ? (
          <span className="field-error">
            <OctagonX className="icon icon-sm" aria-hidden="true" />
            {t('chat.notSent')}{' '}
            <button type="button" className="btn btn-ghost btn-sm" onClick={failed.onRetry}>
              {t('chat.resend')}
            </button>
          </span>
        ) : null}
      </div>
    </div>
  );
}

function Typing({ name, searching }: { name: ReactNode; searching: boolean }) {
  const { t } = useI18n();
  return (
    <div className="msg msg-agent">
      <ActorAvatar
        kind="agent"
        name={null}
        dot={{ className: 'dot-busy', label: t('agent.status.working') }}
      />
      <div className="msg-body">
        <span className="msg-head">
          {name}
          <time className="muted">{t('chat.now')}</time>
        </span>
        <div className="msg-bubble typing" aria-label={t('chat.typing')}>
          <span />
          <span />
          <span />
        </div>
        {searching ? (
          <span className="hint-line">
            <Search className="icon" aria-hidden="true" />
            <span>{t('chat.searching')}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

const SOURCE_ICONS: Record<ChatSourceView['kind'], LucideIcon> = {
  task: ListChecks,
  event: ScrollText,
  actor: UserRound,
  org_unit: Network,
  message: Mail,
  project_message: Folder,
  document: FileText,
  machine_log: Wrench,
  figure: Package,
};

function Sources({ sources }: { sources: ChatSourceView[] }) {
  const { t } = useI18n();
  const dates = useDateFormats();
  if (sources.length === 0) return null;
  return (
    <div className="sources">
      <span className="sources-label">{t('chat.sources')}</span>
      {sources.map((source) => {
        const Icon = SOURCE_ICONS[source.kind];
        // Task_35: a source found in overview only cannot be opened by the asker.
        const href = source.overview ? null : sourceHref(source);
        const translate = (key: string) => t(key as MessageKey);
        const text = sourceText(source, translate, dates.moment);
        const title =
          source.kind === 'figure'
            ? t('chat.figure', { label: figureLabel(source.id, translate) })
            : text.title;
        const content = (
          <>
            {source.kind === 'figure' ? null : <span className="cite">{source.n}</span>}
            <Icon className="icon icon-sm" aria-hidden="true" />
            <span className="source-title">{title}</span>
            {text.meta ? <span className="source-meta">{text.meta}</span> : null}
          </>
        );
        return href ? (
          <Link key={`${source.kind}-${source.n}`} to={href} className="source">
            {content}
          </Link>
        ) : (
          <span key={`${source.kind}-${source.n}`} className="source">
            {content}
          </span>
        );
      })}
    </div>
  );
}

function Proposal({
  entry,
  goals,
  onChanged,
}: {
  entry: ChatEntryView;
  goals: GoalView[] | null;
  onChanged: (view: KnowledgeConversationView) => void;
}) {
  const { t } = useI18n();
  const proposal = entry.proposal!;
  // Task_22: a proposed venture needs no goal; it has its own.
  const venture = proposal.action === 'venture.create';
  const [goalId, setGoalId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  if (proposal.state === 'confirmed') {
    return (
      <span className="row" style={{ gap: 'var(--space-2)' }}>
        <span className="badge badge-ok">{t('chat.proposal.confirmed')}</span>
        {proposal.ventureId ? (
          <Link to={`/ventures/${proposal.ventureId}`} className="btn btn-ghost btn-sm">
            {t('chat.proposal.ventureOpen')}
          </Link>
        ) : proposal.taskId ? (
          <Link to={`/tasks/${proposal.taskId}`} className="btn btn-ghost btn-sm">
            {t('chat.proposal.open')}
          </Link>
        ) : (
          <span className="muted">{t('chat.proposal.requested')}</span>
        )}
      </span>
    );
  }
  if (proposal.state === 'dismissed') {
    return (
      <span className="badge">
        <CircleMinus className="icon" aria-hidden="true" />
        {t('chat.proposal.dismissed')}
      </span>
    );
  }
  async function decide(confirm: boolean) {
    setBusy(true);
    setError(null);
    const result = confirm
      ? await api.confirmProposal(entry.id, venture ? undefined : goalId)
      : await api.dismissProposal(entry.id);
    setBusy(false);
    if (result.ok) {
      if (confirm) announceTasksChanged();
      onChanged(result.data);
      return;
    }
    setError(result.status === 403 ? 'chat.proposal.forbidden' : 'chat.proposal.failed');
  }
  const body = venture
    ? t('chat.proposal.ventureBody', {
        title: proposal.title,
        product: proposal.productKind ?? '',
      })
    : proposal.assignee
      ? t('chat.proposal.bodyFor', { title: proposal.title, name: proposal.assignee.displayName })
      : t('chat.proposal.body', { title: proposal.title });
  return (
    <div className="msg-action">
      <div className="alert alert-warning" role="status">
        <TriangleAlert className="icon" aria-hidden="true" />
        <span className="alert-title">
          {t(venture ? 'chat.proposal.ventureTitle' : 'chat.proposal.title')}
        </span>
        <span className="alert-body">
          {body}
          {proposal.description ? (
            <>
              <br />
              {proposal.description}
            </>
          ) : null}
        </span>
        <span className="alert-actions" style={{ flexWrap: 'wrap' }}>
          {venture ? null : goals && goals.length === 0 ? (
            <span className="muted">{t('chat.proposal.noGoal')}</span>
          ) : (
            <span className="control control-select" style={{ minWidth: 180 }}>
              <select
                aria-label={t('chat.proposal.goal')}
                value={goalId}
                disabled={busy}
                onChange={(event) => setGoalId(event.target.value)}
              >
                <option value="">{t('chat.proposal.goalNone')}</option>
                {(goals ?? []).map((goal) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.title}
                  </option>
                ))}
              </select>
              <ChevronDown className="icon icon-sm" aria-hidden="true" />
            </span>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy || (!venture && goalId === '')}
            onClick={() => void decide(true)}
          >
            {t(venture ? 'chat.proposal.ventureConfirm' : 'chat.proposal.confirm')}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => void decide(false)}
          >
            {t('chat.proposal.dismiss')}
          </button>
        </span>
        {error ? (
          <span className="field-error" style={{ gridColumn: 2 }}>
            <OctagonX className="icon icon-sm" aria-hidden="true" />
            {t(error)}
          </span>
        ) : (
          <span className="hint-line" style={{ gridColumn: 2 }}>
            {t('chat.proposal.hint')}
          </span>
        )}
      </div>
    </div>
  );
}

export function Answer({
  entry,
  goals,
  onChanged,
}: {
  entry: ChatEntryView;
  goals: GoalView[] | null;
  onChanged: (view: KnowledgeConversationView) => void;
}) {
  const { t } = useI18n();
  const dates = useDateFormats();
  const status = entry.status ?? 'failed';
  let content: ReactNode;
  if (status === 'answered') {
    const hits = entry.sources.filter((source) => source.kind !== 'figure');
    content = (
      <>
        {entry.segments.length > 0 ? (
          <div className="msg-bubble">
            {entry.segments.map((segment, index) => {
              if (segment.type === 'text') return <span key={index}>{segment.text}</span>;
              if (segment.type === 'figure') return <strong key={index}>{segment.value}</strong>;
              const source = hits.find((hit) => hit.n === segment.n);
              const href = source ? sourceHref(source) : null;
              return href ? (
                <Link key={index} className="cite" to={href} title={source?.title}>
                  {segment.n}
                </Link>
              ) : (
                <span key={index} className="cite">
                  {segment.n}
                </span>
              );
            })}
          </div>
        ) : null}
        <Sources
          sources={shownSources(
            entry.sources,
            entry.segments.flatMap((segment) => (segment.type === 'cite' ? [segment.n] : [])),
          )}
        />
        {entry.proposal ? <Proposal entry={entry} goals={goals} onChanged={onChanged} /> : null}
      </>
    );
  } else if (status === 'personnel') {
    // Task_35: always the same text, whether there are data or not.
    content = <div className="msg-bubble">{t('chat.personnel')}</div>;
  } else if (status === 'no_hit') {
    content = (
      <>
        <div className="msg-bubble">{t('chat.noHit')}</div>
        <span className="badge">
          <CircleMinus className="icon" aria-hidden="true" />
          {t('chat.noSource')}
        </span>
      </>
    );
  } else {
    const notice = answerNotice(status);
    const Icon = notice.kind === 'error' ? OctagonX : TriangleAlert;
    content = (
      <div className="msg-action">
        <div
          className={`alert alert-${notice.kind}`}
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          <Icon className="icon" aria-hidden="true" />
          <span className="alert-title">{t(notice.title)}</span>
          <span className="alert-body">{t(notice.body)}</span>
          <NoticeFixLink code={status} />
        </div>
      </div>
    );
  }
  return (
    <div className="msg msg-agent">
      <ActorAvatar kind="agent" name={null} />
      <div className="msg-body">
        <span className="msg-head">
          <span className="actor-name">{t('chat.knowledge')}</span>
          <AgentTag />
          <time className="muted">{dates.time(entry.at)}</time>
        </span>
        {content}
      </div>
    </div>
  );
}

function DirectMessage({
  message,
  partner,
  me,
}: {
  message: ChatMessageView;
  partner: ChatPartnerView;
  me: string;
}) {
  const { t } = useI18n();
  const dates = useDateFormats();
  if (message.fromMe) {
    const { mention, rest } = splitMention(message.body, partner.displayName);
    return (
      <Mine name={me} at={message.at}>
        {mention ? <span className="mention">{mention}</span> : null}
        {rest}
      </Mine>
    );
  }
  return (
    <div className="msg msg-agent">
      <ActorAvatar kind={partner.kind} name={partner.displayName} />
      <div className="msg-body">
        <span className="msg-head">
          <span className="actor-name">{partner.displayName}</span>
          {partner.kind === 'agent' ? <AgentTag /> : null}
          <time className="muted">{dates.time(message.at)}</time>
        </span>
        <div className="msg-bubble">{message.body}</div>
        {message.senderKind === 'agent' ? (
          <span className="hint-line">
            <Info className="icon" aria-hidden="true" />
            <span>{t('chat.agentStatement')}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- composer

export function Composer({
  placeholder,
  hint,
  disabled,
  onSend,
  error,
}: {
  placeholder: string;
  hint: string;
  disabled: boolean;
  onSend: (text: string) => Promise<boolean>;
  error: string | null;
}) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value || busy || disabled) return;
    setBusy(true);
    setText('');
    const sent = await onSend(value);
    setBusy(false);
    if (!sent) setText(value);
  }
  return (
    <div className="chat-compose">
      <form className="composer" onSubmit={(event) => void submit(event)}>
        <label className={`control${disabled ? ' is-disabled' : ''}`}>
          <input
            placeholder={placeholder}
            aria-label={t('chat.input')}
            value={text}
            maxLength={2000}
            disabled={disabled}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <button
          type="submit"
          className="btn btn-icon"
          aria-label={t('chat.send')}
          disabled={disabled || busy}
        >
          <Send className="icon" aria-hidden="true" />
        </button>
      </form>
      {error ? (
        <span className="field-error">
          <OctagonX className="icon icon-sm" aria-hidden="true" />
          {error}
        </span>
      ) : null}
      <span className="hint-line">
        <AtSign className="icon" aria-hidden="true" />
        <span>{hint}</span>
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- page

interface Pending {
  text: string;
  failed: boolean;
}

export function ChatPage({ session }: { session: SessionView }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { actorId } = useParams();
  const partnerId = actorId ?? null;
  const me = session.actor.displayName;

  const [overview, setOverview] = useState<Load<ChatOverviewView>>({ status: 'loading' });
  const [knowledge, setKnowledge] = useState<Load<KnowledgeConversationView>>({
    status: 'loading',
  });
  const [direct, setDirect] = useState<Load<DirectConversationView>>({ status: 'loading' });
  const [pending, setPending] = useState<Pending | null>(null);
  const [mentionError, setMentionError] = useState(false);
  const [goals, setGoals] = useState<GoalView[] | null>(null);
  const [polls, setPolls] = useState(0);
  const scroller = useRef<HTMLDivElement | null>(null);

  const loadOverview = useCallback(async () => {
    const result = await api.getChat();
    setOverview(result.ok ? { status: 'ready', data: result.data } : { status: 'error' });
  }, []);

  const loadConversation = useCallback(async () => {
    if (partnerId) {
      const result = await api.getConversation(partnerId);
      setDirect(result.ok ? { status: 'ready', data: result.data } : { status: 'error' });
    } else {
      const result = await api.getKnowledge();
      setKnowledge(result.ok ? { status: 'ready', data: result.data } : { status: 'error' });
    }
  }, [partnerId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    setPending(null);
    setMentionError(false);
    setPolls(0);
    if (partnerId) setDirect({ status: 'loading' });
    else setKnowledge({ status: 'loading' });
    void loadConversation();
  }, [partnerId, loadConversation]);

  // Goals for a proposal ("Aufgabe anlegen"), loaded once one is open.
  const hasOpenProposal =
    knowledge.status === 'ready' &&
    knowledge.data.entries.some((entry) => entry.proposal?.state === 'open');
  useEffect(() => {
    if (!hasOpenProposal || goals !== null) return;
    void api.getTaskSetup().then((result) => setGoals(result.ok ? result.data.goals : []));
  }, [hasOpenProposal, goals]);

  // Waiting for the reply of an agent: read the conversation again for a while.
  const awaitingAgent =
    partnerId !== null &&
    direct.status === 'ready' &&
    direct.data.partner.kind === 'agent' &&
    direct.data.messages.at(-1)?.fromMe === true &&
    polls < POLL_LIMIT;
  useEffect(() => {
    if (!awaitingAgent) return;
    const timer = window.setTimeout(() => {
      setPolls((value) => value + 1);
      void loadConversation().then(() => loadOverview());
    }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [awaitingAgent, polls, loadConversation, loadOverview]);

  const entryCount = knowledge.status === 'ready' ? knowledge.data.entries.length : 0;
  const messageCount = direct.status === 'ready' ? direct.data.messages.length : 0;
  // The newest message in view; an empty conversation stays where it is.
  useEffect(() => {
    if (entryCount + messageCount === 0 && !pending) return;
    scroller.current?.lastElementChild?.scrollIntoView?.({ block: 'end' });
  }, [entryCount, messageCount, pending]);

  const partners = overview.status === 'ready' ? overview.data.partners : [];

  async function ask(question: string): Promise<boolean> {
    setPending({ text: question, failed: false });
    const result = await api.askKnowledge(question);
    if (!result.ok) {
      setPending({ text: question, failed: true });
      return true;
    }
    setPending(null);
    setKnowledge({ status: 'ready', data: result.data });
    void loadOverview();
    return true;
  }

  async function message(recipientId: string, body: string): Promise<boolean> {
    setPending({ text: body, failed: false });
    const result = await api.sendMessage(recipientId, body);
    if (!result.ok) {
      setPending({ text: body, failed: true });
      return true;
    }
    setPending(null);
    setPolls(0);
    if (recipientId === partnerId) await loadConversation();
    else navigate(`/chat/${recipientId}`);
    void loadOverview();
    return true;
  }

  async function sendInKnowledge(text: string): Promise<boolean> {
    setMentionError(false);
    if (text.startsWith('@')) {
      const mention = mentionOf(text, partners);
      if (!mention) {
        setMentionError(true);
        return false;
      }
      return message(mention.partner.id, text);
    }
    return ask(text);
  }

  const retry = () => {
    if (!pending) return;
    void (partnerId ? message(partnerId, pending.text) : sendInKnowledge(pending.text));
  };

  const failedLoad =
    overview.status === 'error' ||
    (partnerId ? direct.status === 'error' : knowledge.status === 'error');
  const reload = () => {
    setOverview({ status: 'loading' });
    void loadOverview();
    void loadConversation();
  };

  const overviewData = overview.status === 'ready' ? overview.data : null;

  // ------------------------------------------------ pane of the company knowledge
  function knowledgePane() {
    const entries = knowledge.status === 'ready' ? knowledge.data.entries : [];
    const canAsk = knowledge.status === 'ready' ? knowledge.data.canAsk : true;
    const empty = knowledge.status === 'ready' && entries.length === 0 && !pending;
    return (
      <section className="card chat-pane" aria-labelledby="chat-h">
        <div className="chat-pane-head">
          <span className="actor">
            <ActorAvatar kind="agent" name={null} />
            {empty ? (
              <h2 className="card-title" id="chat-h">
                <KnowledgeTitle />
              </h2>
            ) : (
              <span className="stack" style={{ gap: 0 }}>
                <h2 className="card-title" id="chat-h">
                  <KnowledgeTitle />
                </h2>
                <span className="actor-role">{t('chat.knowledge.line')}</span>
              </span>
            )}
          </span>
        </div>
        <div className="chat-scroll" ref={scroller} aria-busy={knowledge.status === 'loading'}>
          {failedLoad ? (
            <Alert
              kind="error"
              title={t('chat.loadError.title')}
              body={t('chat.loadError.body')}
              action={{ label: t('chat.retry'), onClick: reload }}
            />
          ) : null}
          {empty ? (
            <div className="empty">
              <MessageSquare className="icon icon-lg" aria-hidden="true" />
              <span className="empty-title">{t('chat.empty.title')}</span>
              <span style={{ fontSize: 14 }}>{t('chat.empty.body')}</span>
              {canAsk ? (
                <span
                  className="row"
                  style={{ justifyContent: 'center', marginTop: 'var(--space-2)' }}
                >
                  {(['chat.suggest.scenario', 'chat.suggest.people'] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void ask(t(key))}
                    >
                      {t(key)}
                    </button>
                  ))}
                </span>
              ) : null}
            </div>
          ) : null}
          {entries.map((entry) =>
            entry.role === 'question' ? (
              <Mine key={entry.id} name={me} at={entry.at}>
                {entry.body}
              </Mine>
            ) : (
              <Answer
                key={entry.id}
                entry={entry}
                goals={goals}
                onChanged={(view) => setKnowledge({ status: 'ready', data: view })}
              />
            ),
          )}
          {pending ? (
            <Mine name={me} at={null} {...(pending.failed ? { failed: { onRetry: retry } } : {})}>
              {pending.text}
            </Mine>
          ) : null}
          {pending && !pending.failed ? (
            <Typing
              searching
              name={
                <>
                  <span className="actor-name">{t('chat.knowledge')}</span>
                  <AgentTag />
                </>
              }
            />
          ) : null}
        </div>
        <Composer
          placeholder={t('chat.placeholder')}
          hint={canAsk ? t('chat.hint') : t('chat.noRight.ask')}
          disabled={!canAsk}
          error={mentionError ? t('chat.unknownMention') : null}
          onSend={sendInKnowledge}
        />
      </section>
    );
  }

  // ------------------------------------------------ pane of a conversation with an actor
  function directPane() {
    const data = direct.status === 'ready' ? direct.data : null;
    const partner = data?.partner;
    return (
      <section className="card chat-pane" aria-labelledby="chat-h">
        <div className="chat-pane-head">
          <span className="actor">
            {partner ? (
              <ActorAvatar kind={partner.kind} name={partner.displayName} />
            ) : (
              <span className="avatar avatar-sm is-loading" />
            )}
            <span className="stack" style={{ gap: 0 }}>
              <h2 className="card-title" id="chat-h">
                {partner ? <PartnerTitle partner={partner} /> : '…'}
              </h2>
              {partner ? <span className="actor-role">{partner.roleTitle}</span> : null}
            </span>
          </span>
        </div>
        <div className="chat-scroll" ref={scroller} aria-busy={direct.status === 'loading'}>
          {failedLoad ? (
            <Alert
              kind="error"
              title={t('chat.loadError.title')}
              body={t('chat.loadError.body')}
              action={{ label: t('chat.retry'), onClick: reload }}
            />
          ) : null}
          {data && partner && data.messages.length === 0 && !pending ? (
            <div className="empty">
              <MessageSquare className="icon icon-lg" aria-hidden="true" />
              <span className="empty-title">{t('chat.empty.direct.title')}</span>
              <span style={{ fontSize: 14 }}>
                {t('chat.empty.direct.body', { name: partner.displayName })}
              </span>
            </div>
          ) : null}
          {data && partner
            ? data.messages.map((item) => (
                <DirectMessage key={item.id} message={item} partner={partner} me={me} />
              ))
            : null}
          {pending ? (
            <Mine name={me} at={null} {...(pending.failed ? { failed: { onRetry: retry } } : {})}>
              {pending.text}
            </Mine>
          ) : null}
          {awaitingAgent && partner && !pending ? (
            <Typing
              searching={false}
              name={
                <>
                  <span className="actor-name">{partner.displayName}</span>
                  <AgentTag />
                </>
              }
            />
          ) : null}
        </div>
        <Composer
          placeholder={
            partner ? t('chat.placeholder.direct', { name: partner.displayName }) : t('chat.input')
          }
          hint={
            !partner
              ? t('chat.hint')
              : !data?.canSend
                ? t('chat.noRight.send')
                : partner.kind === 'agent'
                  ? t('chat.hint.agent')
                  : t('chat.hint.human', { name: partner.displayName })
          }
          disabled={!data || !data.canSend}
          error={null}
          onSend={(text) => (partnerId ? message(partnerId, text) : Promise.resolve(false))}
        />
      </section>
    );
  }

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">{t('chat.title')}</h1>
          <p className="page-sub">{t('chat.sub')}</p>
        </div>
      </div>
      <div className="chat-layout">
        <ConversationList overview={overview} current={partnerId} />
        {overviewData ? <PhoneSwitcher overview={overviewData} current={partnerId} /> : null}
        {partnerId ? directPane() : knowledgePane()}
      </div>
    </>
  );
}
