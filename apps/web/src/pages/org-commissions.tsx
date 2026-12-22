import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { BadgeCheck, Info, Send, X } from 'lucide-react';
import {
  effectivePaths,
  mayCommission,
  type ActorView,
  type CommissionPathView,
  type CommissionState,
  type CommissionsView,
  type GoalView,
  type RoleView,
  type RolesView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { SelectField, TextField, useFirstErrorFocus } from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { useDateFormats } from '../lib/use-dates.ts';
import { fieldErrorText } from './field-errors.ts';
import { useSave } from './org-forms.tsx';
import { roleName } from './org-roles.tsx';

/**
 * Task_36: commission paths (design knoten.html#beauftragen). Purple arrows on
 * the left of the role column lead from a role to the roles its holders may
 * commission, a loop for "untereinander"; dragging from the left point of a
 * role to another role links a path. The side panel of a role lists its paths
 * ("Darf beauftragen") and the latest commissions ("Zuletzt").
 */

export interface CommissionDrag {
  roleId: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  over: string | null;
}

/** Arrows between the left edges of role cards; `point` gives that edge of a role. */
export function commissionArrows(
  paths: readonly CommissionPathView[],
  point: (roleId: string) => { x: number; y: number } | null,
  selectedRoleId: string | null,
): ReactNode[] {
  const shown = paths.filter(
    (path) => path.fromRoleId !== null && (!selectedRoleId || path.fromRoleId === selectedRoleId),
  );
  return shown.flatMap((path) => {
    const from = point(path.fromRoleId!);
    const to = point(path.toRoleId);
    if (!from || !to) return [];
    const d =
      path.fromRoleId === path.toRoleId
        ? `M ${from.x} ${from.y - 8} C ${from.x - 46} ${from.y - 34}, ${from.x - 46} ${from.y + 34}, ${from.x} ${from.y + 8}`
        : (() => {
            const bulge = Math.min(60, 26 + Math.abs(to.y - from.y) / 8);
            return `M ${from.x} ${from.y} C ${from.x - bulge} ${from.y}, ${to.x - bulge} ${to.y}, ${to.x} ${to.y}`;
          })();
    return [
      <path
        key={path.id}
        className="org-commission"
        data-line={`${path.fromRoleId}>${path.toRoleId}`}
        d={d}
        markerEnd="url(#org-commission-arrow)"
      />,
    ];
  });
}

/** The arrow head of the commission arrows (one marker per svg). */
export function CommissionMarker() {
  return (
    <defs>
      <marker
        id="org-commission-arrow"
        viewBox="0 0 10 10"
        refX="9"
        refY="5"
        markerWidth="7"
        markerHeight="7"
        orient="auto-start-reverse"
      >
        <path className="org-commission-head" d="M0,0 L10,5 L0,10 z" />
      </marker>
    </defs>
  );
}

/**
 * Drawing a path: pointer down on the left point of a role, release over
 * another role (or the same one, "untereinander"). A click without moving
 * selects the role, whose side panel links paths by form (the keyboard way).
 */
export function useCommissionDrag(onDrop: (fromRoleId: string, toRoleId: string | null) => void) {
  const [drag, setDrag] = useState<CommissionDrag | null>(null);
  const moved = useRef(false);
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;
  const toWorld = useRef<((x: number, y: number) => { x: number; y: number }) | null>(null);

  useEffect(() => {
    if (!drag) return;
    const overAt = (event: PointerEvent) =>
      document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest('[data-role-id]')
        ?.getAttribute('data-role-id') ?? null;
    const move = (event: PointerEvent) => {
      moved.current = true;
      const point = toWorld.current!(event.clientX, event.clientY);
      const over = overAt(event);
      setDrag((current) => (current ? { ...current, to: point, over } : current));
    };
    const up = (event: PointerEvent) => {
      const over = overAt(event);
      const roleId = drag.roleId;
      setDrag(null);
      if (over && moved.current) dropRef.current(roleId, over);
      else if (!moved.current) dropRef.current(roleId, null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [drag?.roleId]);

  function start(
    roleId: string,
    from: { x: number; y: number },
    worldPoint: (x: number, y: number) => { x: number; y: number },
  ) {
    moved.current = false;
    toWorld.current = worldPoint;
    setDrag({ roleId, from, to: from, over: null });
  }
  return { drag, start };
}

const STATE_BADGE: Record<CommissionState, string> = {
  offered: 'badge',
  in_progress: 'badge badge-info',
  waiting_approval: 'badge badge-warning',
  done: 'badge badge-ok',
  cancelled: 'badge',
  sent: 'badge',
  answered: 'badge',
};

export interface CommissionSectionProps {
  role: RoleView;
  roles: RolesView;
  actors: readonly ActorView[];
  paths: readonly CommissionPathView[];
  viewer: { id: string; roleId: string | null; isCeo: boolean };
  /** The paths changed (linked or removed here). */
  onPaths: (view: CommissionsView) => void;
}

/** "Darf beauftragen", "Beauftragen" and "Zuletzt" in the side panel of a role. */
export function CommissionSection(props: CommissionSectionProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { role, roles, actors, paths, viewer } = props;
  const { busy, errors, failure, run } = useSave();
  const [view, setView] = useState<CommissionsView | null>(null);
  const [goals, setGoals] = useState<GoalView[]>([]);
  // Until the goals are answered the form has none to send (the select fills late).
  const [goalsAnswered, setGoalsAnswered] = useState(false);
  const [target, setTarget] = useState('');
  const [onlyFor, setOnlyFor] = useState('');
  const [title, setTitle] = useState('');
  const [goalId, setGoalId] = useState('');
  const [given, setGiven] = useState(false);
  const formRef = useFirstErrorFocus(errors);
  const dates = useDateFormats();

  useEffect(() => {
    let live = true;
    void api.getCommissions(role.id).then((reply) => {
      if (live && reply.ok) setView(reply.data);
    });
    return () => {
      live = false;
    };
  }, [role.id, paths]);

  const mayGive = mayCommission(paths, viewer, role.id);
  useEffect(() => {
    if (!mayGive) return;
    let live = true;
    void api.getTaskSetup().then((reply) => {
      if (!live) return;
      if (reply.ok) setGoals(reply.data.goals);
      setGoalsAnswered(true);
    });
    return () => {
      live = false;
    };
  }, [mayGive]);

  const name = (actorId: string | null) =>
    actors.find((actor) => actor.id === actorId)?.displayName ?? t('commission.someone');
  const roleTitle = (roleId: string) => {
    const found = roles.roles.find((item) => item.id === roleId);
    return found ? roleName(i18n, found) : '';
  };
  const holders = (roleId: string) =>
    (roles.roles.find((item) => item.id === roleId)?.memberIds ?? []).map((id) => name(id));
  const members = role.memberIds;
  // Paths of the role itself, and special paths of its holders.
  const own = paths.filter(
    (path) =>
      path.fromRoleId === role.id ||
      (path.fromActorId !== null && members.includes(path.fromActorId)),
  );
  const mayManage = (view?.mayManage ?? false) && !role.fixed;
  const targets = roles.roles.filter((item) => !item.isCeo && item.code !== 'none');
  const chosenTarget = target || targets[0]?.id || '';
  const chosenGoal = goalId || goals[0]?.id || '';

  async function link(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !chosenTarget) return;
    const next = await run(() =>
      api.createCommissionPath({
        ...(onlyFor ? { fromActorId: onlyFor } : { fromRoleId: role.id }),
        toRoleId: chosenTarget,
      }),
    );
    if (next) props.onPaths(next);
  }

  async function remove(pathId: string) {
    const next = await run(() => api.deleteCommissionPath(pathId));
    if (next) props.onPaths(next);
  }

  async function give(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const done = await run(() =>
      api.commissionTask({ toRoleId: role.id, title: title.trim(), goalId: chosenGoal }),
    );
    if (!done) return;
    setTitle('');
    setGiven(true);
    const reply = await api.getCommissions(role.id);
    if (reply.ok) setView(reply.data);
  }

  return (
    <>
      {failure ? (
        <Alert
          kind="error"
          title={t('org.saveError.title')}
          body={t(failure === 'forbidden' ? 'commission.denied' : 'org.saveError.body')}
        />
      ) : null}
      <section className="stack" aria-labelledby="org-h-commission">
        <h3 className="section-title" id="org-h-commission">
          {t('commission.title')}
        </h3>
        {role.isCeo ? (
          <p className="muted">{t('commission.ceo')}</p>
        ) : own.length === 0 ? (
          <p className="muted">{t('commission.none')}</p>
        ) : (
          <ul className="list org-commission-list">
            {own.map((path) => {
              const to = roleTitle(path.toRoleId);
              const who =
                path.toRoleId === role.id && path.fromRoleId === role.id
                  ? t('commission.amongEach')
                  : holders(path.toRoleId).join(', ') || t('commission.nobody');
              return (
                <li className="list-item" key={path.id} data-path={path.id}>
                  <span className="org-module-icon org-module-icon-sm org-role-icon">
                    <BadgeCheck className="icon" aria-hidden="true" />
                  </span>
                  <span className="list-main">
                    <span className="list-title">{to}</span>
                    <span className="list-meta org-wrap">
                      {path.fromActorId
                        ? t('commission.special', { name: name(path.fromActorId) })
                        : who}{' '}
                      · {t('commission.what')}
                    </span>
                  </span>
                  {mayManage ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={t('commission.remove', { role: to })}
                      disabled={busy}
                      onClick={() => void remove(path.id)}
                    >
                      <X className="icon" aria-hidden="true" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {mayManage ? (
          <>
            <p className="hint-line">
              <Info className="icon icon-sm" aria-hidden="true" />
              <span>{t('commission.hint')}</span>
            </p>
            <form className="stack" noValidate onSubmit={link}>
              <SelectField
                id="commission-target"
                label={t('commission.add.target')}
                value={chosenTarget}
                disabled={busy}
                error={fieldErrorText(i18n, 'commission.add', 'toRoleId', errors.toRoleId)}
                onChange={(event) => setTarget(event.target.value)}
              >
                {targets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {roleName(i18n, item)}
                  </option>
                ))}
              </SelectField>
              <SelectField
                id="commission-only"
                label={t('commission.add.onlyFor')}
                value={onlyFor}
                disabled={busy}
                onChange={(event) => setOnlyFor(event.target.value)}
              >
                <option value="">{t('commission.add.allHolders')}</option>
                {members.map((id) => (
                  <option key={id} value={id}>
                    {name(id)}
                  </option>
                ))}
              </SelectField>
              <div className="detail-actions">
                <button type="submit" className="btn btn-secondary">
                  {t('commission.add.submit')}
                </button>
              </div>
            </form>
          </>
        ) : null}
      </section>
      {mayGive && !role.isCeo && role.code !== 'none' ? (
        <form className="stack" noValidate onSubmit={give} ref={formRef}>
          <h3 className="section-title">{t('commission.give.title')}</h3>
          <TextField
            id="commission-title"
            label={t('commission.give.task')}
            value={title}
            disabled={busy}
            error={fieldErrorText(i18n, 'commission.give', 'title', errors.title)}
            onChange={(event) => {
              setTitle(event.target.value);
              setGiven(false);
            }}
          />
          <SelectField
            id="commission-goal"
            label={t('commission.give.goal')}
            value={chosenGoal}
            disabled={busy}
            error={fieldErrorText(i18n, 'commission.give', 'goalId', errors.goalId)}
            onChange={(event) => setGoalId(event.target.value)}
          >
            {goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </SelectField>
          {errors.toRoleId ? (
            <p className="field-error">
              {fieldErrorText(i18n, 'commission.give', 'toRoleId', errors.toRoleId)}
            </p>
          ) : null}
          <div className="detail-actions">
            <button
              type="submit"
              className="btn"
              disabled={!goalsAnswered}
              aria-busy={busy || undefined}
            >
              <Send className="icon" aria-hidden="true" />
              {t('commission.give.submit')}
            </button>
          </div>
          {given ? (
            <p className="field-hint" role="status">
              {t('commission.give.done')}
            </p>
          ) : null}
        </form>
      ) : null}
      <section className="stack" aria-labelledby="org-h-commission-recent">
        <h3 className="section-title" id="org-h-commission-recent">
          {t('commission.recent')}
        </h3>
        {!view || view.recent.length === 0 ? (
          <p className="muted">{t('commission.recent.none')}</p>
        ) : (
          <ul className="list org-commission-recent">
            {view.recent.map((entry) => (
              <li className="list-item" key={`${entry.kind}-${entry.id}`}>
                <span className="list-main">
                  <span className="list-title org-wrap">
                    {entry.title ?? t('commission.message')}
                  </span>
                  <span className="list-meta org-wrap">
                    {name(entry.fromId)} → {name(entry.toId)} · {dates.moment(entry.at)}
                  </span>
                </span>
                <span className={STATE_BADGE[entry.state]}>
                  {t(`commission.state.${entry.state}` as 'commission.state.sent')}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="hint-line">
          <Info className="icon icon-sm" aria-hidden="true" />
          <span>{t('commission.personnel')}</span>
        </p>
      </section>
    </>
  );
}

/** Whether the viewer has any path at all (or is the CEO). */
export function viewerMayCommission(
  paths: readonly CommissionPathView[],
  viewer: { id: string; roleId: string | null; isCeo: boolean },
): boolean {
  return viewer.isCeo || effectivePaths(paths, viewer).length > 0;
}
