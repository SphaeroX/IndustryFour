import {
  ArrowLeft,
  Ban,
  Check,
  CircleDot,
  ClipboardCheck,
  FileText,
  Inbox,
  ListChecks,
  Play,
  Plus,
  ScrollText,
  Target,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  DOCUMENTATION_MIN_LENGTH,
  type ActorRefView,
  type ActorView,
  type FieldErrors,
  type OrgUnitView,
  type TaskDetailView,
  type TaskHistoryEntryView,
  type TaskListItemView,
  type TaskListView,
  type TaskSetupView,
  type TaskState,
} from '@industryfour/core';
import { api, type ApiResult, type TaskStep } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { ActorAvatar } from '../components/avatar.tsx';
import {
  SelectField,
  TextAreaField,
  TextField,
  useFirstErrorFocus,
} from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { announceTasksChanged } from '../lib/task-count.ts';
import { fieldErrorText } from './field-errors.ts';

/**
 * Tasks of the inbox (design "eingang", states aufgabe, liste, leer, laedt,
 * fehler, ohne-recht; Task_07). One's own tasks first, then those one may see.
 * Every step (accept, reject with a reason, start, document, complete, cancel)
 * runs as an action on the server. Approvals (the other half of the inbox)
 * follow with Task_08 and are left out here.
 */

type ListState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; list: TaskListView };
type DetailState =
  { status: 'loading' } | { status: 'missing' } | { status: 'ready'; task: TaskDetailView };
export type SaveError = 'forbidden' | 'unexpected' | null;

export function saveOutcome<T>(result: ApiResult<T>): {
  errors: FieldErrors<string>;
  failure: SaveError;
} {
  if (result.ok) return { errors: {}, failure: null };
  if (result.status === 422 && result.error.fields)
    return { errors: result.error.fields, failure: null };
  return { errors: {}, failure: result.status === 403 ? 'forbidden' : 'unexpected' };
}

export function useSave() {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<string>>({});
  const [failure, setFailure] = useState<SaveError>(null);
  async function run<T>(call: () => Promise<ApiResult<T>>): Promise<T | undefined> {
    setBusy(true);
    setFailure(null);
    const result = await call();
    setBusy(false);
    const outcome = saveOutcome(result);
    setErrors(outcome.errors);
    setFailure(outcome.failure);
    return result.ok ? result.data : undefined;
  }
  const reset = () => {
    setErrors({});
    setFailure(null);
  };
  return { busy, errors, failure, run, reset };
}

export function useDates() {
  const { language } = useI18n();
  return useMemo(() => {
    const moment = new Intl.DateTimeFormat(language, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' });
    const day = new Intl.DateTimeFormat(language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    return {
      moment: (iso: string) => moment.format(new Date(iso)),
      time: (iso: string) => time.format(new Date(iso)),
      /** A calendar day (YYYY-MM-DD) as the local day it names. */
      day: (date: string) => day.format(new Date(`${date}T00:00:00`)),
    };
  }, [language]);
}

const BADGE: Record<TaskState, string> = {
  created: 'badge badge-warning',
  assigned: 'badge badge-info',
  accepted: 'badge',
  rejected: 'badge badge-warning',
  in_progress: 'badge',
  documented: 'badge',
  completed: 'badge badge-ok',
  cancelled: 'badge',
};

function StateBadge({ state, deadline }: { state: TaskState; deadline?: string | null }) {
  const { t } = useI18n();
  const dates = useDates();
  const text = t(`tasks.state.${state}`);
  return (
    <span className={BADGE[state]}>
      <CircleDot className="icon icon-sm" aria-hidden="true" />
      {deadline ? t('tasks.badge.deadline', { state: text, when: dates.moment(deadline) }) : text}
    </span>
  );
}

/** Name of an actor with the tag of agents (design "Mensch, KI-Agent, System"). */
export function ActorName({ actor }: { actor: ActorRefView | null }) {
  const { t } = useI18n();
  if (!actor) {
    return (
      <span className="nowrap">
        <strong>{t('actor.system')}</strong>{' '}
        <span className="actor-tag actor-tag-system">{t('actor.systemTag')}</span>
      </span>
    );
  }
  if (actor.kind === 'agent') {
    return (
      <span className="nowrap">
        <strong>{actor.displayName}</strong>{' '}
        <span className="actor-tag" title={t('actor.agent')}>
          {t('actor.agentTag')}
        </span>
      </span>
    );
  }
  return <strong>{actor.displayName}</strong>;
}

function typeName(t: ReturnType<typeof useI18n>['t'], task: TaskListItemView): string {
  return task.typeName ?? t('tasks.type.general');
}

function TaskItem({
  task,
  mine,
  selected,
  onOpen,
}: {
  task: TaskListItemView;
  mine: boolean;
  selected: boolean;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const dates = useDates();
  const who = mine ? task.creator : task.assignee;
  const meta = mine
    ? task.state === 'assigned' && task.acceptDeadline
      ? t('tasks.meta.assigned', {
          rule: t(`tasks.rule.${task.rule}`),
          when: dates.moment(task.acceptDeadline),
        })
      : t('tasks.meta.from', { name: task.creator?.displayName ?? t('actor.system') })
    : t('tasks.meta.at', { name: task.assignee?.displayName ?? t('tasks.nobody') });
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
      <ActorAvatar kind={who?.kind ?? 'system'} name={who?.displayName ?? null} />
      <span className="list-main">
        <span className="list-title">{task.title}</span>
        <span className="list-meta">{meta}</span>
      </span>
      <StateBadge state={task.state} />
    </li>
  );
}

/** Design "eingang#leer": the empty line of a list. */
function EmptyItem() {
  const { t } = useI18n();
  return (
    <li className="empty">
      <Inbox className="icon icon-lg" aria-hidden="true" />
      <span className="empty-title">{t('tasks.empty.title')}</span>
      <span style={{ fontSize: 14 }}>{t('tasks.empty.body')}</span>
    </li>
  );
}

function TaskGroup({
  id,
  title,
  tasks,
  mine,
  selectedId,
  onOpen,
}: {
  id: string;
  title: string;
  tasks: TaskListItemView[];
  mine: boolean;
  selectedId: string | undefined;
  onOpen: (id: string) => void;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 className="list-group-title" id={id}>
        <span>{title}</span>
        <span className="count count-neutral">{tasks.length}</span>
      </h2>
      <ul className="list">
        {tasks.length === 0 ? <EmptyItem /> : null}
        {tasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            mine={mine}
            selected={task.id === selectedId}
            onOpen={() => onOpen(task.id)}
          />
        ))}
      </ul>
    </section>
  );
}

function historyKey(entry: TaskHistoryEntryView): MessageKey {
  if (entry.name === 'task.assigned' && entry.via === 'supervisor')
    return 'tasks.history.task.assigned.supervisor';
  switch (entry.name) {
    case 'task.created':
    case 'task.assigned':
    case 'task.accepted':
    case 'task.rejected':
    case 'task.expired':
    case 'task.started':
    case 'task.documented':
    case 'task.completed':
    case 'task.cancelled':
      return `tasks.history.${entry.name}`;
    default:
      return 'tasks.history.unknown';
  }
}

function HistoryEntry({ entry }: { entry: TaskHistoryEntryView }) {
  const { t, template, has } = useI18n();
  const dates = useDates();
  const kind = `event.kind.${entry.name}`;
  const actor: ActorRefView | null =
    entry.actor.kind === 'system' || !entry.actor.id
      ? null
      : {
          id: entry.actor.id,
          kind: entry.actor.kind,
          displayName: entry.actor.displayName ?? entry.actor.id,
        };
  const parts = template(historyKey(entry)).split(/(\{actor\}|\{assignee\})/);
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
            ) : part === '{assignee}' ? (
              <ActorName key={index} actor={entry.assignee} />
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

interface DetailProps {
  task: TaskDetailView;
  viewerId: string;
  onChanged: (task: TaskDetailView | null) => void;
}

/** Design "eingang#aufgabe": the decision card of one task. */
function TaskDetail({ task, viewerId, onChanged }: DetailProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const dates = useDates();
  const { busy, errors, failure, run, reset } = useSave();
  const [reason, setReason] = useState('');
  const [documentation, setDocumentation] = useState(task.documentation ?? '');
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    setReason('');
    setDocumentation(task.documentation ?? '');
    setCancelling(false);
    setCancelReason('');
    reset();
    // Only when another task opens or the task changes its state.
  }, [task.id, task.state]);

  async function step(name: TaskStep, input: Record<string, unknown> = {}) {
    const data = await run(() => api.taskStep(task.id, name, input));
    if (data) onChanged('history' in data ? data : null);
  }

  const mine = task.assignee?.id === viewerId;
  const open = !['completed', 'cancelled'].includes(task.state);
  const anyStep =
    task.actions.accept ||
    task.actions.start ||
    task.actions.document ||
    task.actions.complete ||
    (mine && task.state === 'assigned');
  const err = (field: string, form = 'tasks.step') =>
    fieldErrorText(i18n, form, field, errors[field]);

  return (
    <article className="card decision" aria-labelledby="tasks-h-task">
      <div className="decision-head">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <StateBadge
            state={task.state}
            deadline={task.state === 'assigned' ? task.acceptDeadline : null}
          />
          <span className="mono muted">{task.id.slice(0, 8)}</span>
        </div>
        <h2 className="decision-title" id="tasks-h-task">
          {task.title}
        </h2>
        <div className="decision-meta">
          <span className="actor">
            <ActorAvatar
              kind={task.creator?.kind ?? 'system'}
              name={task.creator?.displayName ?? null}
            />
            <span>
              {t('tasks.detail.createdBy')} <ActorName actor={task.creator} />
            </span>
          </span>
          <span>{t('tasks.detail.rule', { rule: t(`tasks.rule.${task.rule}`) })}</span>
          <span>{t('tasks.detail.type', { type: typeName(t, task) })}</span>
        </div>
      </div>
      {task.description ? <div className="quote">{task.description}</div> : null}
      <dl className="facts">
        <dt>{t('tasks.fact.goal')}</dt>
        <dd>{task.goal.title}</dd>
        <dt>{t('tasks.fact.assignee')}</dt>
        <dd>
          <ActorName actor={task.assignee} />
        </dd>
        {task.dueOn ? (
          <>
            <dt>{t('tasks.fact.due')}</dt>
            <dd className="num">{dates.day(task.dueOn)}</dd>
          </>
        ) : null}
        {task.state === 'assigned' ? (
          <>
            <dt>{t(mine ? 'tasks.fact.ifReject' : 'tasks.fact.ifRejectOther')}</dt>
            <dd>
              {task.nextRecipient ? (
                <>
                  {t('tasks.fact.goesTo')} <ActorName actor={task.nextRecipient} />
                </>
              ) : (
                t('tasks.fact.nobodyLeft')
              )}
            </dd>
            <dt>{t('tasks.fact.ifExpires')}</dt>
            <dd>{task.nextRecipient ? t('tasks.fact.same') : t('tasks.fact.staysWithout')}</dd>
          </>
        ) : null}
      </dl>
      {task.documentation && task.state !== 'in_progress' ? (
        <div className="stack">
          <span className="sources-label">{t('tasks.fact.documentation')}</span>
          <p className="quote">{task.documentation}</p>
        </div>
      ) : null}

      {failure ? (
        <Alert
          kind="error"
          title={t('tasks.saveError.title')}
          body={t(failure === 'forbidden' ? 'tasks.saveError.forbidden' : 'tasks.saveError.body')}
        />
      ) : null}

      {task.assignee?.kind === 'agent' && task.state === 'assigned' ? (
        <Alert kind="info" title={t('tasks.agent.title')} body={t('tasks.agent.body')} />
      ) : null}
      {!mine && open && !task.actions.cancel ? (
        <Alert kind="info" title={t('tasks.readOnly.title')} body={t('tasks.readOnly.body')} />
      ) : null}

      {mine && task.state === 'assigned' ? (
        <div className="stack">
          <TextAreaField
            id="tasks-reason"
            label={t('tasks.reason')}
            placeholder={t('tasks.reason.placeholder')}
            hint={t('tasks.reason.hint')}
            value={reason}
            disabled={busy}
            error={err('reason')}
            onChange={(event) => setReason(event.target.value)}
          />
          <div className="decision-actions">
            {task.actions.reject ? (
              <button
                type="button"
                className="btn btn-secondary"
                aria-busy={busy || undefined}
                onClick={() => void step('reject', { reason })}
              >
                <X className="icon" aria-hidden="true" />
                {t('tasks.reject')}
              </button>
            ) : null}
            {task.actions.accept ? (
              <button
                type="button"
                className="btn"
                aria-busy={busy || undefined}
                onClick={() => void step('accept')}
              >
                <Check className="icon" aria-hidden="true" />
                {t('tasks.accept')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {task.actions.start ? (
        <div className="decision-actions">
          <button
            type="button"
            className="btn"
            aria-busy={busy || undefined}
            onClick={() => void step('start')}
          >
            <Play className="icon" aria-hidden="true" />
            {t('tasks.start')}
          </button>
        </div>
      ) : null}

      {task.actions.document ? (
        <div className="stack">
          <TextAreaField
            id="tasks-documentation"
            label={t('tasks.documentation')}
            hint={t('tasks.documentation.hint', { min: DOCUMENTATION_MIN_LENGTH })}
            value={documentation}
            disabled={busy}
            error={err('documentation')}
            onChange={(event) => setDocumentation(event.target.value)}
          />
          <div className="decision-actions">
            <button
              type="button"
              className="btn"
              aria-busy={busy || undefined}
              onClick={() => void step('document', { documentation })}
            >
              <FileText className="icon" aria-hidden="true" />
              {t('tasks.document')}
            </button>
          </div>
        </div>
      ) : null}

      {task.actions.complete ? (
        <div className="decision-actions">
          <button
            type="button"
            className="btn"
            aria-busy={busy || undefined}
            onClick={() => void step('complete')}
          >
            <ClipboardCheck className="icon" aria-hidden="true" />
            {t('tasks.complete')}
          </button>
        </div>
      ) : null}

      {task.actions.cancel ? (
        cancelling ? (
          <div className="stack">
            <TextAreaField
              id="tasks-cancel-reason"
              label={t('tasks.cancelReason')}
              value={cancelReason}
              disabled={busy}
              error={err('reason', 'tasks.cancel')}
              onChange={(event) => setCancelReason(event.target.value)}
            />
            <div className="decision-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCancelling(false)}
              >
                {t('tasks.cancelKeep')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                aria-busy={busy || undefined}
                onClick={() => void step('cancel', { reason: cancelReason })}
              >
                <Ban className="icon" aria-hidden="true" />
                {t('tasks.cancelTask')}
              </button>
            </div>
          </div>
        ) : (
          <div className="decision-actions">
            <button
              type="button"
              className={anyStep ? 'btn btn-ghost' : 'btn btn-secondary'}
              onClick={() => setCancelling(true)}
            >
              <Ban className="icon" aria-hidden="true" />
              {t('tasks.cancelTask')}
            </button>
          </div>
        )
      ) : null}

      <section className="stack" aria-labelledby="tasks-h-history">
        <h3 className="section-title" id="tasks-h-history">
          {t('tasks.history')}
        </h3>
        <ol className="stream">
          {[...task.history].reverse().map((entry) => (
            <HistoryEntry key={entry.id} entry={entry} />
          ))}
        </ol>
        <Link
          className="btn btn-ghost btn-sm"
          style={{ justifySelf: 'start', textDecoration: 'none' }}
          to={`/audit-trail?subjectType=task&subjectId=${task.id}`}
        >
          <ScrollText className="icon" aria-hidden="true" />
          {t('tasks.toAuditTrail')}
        </Link>
      </section>
    </article>
  );
}

interface CreateProps {
  setup: TaskSetupView;
  onSetupChanged: () => void;
  onCancel: () => void;
  onCreated: (task: TaskDetailView) => void;
}

/** Form "Aufgabe anlegen" (design addition of Task_07, eingang#aufgabe-anlegen). */
function CreateTaskPanel({ setup, onSetupChanged, onCancel, onCreated }: CreateProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const goalSave = useSave();
  const formRef = useFirstErrorFocus(errors);
  const [units, setUnits] = useState<OrgUnitView[]>([]);
  const [actors, setActors] = useState<ActorView[]>([]);
  const [goalTitle, setGoalTitle] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    goalId: setup.goals[0]?.id ?? '',
    typeCode: 'general',
    orgUnitId: '',
    assigneeId: '',
    dueOn: '',
  });

  useEffect(() => {
    void api.getOrgChart().then((result) => {
      if (result.ok) setUnits(result.data.units);
    });
    void api.listActors().then((result) => {
      if (result.ok) setActors(result.data.filter((actor) => actor.status === 'active'));
    });
  }, []);

  useEffect(() => {
    setForm((current) =>
      current.goalId ? current : { ...current, goalId: setup.goals[0]?.id ?? '' },
    );
  }, [setup.goals]);

  function bind(field: keyof typeof form) {
    return {
      value: form[field],
      disabled: busy,
      error: fieldErrorText(i18n, 'tasks.create', field, errors[field]),
      onChange: (event: { target: { value: string } }) =>
        setForm((current) => ({ ...current, [field]: event.target.value })),
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const input = Object.fromEntries(Object.entries(form).filter(([, value]) => value !== ''));
    const data = await run(() => api.createTask(input));
    if (data) onCreated(data);
  }

  async function addGoal() {
    const goal = await goalSave.run(() => api.createGoal(goalTitle));
    if (goal) {
      setGoalTitle('');
      setForm((current) => ({ ...current, goalId: goal.id }));
      onSetupChanged();
    }
  }

  return (
    <aside className="card detail" aria-labelledby="tasks-h-form">
      <h2 className="card-title" id="tasks-h-form">
        {t('tasks.create.title')}
      </h2>
      <form className="stack" noValidate onSubmit={(event) => void submit(event)} ref={formRef}>
        {failure ? (
          <Alert
            kind="error"
            title={t('tasks.saveError.title')}
            body={t(failure === 'forbidden' ? 'tasks.create.forbidden' : 'tasks.saveError.body')}
          />
        ) : null}
        <TextField
          id="tasks-title"
          type="text"
          label={t('tasks.create.title.label')}
          autoComplete="off"
          {...bind('title')}
        />
        <TextAreaField
          id="tasks-description"
          label={t('tasks.create.description')}
          hint={t('tasks.create.description.hint')}
          {...bind('description')}
        />
        {setup.goals.length > 0 ? (
          <SelectField id="tasks-goal" label={t('tasks.create.goalId')} {...bind('goalId')}>
            {setup.goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </SelectField>
        ) : (
          <Alert
            kind="info"
            title={t('tasks.create.noGoal.title')}
            body={t(
              setup.permissions.createGoal
                ? 'tasks.create.noGoal.body'
                : 'tasks.create.noGoal.bodyNoRight',
            )}
          />
        )}
        {setup.permissions.createGoal ? (
          <div className="stack">
            <TextField
              id="tasks-new-goal"
              type="text"
              label={t('tasks.goal.new')}
              hint={t('tasks.goal.hint')}
              autoComplete="off"
              value={goalTitle}
              disabled={goalSave.busy}
              error={fieldErrorText(i18n, 'tasks.goal', 'title', goalSave.errors.title)}
              onChange={(event) => setGoalTitle(event.target.value)}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ justifySelf: 'start' }}
              aria-busy={goalSave.busy || undefined}
              onClick={() => void addGoal()}
            >
              <Target className="icon" aria-hidden="true" />
              {t('tasks.goal.create')}
            </button>
          </div>
        ) : null}
        <SelectField id="tasks-type" label={t('tasks.create.typeCode')} {...bind('typeCode')}>
          {setup.types.map((type) => (
            <option key={type.code} value={type.code}>
              {type.name ?? t('tasks.type.general')} · {t(`tasks.rule.${type.rule}`)}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="tasks-unit"
          label={t('tasks.create.orgUnitId')}
          hint={t('tasks.create.orgUnitId.hint')}
          {...bind('orgUnitId')}
        >
          <option value="">{t('tasks.create.wholeCompany')}</option>
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="tasks-assignee"
          label={t('tasks.create.assigneeId')}
          hint={t('tasks.create.assigneeId.hint')}
          {...bind('assigneeId')}
        >
          <option value="">{t('tasks.create.byRule')}</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.displayName}
              {actor.kind === 'agent' ? ` (${t('actor.agent')})` : ''}
            </option>
          ))}
        </SelectField>
        <TextField id="tasks-due" type="date" label={t('tasks.create.dueOn')} {...bind('dueOn')} />
        <div className="detail-actions">
          <button type="submit" className="btn" aria-busy={busy || undefined}>
            <Plus className="icon" aria-hidden="true" />
            {t('tasks.create.submit')}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {t('org.form.cancel')}
          </button>
        </div>
      </form>
    </aside>
  );
}

function PageHead({ sub, children }: { sub: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('tasks.title')}</h1>
        <p className="page-sub">{sub}</p>
      </div>
      {children}
    </div>
  );
}

function SkeletonList() {
  return (
    <ul className="list" aria-busy="true">
      {['70%', '58%', '46%'].map((width) => (
        <li className="list-item" key={width}>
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
  );
}

/** Design "eingang#laedt". */
function LoadingState() {
  const { t } = useI18n();
  return (
    <>
      <PageHead sub={t('tasks.loading')} />
      <div className="inbox-layout">
        <div className="inbox-list">
          <SkeletonList />
        </div>
        <div className="card" aria-busy="true">
          <span className="skeleton" style={{ width: '30%', height: 16 }} />
          <span className="skeleton" style={{ width: '70%', height: 22 }} />
          <span className="skeleton" style={{ width: '100%', height: 150 }} />
          <span className="skeleton" style={{ width: '60%', height: 12 }} />
        </div>
      </div>
    </>
  );
}

export function TasksPage({ viewerId }: { viewerId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { taskId } = useParams();
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [setup, setSetup] = useState<TaskSetupView | null>(null);
  const [creating, setCreating] = useState(false);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(() => {
    setVersion((value) => value + 1);
    announceTasksChanged();
  }, []);

  useEffect(() => {
    let current = true;
    void api.listTasks().then((result) => {
      if (!current) return;
      setList(result.ok ? { status: 'ready', list: result.data } : { status: 'error' });
    });
    return () => {
      current = false;
    };
  }, [version]);

  useEffect(() => {
    void api.getTaskSetup().then((result) => {
      if (result.ok) setSetup(result.data);
    });
  }, [version]);

  useEffect(() => {
    if (!taskId) {
      setDetail(null);
      return;
    }
    let current = true;
    setDetail((state) =>
      state?.status === 'ready' && state.task.id === taskId ? state : { status: 'loading' },
    );
    void api.getTask(taskId).then((result) => {
      if (!current) return;
      setDetail(result.ok ? { status: 'ready', task: result.data } : { status: 'missing' });
    });
    return () => {
      current = false;
    };
  }, [taskId, version]);

  if (list.status === 'loading') return <LoadingState />;
  if (list.status === 'error') {
    return (
      <>
        <PageHead sub={t('tasks.loadError.sub')} />
        <Alert
          kind="error"
          title={t('tasks.loadError.title')}
          body={t('tasks.loadError.body')}
          action={{ label: t('tasks.retry'), onClick: () => setVersion((value) => value + 1) }}
        />
      </>
    );
  }

  const { mine, others } = list.list;
  const sub =
    mine.length === 0
      ? t('tasks.sub.none')
      : t(mine.length === 1 ? 'tasks.sub.one' : 'tasks.sub.other', { count: mine.length });
  const actions = setup?.permissions.createTask ? (
    <div className="page-actions">
      <button
        type="button"
        className="btn"
        onClick={() => {
          setCreating(true);
          if (taskId) navigate('/tasks');
        }}
      >
        <Plus className="icon" aria-hidden="true" />
        {t('tasks.create.title')}
      </button>
    </div>
  ) : null;
  const open = (id: string) => {
    setCreating(false);
    navigate(`/tasks/${id}`);
  };

  if (mine.length === 0 && others.length === 0 && !taskId && !creating) {
    return (
      <>
        <PageHead sub={sub}>{actions}</PageHead>
        <section className="stack">
          <h2 className="list-group-title">{t('tasks.group.mine')}</h2>
          <ul className="list">
            <EmptyItem />
          </ul>
        </section>
      </>
    );
  }

  const focused = Boolean(taskId) || creating;
  let right: ReactNode;
  if (creating && setup) {
    right = (
      <CreateTaskPanel
        setup={setup}
        onSetupChanged={() => setVersion((value) => value + 1)}
        onCancel={() => setCreating(false)}
        onCreated={(task) => {
          setCreating(false);
          refresh();
          navigate(`/tasks/${task.id}`);
        }}
      />
    );
  } else if (taskId && detail?.status === 'ready') {
    right = (
      <TaskDetail
        task={detail.task}
        viewerId={viewerId}
        onChanged={(task) => {
          if (task) setDetail({ status: 'ready', task });
          refresh();
          if (!task) navigate('/tasks');
        }}
      />
    );
  } else if (taskId && detail?.status === 'missing') {
    right = (
      <Alert kind="error" title={t('tasks.notFound.title')} body={t('tasks.notFound.body')} />
    );
  } else if (taskId) {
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
          <ListChecks className="icon icon-lg" aria-hidden="true" />
          <span className="empty-title">{t('tasks.noSelection.title')}</span>
          <span style={{ fontSize: 14 }}>{t('tasks.noSelection.body')}</span>
        </div>
      </section>
    );
  }

  return (
    <>
      <PageHead sub={sub}>{actions}</PageHead>
      {focused ? (
        <Link
          className="btn btn-ghost btn-sm phone-only"
          style={{ justifySelf: 'start', textDecoration: 'none' }}
          to="/tasks"
          onClick={() => setCreating(false)}
        >
          <ArrowLeft className="icon" aria-hidden="true" />
          {t('tasks.back')}
        </Link>
      ) : null}
      <div className="inbox-layout">
        <div className={focused ? 'inbox-list desk-only' : 'inbox-list'}>
          {mine.length > 0 || others.length === 0 ? (
            <TaskGroup
              id="tasks-h-mine"
              title={t('tasks.group.mine')}
              tasks={mine}
              mine
              selectedId={taskId}
              onOpen={open}
            />
          ) : null}
          {others.length > 0 ? (
            <TaskGroup
              id="tasks-h-others"
              title={t('tasks.group.others')}
              tasks={others}
              mine={false}
              selectedId={taskId}
              onOpen={open}
            />
          ) : null}
        </div>
        {right}
      </div>
    </>
  );
}
