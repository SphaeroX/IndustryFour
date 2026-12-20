import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { Link } from 'react-router';
import { Flag, Plus, X } from 'lucide-react';
import type {
  ActorView,
  GoalDetailView,
  GoalNodeView,
  GoalsView,
  GoalState,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { SelectField, TextAreaField, TextField } from '../components/fields.tsx';
import { useI18n, type I18n } from '../i18n/i18n.tsx';
import type { CanvasExtra } from './org-canvas.tsx';
import { goalLink } from '../lib/org-layout.ts';
import { fieldErrorText } from './field-errors.ts';
import { FormPanel, SaveFailure, useSave } from './org-forms.tsx';

/**
 * Task_37: company goals as nodes (docs/research/Task_37-ziele.md). The column
 * "Ziele" (left of the chart, `leading` of the canvas) shows the goal tree,
 * sub-goals indented below their goal; "+" right of a goal adds a sub-goal.
 * Lines lead from the selected goal to its responsible positions (or from the
 * goals of a selected position); dragging from the right point of a goal onto
 * a position links it as responsible. The side panel of a
 * goal lists sub-goals, owners, tasks and progress.
 */

export const GOAL_WIDTH = 240;
const GOAL_HEIGHT = 52;
const GOAL_GAP = 10;
const GOAL_INDENT = 20;
/** Without goals the lane only holds its head and a short note. */
const EMPTY_WIDTH = 160;
const LANE_HEAD = 44;

export interface GoalDrag {
  goalId: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** The position under the pointer. */
  over: string | null;
  /** Task_40: the goal under the pointer (the line makes it the parent). */
  overGoal?: string | null;
}

export interface GoalLaneProps {
  view: GoalsView;
  selectedGoalId: string | null;
  /** A selected position: lines from its goals. */
  selectedActorId: string | null;
  i18n: I18n;
  onSelect: (goalId: string) => void;
  onAdd: (parentId: string | null) => void;
  drag: GoalDrag | null;
  onStartDrag: (
    goalId: string,
    from: { x: number; y: number },
    worldPoint: (x: number, y: number) => { x: number; y: number },
  ) => void;
}

export function progressText(i18n: I18n, goal: Pick<GoalNodeView, 'progress'>): string {
  return goal.progress.total === 0
    ? i18n.t('goals.progress.none')
    : i18n.t('goals.progress', { done: goal.progress.done, total: goal.progress.total });
}

/** The short line of a goal node: state or progress, and how many are responsible. */
function laneMeta(i18n: I18n, goal: GoalNodeView): string {
  const parts = [
    goal.state !== 'open'
      ? i18n.t(`goals.state.${goal.state}`)
      : goal.progress.total > 0
        ? i18n.t('goals.progress.short', goal.progress)
        : null,
    goal.ownerIds.length > 0 ? i18n.t('goals.owners.count', { count: goal.ownerIds.length }) : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(' · ') : i18n.t('goals.state.open');
}

/** The column "Ziele" of the canvas. */
export function goalLane(props: GoalLaneProps): CanvasExtra {
  const { view, i18n } = props;
  const goals = view.goals;
  const height = LANE_HEAD + Math.max(goals.length, 1) * (GOAL_HEIGHT + GOAL_GAP);
  const laneWidth = goals.length > 0 ? GOAL_WIDTH : EMPTY_WIDTH;
  return {
    width: laneWidth,
    height,
    render(origin, chart, tools) {
      const yOf = (index: number) => origin.y + LANE_HEAD + index * (GOAL_HEIGHT + GOAL_GAP);
      // Task_38: every goal stands at its stored place, else in the column (indented by depth).
      const boxes = goals.map((goal, index) => {
        const width = GOAL_WIDTH - goal.depth * GOAL_INDENT;
        const at = tools.place(`goal:${goal.id}`, origin.x + goal.depth * GOAL_INDENT, yOf(index));
        return { x: at.x, y: at.y, width, right: at.x + width };
      });
      const boxOf = new Map(goals.map((goal, index) => [goal.id, boxes[index]!]));
      // Lines start at the right edge of a goal (the chart lies right of the lane).
      const lineFrom = (index: number) => ({
        x: boxes[index]!.right,
        y: boxes[index]!.y + GOAL_HEIGHT / 2,
      });
      // Task_38: a sub-goal hangs at its goal by a line.
      const links = goals.flatMap((goal) => {
        const parent = goal.parentId ? boxOf.get(goal.parentId) : undefined;
        const child = boxOf.get(goal.id)!;
        if (!parent) return [];
        return [
          <path
            key={`${goal.parentId}>${goal.id}`}
            className="org-goallink"
            data-line={`${goal.parentId}>${goal.id}`}
            d={goalLink(
              { x: parent.x + 10, y: parent.y + GOAL_HEIGHT },
              { x: child.x, y: child.y + GOAL_HEIGHT / 2 },
            )}
          />,
        ];
      });
      // Lines of the selected goal, or of the goals of the selected position.
      const pairs = goals.flatMap((goal, index) =>
        goal.ownerIds
          .filter(
            (actorId) =>
              goal.id === props.selectedGoalId ||
              (props.selectedGoalId === null && actorId === props.selectedActorId),
          )
          .map((actorId) => ({ goal, index, actorId })),
      );
      const lines = pairs.flatMap(({ goal, index, actorId }) => {
        const node = chart.nodes.get(actorId);
        if (!node) return [];
        const from = lineFrom(index);
        const toX = node.x;
        const toY = node.y + node.height / 2;
        const mid = (from.x + toX) / 2;
        return [
          <path
            key={`${goal.id}>${actorId}`}
            className="org-goalline"
            data-line={`${goal.id}>${actorId}`}
            d={`M ${from.x} ${from.y} C ${mid} ${from.y}, ${mid} ${toY}, ${toX} ${toY}`}
          />,
        ];
      });
      const drawing = props.drag;
      return (
        <>
          {links.length > 0 ? (
            <svg
              className="org-goallinks"
              width={Math.max(chart.width, origin.x + GOAL_WIDTH)}
              height={Math.max(chart.height, height)}
              aria-hidden="true"
              focusable="false"
            >
              {links}
            </svg>
          ) : null}
          {lines.length > 0 || drawing ? (
            <svg
              className="org-goallines"
              width={Math.max(chart.width, origin.x + GOAL_WIDTH)}
              height={Math.max(chart.height, height)}
              aria-hidden="true"
              focusable="false"
            >
              {lines}
              {drawing ? (
                <path
                  className="org-goalline is-preview"
                  d={`M ${drawing.from.x} ${drawing.from.y} L ${drawing.to.x} ${drawing.to.y}`}
                />
              ) : null}
            </svg>
          ) : null}
          <div
            className="org-goallane-head"
            style={{ left: origin.x, top: origin.y, width: laneWidth }}
          >
            <span className="org-goallane-title">{i18n.t('goals.lane')}</span>
            {view.mayCreate ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-icon"
                aria-label={i18n.t('goals.create')}
                onClick={() => props.onAdd(null)}
              >
                <Plus className="icon" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {goals.length === 0 ? (
            <p
              className="org-goal-empty muted"
              style={{ left: origin.x, top: yOf(0), width: laneWidth }}
            >
              {i18n.t('goals.empty')}
            </p>
          ) : null}
          {goals.map((goal, index) => {
            const { x: left, y: top, width } = boxes[index]!;
            return (
              <button
                key={goal.id}
                type="button"
                className={`org-node org-goal is-${goal.state}${
                  goal.id === props.selectedGoalId ? ' is-selected' : ''
                }${props.drag?.overGoal === goal.id ? ' is-drop-target' : ''}`}
                data-goal-id={goal.id}
                data-depth={goal.depth}
                data-place={`goal:${goal.id}`}
                style={{ left, top, width, height: GOAL_HEIGHT }}
                aria-pressed={goal.id === props.selectedGoalId}
                onClick={() => props.onSelect(goal.id)}
              >
                <Flag className="icon icon-sm" aria-hidden="true" />
                <span className="org-goal-text">
                  <span className="org-goal-title">{goal.title}</span>
                  <span className="org-goal-meta">{laneMeta(i18n, goal)}</span>
                </span>
              </button>
            );
          })}
          {view.mayCreate
            ? goals.map((goal, index) =>
                goal.state === 'open' ? (
                  <button
                    key={`add-${goal.id}`}
                    type="button"
                    className="org-node org-goal-add btn btn-ghost btn-sm btn-icon"
                    style={{
                      left: boxes[index]!.right + 12,
                      top: boxes[index]!.y + GOAL_HEIGHT / 2 - 14,
                    }}
                    aria-label={i18n.t('goals.addSub', { goal: goal.title })}
                    onClick={() => props.onAdd(goal.id)}
                  >
                    <Plus className="icon" aria-hidden="true" />
                  </button>
                ) : null,
              )
            : null}
          {view.mayAssign
            ? goals.map((goal, index) =>
                goal.state === 'open' ? (
                  <button
                    key={`port-${goal.id}`}
                    type="button"
                    className="org-node org-port org-port-goal"
                    style={{
                      left: boxes[index]!.right - 6,
                      top: boxes[index]!.y + GOAL_HEIGHT / 2 - 6,
                    }}
                    aria-label={i18n.t('goals.port', { goal: goal.title })}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      props.onStartDrag(goal.id, lineFrom(index), tools.worldPoint);
                    }}
                    onClick={(event) => {
                      // A key selects the goal: its side panel links positions by form.
                      if (event.detail === 0) props.onSelect(goal.id);
                    }}
                  />
                ) : null,
              )
            : null}
        </>
      );
    },
  };
}

/**
 * Drawing a line from a goal to a position: pointer down on the right point of
 * a goal, release over a position (`data-node`). A click without moving selects
 * the goal (the keyboard way: its side panel links by form).
 */
export function useGoalDrag(
  onDrop: (goalId: string, actorId: string | null) => void,
  /** Task_40: the line ended on another goal: it becomes the parent. */
  onGoal?: (goalId: string, parentId: string) => void,
) {
  const [drag, setDrag] = useState<GoalDrag | null>(null);
  const moved = useRef(false);
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;
  const goalRef = useRef(onGoal);
  goalRef.current = onGoal;
  const toWorld = useRef<((x: number, y: number) => { x: number; y: number }) | null>(null);

  useEffect(() => {
    if (!drag) return;
    const overAt = (event: PointerEvent) =>
      document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest('[data-node]')
        ?.getAttribute('data-node') ?? null;
    const goalAt = (event: PointerEvent) => {
      const found = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest('[data-goal-id]')
        ?.getAttribute('data-goal-id');
      return found && found !== drag.goalId && goalRef.current ? found : null;
    };
    const move = (event: PointerEvent) => {
      moved.current = true;
      const point = toWorld.current!(event.clientX, event.clientY);
      const over = overAt(event);
      const overGoal = goalAt(event);
      setDrag((current) => (current ? { ...current, to: point, over, overGoal } : current));
    };
    const up = (event: PointerEvent) => {
      const over = overAt(event);
      const overGoal = goalAt(event);
      const goalId = drag.goalId;
      setDrag(null);
      if (overGoal && moved.current) goalRef.current!(goalId, overGoal);
      else if (over && moved.current) dropRef.current(goalId, over);
      else if (!moved.current) dropRef.current(goalId, null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [drag?.goalId]);

  function start(
    goalId: string,
    from: { x: number; y: number },
    worldPoint: (x: number, y: number) => { x: number; y: number },
  ) {
    moved.current = false;
    toWorld.current = worldPoint;
    setDrag({ goalId, from, to: from, over: null });
  }
  return { drag, start };
}

export interface CreateGoalPanelProps {
  parent: GoalNodeView | null;
  onCancel: () => void;
  onSaved: (view: GoalsView, goalId: string) => void;
}

/** "Ziel anlegen" / "Unterziel zu <Ziel>". */
export function CreateGoalPanel({ parent, onCancel, onSaved }: CreateGoalPanelProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  async function submit() {
    const created = await run(() =>
      api.createSubGoal({
        title: title.trim(),
        ...(parent ? { parentId: parent.id } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
      }),
    );
    if (!created) return;
    const view = await api.getGoals();
    if (view.ok) onSaved(view.data, created.id);
  }
  return (
    <FormPanel
      title={parent ? t('goals.addSub.title', { goal: parent.title }) : t('goals.create')}
      submitLabel={t('goals.create.submit')}
      submitIcon={<Plus className="icon" aria-hidden="true" />}
      busy={busy}
      errors={errors}
      failure={failure}
      onSubmit={() => void submit()}
      onCancel={onCancel}
    >
      <TextField
        id="goal-title"
        type="text"
        label={t('goals.field.title')}
        hint={t('goals.field.title.hint')}
        autoComplete="off"
        value={title}
        disabled={busy}
        error={fieldErrorText(i18n, 'goals', 'title', errors.title)}
        onChange={(event) => setTitle(event.target.value)}
      />
      <TextAreaField
        id="goal-description"
        label={t('goals.field.description')}
        value={description}
        disabled={busy}
        rows={3}
        error={fieldErrorText(i18n, 'goals', 'description', errors.description)}
        onChange={(event) => setDescription(event.target.value)}
      />
    </FormPanel>
  );
}

const STATE_BADGE: Record<GoalState, string> = {
  open: 'badge badge-info',
  achieved: 'badge badge-ok',
  dropped: 'badge',
};

export interface GoalDetailProps {
  goal: GoalNodeView;
  view: GoalsView;
  actors: readonly ActorView[];
  /** Whether the viewer may link this position (`goal.assign` at its place). */
  mayAssignTo: (actor: ActorView) => boolean;
  panelRef: RefObject<HTMLElement | null>;
  onChanged: (view: GoalsView) => void;
  onSelectGoal: (goalId: string) => void;
  onSelectActor: (actorId: string) => void;
  onAddSub: () => void;
}

/** Side panel of a goal: sub-goals, owners, tasks, progress and its state. */
export function GoalDetail(props: GoalDetailProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { goal, view, actors } = props;
  const { busy, errors, failure, run } = useSave();
  const [detail, setDetail] = useState<GoalDetailView | null>(null);
  const [owner, setOwner] = useState('');
  const [confirmDrop, setConfirmDrop] = useState(false);

  useEffect(() => {
    let live = true;
    void api.getGoal(goal.id).then((reply) => {
      if (live && reply.ok) setDetail(reply.data);
    });
    return () => {
      live = false;
    };
  }, [goal.id, goal.progress.done, goal.progress.total]);

  const parent = view.goals.find((item) => item.id === goal.parentId);
  const children = view.goals.filter((item) => item.parentId === goal.id);
  const name = (actorId: string) =>
    actors.find((actor) => actor.id === actorId)?.displayName ?? t('commission.someone');
  const candidates = actors.filter(
    (actor) =>
      actor.status === 'active' && !goal.ownerIds.includes(actor.id) && props.mayAssignTo(actor),
  );
  const chosen = owner || candidates[0]?.id || '';

  async function link(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !chosen) return;
    const next = await run(() => api.assignGoalOwner(goal.id, chosen));
    if (next) {
      setOwner('');
      props.onChanged(next);
    }
  }
  async function unlink(actorId: string) {
    const next = await run(() => api.unassignGoalOwner(goal.id, actorId));
    if (next) props.onChanged(next);
  }
  async function setState(state: GoalState, confirm?: boolean) {
    const open = goal.dependents.openGoals + goal.dependents.openTasks;
    if (state === 'dropped' && open > 0 && !confirm) return setConfirmDrop(true);
    const next = await run(() => api.setGoalState(goal.id, state, confirm));
    setConfirmDrop(false);
    if (next) props.onChanged(next);
  }

  return (
    <aside className="card detail" aria-labelledby="org-h-goal" ref={props.panelRef} tabIndex={-1}>
      <div className="detail-head">
        <span className="org-rolecard-avatar org-goal-avatar" aria-hidden="true">
          <Flag className="icon" />
        </span>
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="card-title" id="org-h-goal">
            {goal.title}
          </h2>
          <span className="actor-role">
            {parent ? t('goals.parent', { goal: parent.title }) : t('goals.top')}
          </span>
        </div>
        <span className={STATE_BADGE[goal.state]}>{t(`goals.state.${goal.state}`)}</span>
      </div>
      <SaveFailure failure={failure} />
      {goal.description ? <p className="org-wrap">{goal.description}</p> : null}
      <div className="meter">
        <div className="meter-head">
          <span className="meter-label">{t('goals.progress.label')}</span>
          <span className="meter-value">{progressText(i18n, goal)}</span>
        </div>
        <div
          className="meter-track"
          role="meter"
          aria-label={t('goals.progress.label')}
          aria-valuemin={0}
          aria-valuemax={Math.max(goal.progress.total, 1)}
          aria-valuenow={goal.progress.done}
          aria-valuetext={progressText(i18n, goal)}
        >
          <span
            className="meter-fill"
            style={{
              width: `${goal.progress.total ? (goal.progress.done / goal.progress.total) * 100 : 0}%`,
            }}
          />
        </div>
      </div>

      <section className="stack" aria-labelledby="org-h-goal-owners">
        <h3 className="section-title" id="org-h-goal-owners">
          {t('goals.owners')}
        </h3>
        {goal.ownerIds.length === 0 ? (
          <p className="muted">{t('goals.owners.none')}</p>
        ) : (
          <ul className="list org-goal-owners">
            {goal.ownerIds.map((actorId) => {
              const actor = actors.find((item) => item.id === actorId);
              return (
                <li className="list-item" key={actorId}>
                  <span className="list-main">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm org-goal-link"
                      onClick={() => props.onSelectActor(actorId)}
                    >
                      {name(actorId)}
                    </button>
                    {actor ? <span className="list-meta">{actor.roleTitle}</span> : null}
                  </span>
                  {actor && props.mayAssignTo(actor) ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={t('goals.owners.remove', { name: name(actorId) })}
                      disabled={busy}
                      onClick={() => void unlink(actorId)}
                    >
                      <X className="icon" aria-hidden="true" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {view.mayAssign && goal.state === 'open' && candidates.length > 0 ? (
          <form className="org-rights-assign" noValidate onSubmit={(event) => void link(event)}>
            <SelectField
              id="goal-owner"
              label={t('goals.owners.link')}
              value={chosen}
              disabled={busy}
              error={fieldErrorText(i18n, 'goals', 'actorId', errors.actorId)}
              onChange={(event) => setOwner(event.target.value)}
            >
              {candidates.map((actor) => (
                <option key={actor.id} value={actor.id}>
                  {actor.displayName}
                </option>
              ))}
            </SelectField>
            <button type="submit" className="btn btn-secondary" aria-busy={busy || undefined}>
              {t('goals.owners.submit')}
            </button>
          </form>
        ) : null}
        {view.mayAssign && goal.state === 'open' ? (
          <p className="field-hint">{t('goals.owners.hint')}</p>
        ) : null}
      </section>

      <section className="stack" aria-labelledby="org-h-goal-children">
        <h3 className="section-title" id="org-h-goal-children">
          {t('goals.children')}
        </h3>
        {children.length === 0 ? (
          <p className="muted">{t('goals.children.none')}</p>
        ) : (
          <ul className="list org-goal-children">
            {children.map((child) => (
              <li className="list-item" key={child.id}>
                <span className="list-main">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm org-goal-link"
                    onClick={() => props.onSelectGoal(child.id)}
                  >
                    {child.title}
                  </button>
                  <span className="list-meta">
                    {child.state === 'open'
                      ? progressText(i18n, child)
                      : t(`goals.state.${child.state}`)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="stack" aria-labelledby="org-h-goal-tasks">
        <h3 className="section-title" id="org-h-goal-tasks">
          {t('goals.tasks')}
        </h3>
        {!detail || detail.tasks.length === 0 ? (
          <p className="muted">{t('goals.tasks.none')}</p>
        ) : (
          <ul className="list org-goal-tasks">
            {detail.tasks.map((task) => (
              <li className="list-item" key={task.id}>
                <span className="list-main">
                  <Link className="list-title" to={`/tasks/${task.id}`}>
                    {task.title}
                  </Link>
                  <span className="list-meta">
                    {t(`tasks.state.${task.state}`)}
                    {task.assignee ? ` · ${task.assignee.displayName}` : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirmDrop ? (
        <div className="alert alert-warning" role="alert">
          <div className="stack" style={{ gap: 'var(--space-2)' }}>
            <strong>{t('goals.drop.confirm.title')}</strong>
            <span>
              {t('goals.drop.confirm.body', {
                goals: goal.dependents.openGoals,
                tasks: goal.dependents.openTasks,
              })}
            </span>
            <div className="row">
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busy}
                onClick={() => void setState('dropped', true)}
              >
                {t('goals.drop.confirm.submit')}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmDrop(false)}
              >
                {t('org.form.cancel')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {view.mayCreate ? (
        <div className="detail-actions">
          {goal.state === 'open' ? (
            <>
              <button type="button" className="btn" onClick={props.onAddSub}>
                <Plus className="icon" aria-hidden="true" />
                {t('goals.addSub.button')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => void setState('achieved')}
              >
                {t('goals.achieve')}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => void setState('dropped')}
              >
                {t('goals.drop')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => void setState('open')}
            >
              {t('goals.reopen')}
            </button>
          )}
        </div>
      ) : null}
    </aside>
  );
}

/** "Verantwortlich für" in the side panel of a position. */
export function GoalDuties(props: {
  view: GoalsView;
  actorId: string;
  onSelectGoal: (goalId: string) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const own = props.view.goals.filter((goal) => goal.ownerIds.includes(props.actorId));
  if (own.length === 0) return null;
  return (
    <section className="stack" aria-labelledby="org-h-goal-duties">
      <h3 className="section-title" id="org-h-goal-duties">
        {t('goals.duties')}
      </h3>
      <ul className="list org-goal-duties">
        {own.map((goal) => (
          <li className="list-item" key={goal.id}>
            <Flag className="icon icon-sm org-goal-duty-icon" aria-hidden="true" />
            <span className="list-main">
              <button
                type="button"
                className="btn btn-ghost btn-sm org-goal-link"
                onClick={() => props.onSelectGoal(goal.id)}
              >
                {goal.title}
              </button>
              <span className="list-meta">
                {goal.state === 'open' ? progressText(i18n, goal) : t(`goals.state.${goal.state}`)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
