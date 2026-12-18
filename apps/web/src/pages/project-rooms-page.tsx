import {
  CircleCheck,
  FileText,
  Folder,
  ListChecks,
  MessageSquare,
  Plus,
  Send,
  TriangleAlert,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  BOARD_COLUMNS,
  type ActorView,
  type BoardCardView,
  type DocumentSummaryView,
  type GoalView,
  type ProjectBoardView,
  type ProjectMessageView,
  type ProjectRoomView,
  type ProjectSummaryView,
  type VentureSummaryView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { textOr } from '../lib/text-or.ts';
import { Alert } from '../components/alert.tsx';
import { ActorAvatar } from '../components/avatar.tsx';
import {
  SelectField,
  TextAreaField,
  TextField,
  useFirstErrorFocus,
} from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { documentStateBadge } from '../lib/documents.ts';
import { mentionParts } from '../lib/projects.ts';
import { useDates } from './tasks-page.tsx';
import { StageMeter } from '../components/stage-meter.tsx';

/**
 * Project rooms (Task_16, screen "projektraum"): the list of visible projects
 * and the room of one project with board, room chat and handoff documents.
 * What may be done comes from the server (`may`); it checks again anyway.
 */

type Load<T> =
  { status: 'loading' } | { status: 'error'; code?: number } | { status: 'ready'; data: T };

/** How often the room asks for new messages while it is open (as the chat, Task_13). */
const POLL_MS = 3000;

function ActorChip({ kind, name }: { kind: 'human' | 'agent'; name: string }) {
  const { t } = useI18n();
  return (
    <span className="actor">
      <ActorAvatar kind={kind} name={name} />
      <span className="actor-name">{name}</span>
      {kind === 'agent' ? (
        <span className="actor-tag" title={t('projects.agent')}>
          {t('projects.agentTag')}
        </span>
      ) : null}
    </span>
  );
}

function RoomSkeleton() {
  return (
    <div className="stack" aria-busy="true">
      <span className="skeleton" style={{ width: 240, height: 24 }} />
      <span className="skeleton" style={{ width: 320, height: 12 }} />
      <div className="board">
        {BOARD_COLUMNS.map((column) => (
          <div className="board-col" key={column}>
            <span className="skeleton" style={{ width: '80%', height: 12 }} />
            <span className="skeleton" style={{ width: '50%', height: 10 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProjectListPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const dates = useDates();
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load<ProjectSummaryView[]>>({ status: 'loading' });
  const [creating, setCreating] = useState(false);
  const [goals, setGoals] = useState<GoalView[]>([]);
  const [actors, setActors] = useState<ActorView[]>([]);
  const [mayCreate, setMayCreate] = useState(false);
  const [form, setForm] = useState({ name: '', objective: '', goalId: '', leadId: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const createRef = useFirstErrorFocus(errors);

  const reload = useCallback(async () => {
    const result = await api.listProjects();
    setLoad(result.ok ? { status: 'ready', data: result.data } : { status: 'error' });
  }, []);

  useEffect(() => {
    void reload();
    void api.getTaskSetup().then((result) => result.ok && setGoals(result.data.goals));
    void api
      .getOwnPermissions()
      .then(
        (result) =>
          result.ok &&
          setMayCreate(result.data.grants.some((grant) => grant.permission === 'project.create')),
      );
    void api.listActors().then((result) => result.ok && setActors(result.data));
  }, [reload]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await api.createProject(form);
    if (result.ok) {
      void navigate(`/project-rooms/${result.data.id}`);
      return;
    }
    const fields = (result.error as { fields?: Record<string, string> }).fields ?? {};
    setErrors(
      Object.fromEntries(
        Object.entries(fields).map(([key, code]) => [
          key,
          textOr(i18n, `field.error.${code}`, code),
        ]),
      ),
    );
  };

  const head = (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('projects.title')}</h1>
        <p className="page-sub">{t('projects.sub')}</p>
      </div>
      {mayCreate && !creating ? (
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => setCreating(true)}>
            <Plus className="icon" aria-hidden="true" />
            {t('projects.new')}
          </button>
        </div>
      ) : null}
    </div>
  );

  const set = (key: keyof typeof form) => (value: string) => setForm({ ...form, [key]: value });
  const createForm = creating ? (
    <form className="card form" onSubmit={(event) => void submit(event)} noValidate ref={createRef}>
      <TextField
        id="project-name"
        label={t('projects.form.name')}
        value={form.name}
        error={errors.name}
        onChange={(event) => set('name')(event.target.value)}
      />
      <TextAreaField
        id="project-objective"
        label={t('projects.form.objective')}
        value={form.objective}
        error={errors.objective}
        onChange={(event) => set('objective')(event.target.value)}
      />
      <SelectField
        id="project-goal"
        label={t('projects.form.goal')}
        value={form.goalId}
        error={errors.goalId}
        onChange={(event) => set('goalId')(event.target.value)}
      >
        <option value="">{t('projects.form.choose')}</option>
        {goals.map((goal) => (
          <option key={goal.id} value={goal.id}>
            {goal.title}
          </option>
        ))}
      </SelectField>
      <SelectField
        id="project-lead"
        label={t('projects.form.lead')}
        value={form.leadId}
        error={errors.leadId}
        onChange={(event) => set('leadId')(event.target.value)}
      >
        <option value="">{t('projects.form.choose')}</option>
        {actors
          .filter((actor) => actor.status === 'active')
          .map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.displayName} · {actor.roleTitle}
            </option>
          ))}
      </SelectField>
      <div className="form-actions">
        <button type="submit" className="btn">
          {t('projects.form.submit')}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setCreating(false)}>
          {t('projects.form.cancel')}
        </button>
      </div>
    </form>
  ) : null;

  if (load.status === 'loading') {
    return (
      <>
        {head}
        <div className="card" aria-busy="true">
          <span className="skeleton" style={{ width: '50%', height: 16 }} />
          <span className="skeleton" style={{ width: '100%', height: 60 }} />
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
          title={t('projects.loadError.title')}
          body={t('projects.loadError.body')}
          action={{ label: t('projects.retry'), onClick: () => void reload() }}
        />
      </>
    );
  }
  return (
    <>
      {head}
      {createForm}
      <section className="card" aria-label={t('projects.title')}>
        <ul className="list">
          {load.data.length === 0 ? (
            <li className="empty">
              <Folder className="icon icon-lg" aria-hidden="true" />
              <span className="empty-title">{t('projects.empty.title')}</span>
              <span style={{ fontSize: 14 }}>{t('projects.empty.body')}</span>
            </li>
          ) : (
            load.data.map((project) => (
              <li key={project.id}>
                <Link className="list-item" to={`/project-rooms/${project.id}`}>
                  <Folder className="icon" aria-hidden="true" />
                  <span className="list-main">
                    <span className="list-title">{project.name}</span>
                    <span className="list-meta">
                      {project.leadName} ·{' '}
                      {t('projects.participantCount', {
                        count: project.participantCount,
                      })}{' '}
                      · {dates.moment(project.createdAt)}
                    </span>
                  </span>
                  {project.participating ? (
                    <span className="badge badge-info">{t('projects.participating')}</span>
                  ) : null}
                </Link>
              </li>
            ))
          )}
        </ul>
      </section>
    </>
  );
}

function BoardCard({ card }: { card: BoardCardView }) {
  const { t } = useI18n();
  return (
    <Link
      to={`/tasks/${card.id}`}
      className="card card-interactive task-card"
      style={{ textDecoration: 'none' }}
    >
      <span className="task-title">{card.title}</span>
      {card.assigneeName && card.assigneeKind ? (
        <ActorChip kind={card.assigneeKind} name={card.assigneeName} />
      ) : null}
      {card.state === 'completed' ? (
        <span className="badge badge-ok">
          <CircleCheck className="icon" aria-hidden="true" />
          {t('projects.board.done')}
        </span>
      ) : null}
    </Link>
  );
}

function Board({ board }: { board: ProjectBoardView }) {
  const { t } = useI18n();
  return (
    <div className="board">
      {BOARD_COLUMNS.map((column) => (
        <section className="board-col" key={column} aria-label={t(`projects.board.${column}`)}>
          <div className="board-col-head">
            <span>{t(`projects.board.${column}`)}</span>
            <span className="count count-neutral">{board.columns[column].length}</span>
          </div>
          {board.columns[column].map((card) => (
            <BoardCard key={card.id} card={card} />
          ))}
        </section>
      ))}
    </div>
  );
}

function Message({ message, names }: { message: ProjectMessageView; names: string[] }) {
  const dates = useDates();
  const { t } = useI18n();
  return (
    <div className={`msg msg-${message.authorKind}`}>
      <ActorAvatar kind={message.authorKind} name={message.authorName} />
      <div className="msg-body">
        <span className="msg-head">
          <span className="actor-name">{message.authorName}</span>
          {message.authorKind === 'agent' ? (
            <span className="actor-tag" title={t('projects.agent')}>
              {t('projects.agentTag')}
            </span>
          ) : null}
          <time className="muted" dateTime={message.createdAt}>
            {dates.time(message.createdAt)}
          </time>
        </span>
        <div className="msg-bubble">
          {mentionParts(message.body, names).map((part, index) =>
            part.mention ? (
              <span className="mention" key={index}>
                {part.text}
              </span>
            ) : (
              <span key={index}>{part.text}</span>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

export function ProjectRoomPage() {
  const { projectId = '' } = useParams();
  const i18n = useI18n();
  const { t } = i18n;
  const dates = useDates();
  const [room, setRoom] = useState<Load<ProjectRoomView>>({ status: 'loading' });
  const [board, setBoard] = useState<Load<ProjectBoardView>>({ status: 'loading' });
  const [messages, setMessages] = useState<ProjectMessageView[]>([]);
  const [documents, setDocuments] = useState<DocumentSummaryView[]>([]);
  const [actors, setActors] = useState<ActorView[]>([]);
  // Task_22: the stage of the venture this project belongs to, if any.
  const [venture, setVenture] = useState<VentureSummaryView | null>(null);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [invitee, setInvitee] = useState('');
  const [taskTitle, setTaskTitle] = useState<string | null>(null);
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskError, setTaskError] = useState<string | null>(null);
  const taskErrors = useMemo(() => (taskError ? { title: taskError } : null), [taskError]);
  const taskRef = useFirstErrorFocus(taskErrors);

  const loadRoom = useCallback(async () => {
    const result = await api.getProject(projectId);
    setRoom(
      result.ok ? { status: 'ready', data: result.data } : { status: 'error', code: result.status },
    );
  }, [projectId]);
  const loadBoard = useCallback(async () => {
    const result = await api.getProjectBoard(projectId);
    setBoard(result.ok ? { status: 'ready', data: result.data } : { status: 'error' });
  }, [projectId]);
  const loadMessages = useCallback(async () => {
    const result = await api.getProjectMessages(projectId);
    if (result.ok) setMessages(result.data);
  }, [projectId]);
  const loadDocuments = useCallback(async () => {
    const result = await api.getProjectDocuments(projectId);
    if (result.ok) setDocuments(result.data);
  }, [projectId]);

  useEffect(() => {
    void loadRoom();
    void loadBoard();
    void loadMessages();
    void loadDocuments();
    void api.listActors().then((result) => result.ok && setActors(result.data));
    void api.getProjectVenture(projectId).then((result) => {
      if (result.ok) setVenture(result.data.venture);
    });
    const timer = window.setInterval(() => void loadMessages(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [loadRoom, loadBoard, loadMessages, loadDocuments, projectId]);

  const names = useMemo(
    () =>
      room.status === 'ready' ? room.data.participants.map((person) => person.displayName) : [],
    [room],
  );

  if (room.status === 'loading') return <RoomSkeleton />;
  if (room.status === 'error') {
    return room.code === 404 ? (
      <Alert kind="info" title={t('projects.notFound.title')} body={t('projects.notFound.body')} />
    ) : (
      <Alert
        kind="error"
        title={t('projects.loadError.title')}
        body={t('projects.loadError.body')}
        action={{ label: t('projects.retry'), onClick: () => void loadRoom() }}
      />
    );
  }
  const project = room.data;
  const isNew = messages.length === 0 && documents.length === 0;

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    const result = await api.postProjectMessage(project.id, draft);
    if (result.ok) {
      setDraft('');
      setSendError(null);
      void loadMessages();
      return;
    }
    setSendError(
      result.error.reason === 'room_reply_limit'
        ? t('projects.chat.limit')
        : t('projects.chat.error'),
    );
  };
  const invite = async () => {
    if (!invitee) return;
    const result = await api.addParticipant(project.id, invitee);
    if (result.ok) {
      setInvitee('');
      setInviting(false);
      void loadRoom();
    }
  };
  const remove = async (actorId: string) => {
    const result = await api.removeParticipant(project.id, actorId);
    if (result.ok) void loadRoom();
  };
  const createTask = async (event: FormEvent) => {
    event.preventDefault();
    const result = await api.createTask({
      title: taskTitle ?? '',
      projectId: project.id,
      ...(taskAssignee ? { assigneeId: taskAssignee } : {}),
    });
    if (result.ok) {
      setTaskTitle(null);
      setTaskAssignee('');
      setTaskError(null);
      void loadBoard();
      return;
    }
    const fields = (result.error as { fields?: Record<string, string> }).fields ?? {};
    const [field, code] = Object.entries(fields)[0] ?? [];
    setTaskError(
      field && code
        ? `${field}: ${textOr(i18n, `field.error.${code}`, code)}`
        : t('projects.chat.error'),
    );
  };
  const outside = actors.filter(
    (actor) =>
      actor.status === 'active' && !project.participants.some((person) => person.id === actor.id),
  );

  return (
    <>
      <div className="room-head">
        <div className="page-head">
          <div className="page-head-text">
            <h1 className="page-title">{project.name}</h1>
            <p className="page-sub">
              {isNew
                ? t('projects.room.subNew', { name: project.createdByName })
                : t('projects.room.sub', {
                    date: dates.moment(project.createdAt),
                    name: project.createdByName,
                    goal: project.objective || project.goalTitle,
                  })}
            </p>
          </div>
          {project.may.manage || project.may.createTask ? (
            <div className="page-actions">
              {project.may.manage ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setInviting(!inviting)}
                >
                  <Users className="icon" aria-hidden="true" />
                  {t('projects.participants')}
                </button>
              ) : null}
              {project.may.createTask ? (
                <button type="button" className="btn" onClick={() => setTaskTitle('')}>
                  <Plus className="icon" aria-hidden="true" />
                  {t('projects.addTask')}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {venture ? <StageMeter venture={venture} /> : null}
        <div className="participants" aria-label={t('projects.participants')}>
          {project.participants.map((person) => (
            <span className="actor" key={person.id}>
              <ActorChip kind={person.kind} name={person.displayName} />
              {person.lead ? <span className="sr-only">{t('projects.lead')}</span> : null}
              {inviting && project.may.manage && !person.lead ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm"
                  aria-label={t('projects.removeParticipant', { name: person.displayName })}
                  onClick={() => void remove(person.id)}
                >
                  <UserMinus className="icon" aria-hidden="true" />
                </button>
              ) : null}
            </span>
          ))}
        </div>
        {inviting && project.may.manage ? (
          <div className="composer">
            <SelectField
              id="room-invitee"
              label={t('projects.addParticipant.choose')}
              value={invitee}
              onChange={(event) => setInvitee(event.target.value)}
            >
              <option value="">{t('projects.form.choose')}</option>
              {outside.map((actor) => (
                <option key={actor.id} value={actor.id}>
                  {actor.displayName} · {actor.roleTitle}
                </option>
              ))}
            </SelectField>
            <button type="button" className="btn" onClick={() => void invite()}>
              {t('projects.addParticipant')}
            </button>
          </div>
        ) : null}
      </div>

      {!project.may.post ? (
        <Alert
          kind="info"
          title={t('projects.readOnly.title')}
          body={t('projects.readOnly.body')}
        />
      ) : null}

      {taskTitle !== null ? (
        <form className="card form" onSubmit={(event) => void createTask(event)} ref={taskRef}>
          <TextField
            id="room-task-title"
            label={t('documents.title')}
            error={taskError ?? undefined}
            value={taskTitle}
            onChange={(event) => setTaskTitle(event.target.value)}
          />
          <SelectField
            id="room-task-assignee"
            label={t('projects.participants')}
            value={taskAssignee}
            onChange={(event) => setTaskAssignee(event.target.value)}
          >
            <option value="">{t('projects.form.choose')}</option>
            {project.participants.map((person) => (
              <option key={person.id} value={person.id}>
                {person.displayName}
              </option>
            ))}
          </SelectField>
          <div className="form-actions">
            <button type="submit" className="btn">
              {t('projects.addTask')}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setTaskTitle(null)}>
              {t('projects.form.cancel')}
            </button>
          </div>
        </form>
      ) : null}

      {board.status === 'ready' &&
      Object.values(board.data.columns).every((cards) => cards.length === 0) ? (
        // Design "projektraum#leer": no board yet, the first steps instead.
        <section className="card" aria-label={t('projects.board')}>
          <div className="empty">
            <ListChecks className="icon icon-lg" aria-hidden="true" />
            <span className="empty-title">{t('projects.board.empty')}</span>
            <span style={{ fontSize: 14 }}>{t('projects.board.empty.body')}</span>
            {project.may.createTask || project.may.manage ? (
              <span
                className="row"
                style={{ justifyContent: 'center', marginTop: 'var(--space-2)' }}
              >
                {project.may.createTask ? (
                  <button type="button" className="btn" onClick={() => setTaskTitle('')}>
                    <Plus className="icon" aria-hidden="true" />
                    {t('projects.addTask')}
                  </button>
                ) : null}
                {project.may.manage ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setInviting(true)}
                  >
                    <UserPlus className="icon" aria-hidden="true" />
                    {t('projects.invite')}
                  </button>
                ) : null}
              </span>
            ) : null}
          </div>
        </section>
      ) : (
        <section className="stack board-section" aria-labelledby="room-h-board">
          <h2 className="section-title" id="room-h-board">
            {t('projects.board')}
          </h2>
          {board.status === 'loading' ? (
            <span className="skeleton" style={{ width: '100%', height: 80 }} />
          ) : board.status === 'error' ? (
            <Alert
              kind="error"
              title={t('projects.board.error.title')}
              body={t('projects.board.error.body')}
              action={{ label: t('projects.retry'), onClick: () => void loadBoard() }}
            />
          ) : (
            <Board board={board.data} />
          )}
        </section>
      )}

      <div className="room-bottom">
        <section
          className={messages.length === 0 ? 'card' : 'card chat-pane room-chat'}
          aria-label={t('projects.chat')}
        >
          {messages.length > 0 ? (
            <div className="chat-pane-head">
              <h2 className="card-title">{t('projects.chat')}</h2>
              <span className="actor-role">{t('projects.chat.visible')}</span>
            </div>
          ) : null}
          {messages.length === 0 ? (
            <div className="empty">
              <MessageSquare className="icon icon-lg" aria-hidden="true" />
              <span className="empty-title">{t('projects.chat.empty.title')}</span>
              <span style={{ fontSize: 14 }}>{t('projects.chat.empty.body')}</span>
            </div>
          ) : (
            <div className="chat-scroll">
              {messages.map((message) => (
                <Message key={message.id} message={message} names={names} />
              ))}
            </div>
          )}
          {sendError ? (
            <p className="field-error" role="alert">
              <TriangleAlert className="icon icon-sm" aria-hidden="true" /> {sendError}
            </p>
          ) : null}
          <form className="chat-compose" onSubmit={(event) => void send(event)}>
            <div className="composer">
              <label className={`control${project.may.post ? '' : ' is-disabled'}`}>
                <input
                  value={draft}
                  disabled={!project.may.post}
                  placeholder={
                    project.may.post ? t('projects.chat.placeholder') : t('projects.chat.noRight')
                  }
                  aria-label={t('projects.chat.message')}
                  onChange={(event) => setDraft(event.target.value)}
                />
              </label>
              <button
                type="submit"
                className="btn btn-icon"
                aria-label={t('projects.chat.send')}
                disabled={!project.may.post}
              >
                <Send className="icon" aria-hidden="true" />
              </button>
            </div>
          </form>
        </section>
        <section className="stack" aria-labelledby="room-h-docs">
          <h2 className="section-title" id="room-h-docs">
            {t('projects.documents')}
          </h2>
          <ul className="list">
            {documents.length === 0 ? (
              <li className="empty">
                <FileText className="icon icon-lg" aria-hidden="true" />
                <span className="empty-title">{t('projects.documents.empty')}</span>
                <span style={{ fontSize: 14 }}>{t('projects.documents.empty.body')}</span>
              </li>
            ) : (
              documents.map((document) => {
                const badge = documentStateBadge(document.state);
                return (
                  <li key={document.id}>
                    <Link className="list-item" to={`/project-rooms/documents/${document.id}`}>
                      <FileText className="icon" aria-hidden="true" />
                      <span className="list-main">
                        <span className="list-title">{document.title}</span>
                        <span className="list-meta">
                          {t('documents.meta', {
                            name: document.createdByName,
                            version: document.currentVersion,
                          })}
                        </span>
                      </span>
                      <span className={`badge badge-${badge.kind}`}>{t(badge.key)}</span>
                    </Link>
                  </li>
                );
              })
            )}
          </ul>
          {project.may.writeDocuments ? (
            <Link
              className="btn btn-secondary btn-sm doc-create"
              to={`/project-rooms/${project.id}/documents/new`}
            >
              <Plus className="icon" aria-hidden="true" />
              {t('projects.documents.new')}
            </Link>
          ) : null}
        </section>
      </div>
    </>
  );
}
