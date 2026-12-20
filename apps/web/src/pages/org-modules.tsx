import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BookOpen,
  Cog,
  FileText,
  Info,
  Folder,
  ListChecks,
  Lock,
  Mail,
  MessageSquare,
  Package,
  Star,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  accessGrants,
  levelsOf,
  MODULE_CODES,
  ROLE_SCOPE_MODES,
  type AccessLevel,
  type ActorView,
  type CanvasPoint,
  type ModuleCode,
  type OrgUnitView,
  type RoleScopeMode,
  type RolesView,
  type RoleView,
  type Scope,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { SelectField, TextField } from '../components/fields.tsx';
import { useI18n, type I18n } from '../i18n/i18n.tsx';
import type { ChartLayout } from '../lib/org-layout.ts';
import { moduleViewsOf } from '../lib/org-suggestions.ts';
import {
  accessLines,
  moduleHolders,
  roleAccess,
  specialAccess,
  type AccessSelection,
  type LineLevel,
} from '../lib/module-access.ts';
import { fieldErrorText } from './field-errors.ts';
import { FormPanel, SaveFailure, useSave } from './org-forms.tsx';
import { positionsText, roleName } from './org-roles.tsx';

/**
 * Task_34: modules and data as nodes (design knoten.html#zugriff). A column of
 * module nodes right of the roles; lines from a role (blue) or a person
 * (orange, special right) to a module carry the level. Dragging from the point
 * at the right of a role to a module opens "Zugriff auf <Modul>".
 */

export const MODULE_WIDTH = 240;
export const MODULE_HEIGHT = 52;
export const MODULE_GAP = 10;
const LANE_HEAD = 44;

type T = Pick<I18n, 't' | 'has'>;

export const MODULE_ICONS: Record<ModuleCode, LucideIcon> = {
  chat: MessageSquare,
  tasks: ListChecks,
  inbox: Mail,
  sales: FileText,
  stock: Package,
  ledger: BookOpen,
  machines: Cog,
  projects: Folder,
  personnel: Users,
};

export function moduleName(i18n: T, module: ModuleCode): string {
  return i18n.t(`modules.${module}.name` as 'modules.chat.name');
}

/** Task_35: the chat is the base, the tasks show the open count of the viewer. */
function moduleSub(i18n: T, module: ModuleCode, openTasks: number | null | undefined): string {
  if (module === 'chat') return i18n.t('basechat.sub');
  if (module === 'tasks' && typeof openTasks === 'number')
    return i18n.t('tasknode.open', { count: openTasks });
  return i18n.t(`modules.${module}.sub` as 'modules.chat.sub');
}

export function levelText(i18n: T, level: LineLevel): string {
  return i18n.t(`access.level.${level}` as 'access.level.view');
}

export function moduleY(origin: { y: number }, module: ModuleCode): number {
  return origin.y + LANE_HEAD + MODULE_CODES.indexOf(module) * (MODULE_HEIGHT + MODULE_GAP);
}

export const MODULE_LANE_HEIGHT = LANE_HEAD + MODULE_CODES.length * (MODULE_HEIGHT + MODULE_GAP);

export interface ModuleLaneProps {
  view: RolesView;
  selection: AccessSelection;
  selectedModule: ModuleCode | null;
  showAll: boolean;
  onToggleAll: () => void;
  onSelectModule: (module: ModuleCode) => void;
  /** A line was drawn from a role to a module. */
  onDrop: (roleId: string, module: ModuleCode) => void;
  i18n: T;
  /** Task_35: open tasks of the viewer, shown at the node "Aufgaben". */
  openTasks?: number | null;
}

/** Where the lines start: right edge of a role card or of a position node. */
export interface LineAnchors {
  role: (roleId: string) => { x: number; y: number } | null;
}

export interface DragState {
  roleId: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  over: ModuleCode | null;
}

/** The module column with its head, the lines and the drawn line. */
export function ModuleLane(props: {
  lane: ModuleLaneProps;
  origin: { x: number; y: number };
  chart: ChartLayout;
  anchors: LineAnchors;
  drag: DragState | null;
  /** Task_38: the stored place of a module node, else the one given. */
  place: (key: string, x: number, y: number) => { x: number; y: number };
}) {
  const { lane, origin, chart, anchors, drag } = props;
  const at = (module: ModuleCode) =>
    props.place(`module:${module}`, origin.x, moduleY(origin, module));
  const { i18n, view } = lane;
  // Task_35: the chat is the base chat of every role; its fixed lines are drawn apart.
  const lines = accessLines(view, lane.selection, lane.showAll).filter(
    (line) => line.module !== 'chat',
  );
  const chatEnd = { x: at('chat').x, y: at('chat').y + MODULE_HEIGHT / 2 };
  const baseLines = view.roles.flatMap((role) => {
    const start = anchors.role(role.id);
    if (!start) return [];
    const mid = (start.x + chatEnd.x) / 2;
    return [
      <path
        key={`base-${role.id}`}
        className="org-basechat"
        data-line={`${role.id}>chat`}
        d={`M ${start.x} ${start.y} C ${mid} ${start.y}, ${mid} ${chatEnd.y}, ${chatEnd.x} ${chatEnd.y}`}
      />,
    ];
  });
  const linked = new Set(lines.map((line) => line.module));
  const paths: ReactNode[] = [];
  const labels: ReactNode[] = [];
  lines.forEach((line) => {
    let start: { x: number; y: number } | null = null;
    if (line.from.kind === 'role') start = anchors.role(line.from.id);
    else {
      const node = chart.nodes.get(line.from.id);
      if (node) start = { x: node.x + node.width, y: node.y + node.height / 2 };
    }
    if (!start) return;
    const end = { x: at(line.module).x, y: at(line.module).y + MODULE_HEIGHT / 2 };
    const mid = (start.x + end.x) / 2;
    const special = line.from.kind === 'actor';
    const kind = special ? 'org-special' : `org-access${line.fixed ? ' is-fixed' : ''}`;
    paths.push(
      <path
        key={`${line.from.id}-${line.module}`}
        className={kind}
        data-line={`${line.from.id}>${line.module}`}
        d={`M ${start.x} ${start.y} C ${mid} ${start.y}, ${mid} ${end.y}, ${end.x} ${end.y}`}
      />,
    );
    if (!line.fixed) {
      const text = special ? i18n.t('access.special') : levelText(i18n, line.level);
      const width = text.length * 6 + 12;
      // Labels of lines to the same module stack around its point.
      const same = lines.filter((other) => other.module === line.module && !other.fixed);
      const rank = same.indexOf(line);
      const x = end.x - 24 - width;
      const y = end.y - 8 + (rank - (same.length - 1) / 2) * 18;
      labels.push(
        <g
          key={`label-${line.from.id}-${line.module}`}
          className={special ? 'org-special-label' : 'org-access-label'}
        >
          <rect x={x} y={y} width={width} height={16} rx={4} />
          <text x={x + 6} y={y + 11.5}>
            {text}
          </text>
        </g>,
      );
    }
  });
  const height = Math.max(chart.height, MODULE_LANE_HEIGHT);
  return (
    <>
      <svg
        className="org-accesslines"
        width={origin.x + MODULE_WIDTH}
        height={height}
        aria-hidden="true"
        focusable="false"
      >
        {baseLines}
        {paths}
        {labels}
        {drag ? (
          <path
            className="org-access is-preview"
            d={`M ${drag.from.x} ${drag.from.y} L ${drag.to.x} ${drag.to.y}`}
          />
        ) : null}
      </svg>
      <div
        className="org-rolelane-head"
        style={{ left: origin.x, top: origin.y, width: MODULE_WIDTH }}
      >
        <span className="org-modulelane-title">{i18n.t('modules.lane')}</span>
        <button
          type="button"
          className="btn btn-ghost btn-sm org-access-toggle"
          aria-pressed={lane.showAll}
          onClick={lane.onToggleAll}
        >
          {i18n.t(lane.showAll ? 'access.showSelection' : 'access.showAll')}
        </button>
      </div>
      {MODULE_CODES.map((module) => {
        const Icon = MODULE_ICONS[module];
        const classes = ['org-node', 'org-module'];
        if (module === 'chat') classes.push('is-base');
        else if (linked.has(module)) classes.push('is-linked');
        if (lane.selectedModule === module) classes.push('is-selected');
        if (drag?.over === module) classes.push('is-drop-target');
        return (
          <button
            key={module}
            type="button"
            className={classes.join(' ')}
            data-module={module}
            data-place={`module:${module}`}
            aria-pressed={lane.selectedModule === module}
            style={{
              left: at(module).x,
              top: at(module).y,
              width: MODULE_WIDTH,
              height: MODULE_HEIGHT,
            }}
            onClick={() => lane.onSelectModule(module)}
          >
            <span className="org-port org-port-module" aria-hidden="true" />
            <span className="org-module-icon org-module-icon-sm" aria-hidden="true">
              <Icon className="icon" />
            </span>
            <span className="org-module-text">
              <span className="org-module-title">{moduleName(i18n, module)}</span>
              <span className="org-module-sub">{moduleSub(i18n, module, lane.openTasks)}</span>
            </span>
            {module === 'chat' ? (
              <span className="badge badge-ok org-module-badge">{i18n.t('basechat.badge')}</span>
            ) : null}
          </button>
        );
      })}
    </>
  );
}

/**
 * Drawing a line from a role to a module: pointer down on the role's point,
 * move, release over a module. A click without moving opens the form without a
 * module (the keyboard way).
 */
export function useAccessDrag(onDrop: (roleId: string, module: ModuleCode | null) => void) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const moved = useRef(false);
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;
  const toWorld = useRef<((x: number, y: number) => { x: number; y: number }) | null>(null);

  useEffect(() => {
    if (!drag) return;
    const move = (event: PointerEvent) => {
      moved.current = true;
      const point = toWorld.current!(event.clientX, event.clientY);
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const over = (target?.closest('[data-module]')?.getAttribute('data-module') ??
        null) as ModuleCode | null;
      setDrag((current) => (current ? { ...current, to: point, over } : current));
    };
    const up = (event: PointerEvent) => {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const over = (target?.closest('[data-module]')?.getAttribute('data-module') ??
        null) as ModuleCode | null;
      const roleId = drag.roleId;
      setDrag(null);
      if (over) dropRef.current(roleId, over);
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

export type AccessTarget = { kind: 'role'; roleId: string } | { kind: 'actor'; actorId: string };

export interface AccessPanelProps {
  view: RolesView;
  target: AccessTarget;
  module?: ModuleCode;
  actors: readonly ActorView[];
  units: readonly OrgUnitView[];
  onCancel: () => void;
  onSaved: (view: RolesView, module: ModuleCode) => void;
}

/** "Zugriff auf <Modul>": level, scope, the single rights, the delegation hint. */
export function AccessPanel(props: AccessPanelProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const [module, setModule] = useState<ModuleCode>(props.module ?? 'tasks');
  const role =
    props.target.kind === 'role'
      ? props.view.roles.find((item) => item.id === (props.target as { roleId: string }).roleId)
      : undefined;
  const actor =
    props.target.kind === 'actor'
      ? props.actors.find((item) => item.id === (props.target as { actorId: string }).actorId)
      : undefined;
  const current = role
    ? roleAccess(role, module)
    : specialAccess(props.view.specialGrants[actor?.id ?? ''] ?? [], module);
  const levels = levelsOf(module);
  const initial =
    current.level !== 'none' && current.level !== 'custom' && current.level !== 'all'
      ? current.level
      : 'view';
  const [level, setLevel] = useState<AccessLevel>(initial);
  const chosen = levels.includes(level) ? level : 'view';
  const [scope, setScope] = useState<RoleScopeMode>(
    role && typeof current.scope === 'string' ? current.scope : 'own_unit',
  );
  const unit = actor?.orgUnitId
    ? props.units.find((item) => item.id === actor.orgUnitId)
    : undefined;
  const [actorScope, setActorScope] = useState<'unit' | 'tenant'>(unit ? 'unit' : 'tenant');
  const [reason, setReason] = useState('');
  const permissions = accessGrants(module, chosen);

  const permissionText = (value: string) =>
    i18n.has(`permission.${value}`) ? t(`permission.${value}` as 'permission.audit.read') : value;

  async function submit() {
    const next = role
      ? await run(() => api.setRoleAccess(role.id, { module, level: chosen, scope }))
      : actor
        ? await run(() =>
            api.setActorAccess(actor.id, {
              module,
              level: chosen,
              ...(actorScope === 'unit' && unit
                ? { scopeType: 'org_unit' as const, scopeId: unit.id }
                : { scopeType: 'tenant' as const }),
              ...(reason.trim() ? { reason: reason.trim() } : {}),
            }),
          )
        : undefined;
    if (next) props.onSaved(next, module);
  }

  const who = role
    ? t('access.form.forRole', {
        role: roleName(i18n, role),
        count: positionsText(i18n, role.memberIds.length),
      })
    : t('access.form.forActor', { name: actor?.displayName ?? '' });

  return (
    <FormPanel
      title={t('access.form.title', { module: moduleName(i18n, module) })}
      errors={errors}
      submitLabel={t('access.form.submit')}
      busy={busy}
      failure={failure}
      onSubmit={() => void submit()}
      onCancel={props.onCancel}
    >
      <p className="muted org-access-who">{who}</p>
      {props.module ? null : (
        <SelectField
          id="access-module"
          label={t('access.form.module')}
          value={module}
          disabled={busy}
          onChange={(event) => setModule(event.target.value as ModuleCode)}
        >
          {MODULE_CODES.filter((code) => code !== 'chat').map((code) => (
            <option key={code} value={code}>
              {moduleName(i18n, code)}
            </option>
          ))}
        </SelectField>
      )}
      <fieldset className="field">
        <legend className="field-label">{t('access.form.level')}</legend>
        {levels.map((value) => (
          <label className="check org-access-level" key={value}>
            <input
              type="radio"
              name="access-level"
              value={value}
              checked={chosen === value}
              disabled={busy}
              onChange={() => setLevel(value)}
            />
            {levelText(i18n, value)}{' '}
            <span className="field-hint">
              {t(`modules.${module}.${value}` as 'modules.chat.view')}
            </span>
          </label>
        ))}
        {fieldErrorText(i18n, 'access.form', 'level', errors.level) ? (
          <span className="field-error">
            {fieldErrorText(i18n, 'access.form', 'level', errors.level)}
          </span>
        ) : null}
      </fieldset>
      {role ? (
        <SelectField
          id="access-scope"
          label={t('access.form.scope')}
          value={scope}
          disabled={busy}
          onChange={(event) => setScope(event.target.value as RoleScopeMode)}
        >
          {ROLE_SCOPE_MODES.map((value) => (
            <option key={value} value={value}>
              {t(`roles.scope.${value}`)}
            </option>
          ))}
        </SelectField>
      ) : (
        <SelectField
          id="access-scope"
          label={t('access.form.scope')}
          value={actorScope}
          disabled={busy}
          onChange={(event) => setActorScope(event.target.value as 'unit' | 'tenant')}
        >
          {unit ? <option value="unit">{t('access.form.unit', { unit: unit.name })}</option> : null}
          <option value="tenant">{t('roles.scope.tenant')}</option>
        </SelectField>
      )}
      <details className="org-details">
        <summary>{t('access.form.rights', { count: permissions.length })}</summary>
        <ul className="org-rights">
          {permissions.map((grant) => (
            <li key={grant.permission}>
              {permissionText(grant.permission)}
              {grant.level === 'with_approval' ? ` · ${t('access.withApproval')}` : ''}
            </li>
          ))}
        </ul>
      </details>
      {actor ? (
        <TextField
          id="access-reason"
          label={t('rights.add.reason')}
          value={reason}
          maxLength={200}
          disabled={busy}
          onChange={(event) => setReason(event.target.value)}
        />
      ) : null}
      <p className="hint-line">
        <Info className="icon" aria-hidden="true" />
        <span>{t('access.form.hint')}</span>
      </p>
    </FormPanel>
  );
}

export interface ModuleDetailProps {
  module: ModuleCode;
  view: RolesView;
  actors: readonly ActorView[];
  units: readonly OrgUnitView[];
  panelRef: React.RefObject<HTMLElement | null>;
  onChanged: (view: RolesView) => void;
  onGiveSpecial: (actorId: string) => void;
  onSelectRole: (roleId: string) => void;
  /** Task_35: shown above who has access (the own tasks at the node "Aufgaben"). */
  top?: ReactNode;
}

function scopeText(i18n: T, scope: Scope | RoleScopeMode | null, units: readonly OrgUnitView[]) {
  if (scope === null) return i18n.t('access.scope.mixed');
  if (typeof scope === 'string') return i18n.t(`roles.scope.${scope}`);
  if (scope.type === 'tenant') return i18n.t('roles.scope.tenant');
  const unit = units.find((item) => item.id === scope.id);
  return unit ? i18n.t('access.form.unit', { unit: unit.name }) : i18n.t('access.scope.mixed');
}

/** Inspector of a module: who has access, over a role or by a special right. */
export function ModuleDetail(props: ModuleDetailProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, failure, run } = useSave();
  const holders = moduleHolders(props.view, props.module);
  const Icon = MODULE_ICONS[props.module];
  const roleOf = (id: string) => props.view.roles.find((role) => role.id === id) as RoleView;
  const name = moduleName(i18n, props.module);
  const candidates = props.actors.filter((actor) => actor.status === 'active');
  const [person, setPerson] = useState('');
  const chosen = candidates.some((actor) => actor.id === person) ? person : candidates[0]?.id;

  async function takeRole(roleId: string) {
    const next = await run(() =>
      api.setRoleAccess(roleId, { module: props.module, level: 'none', scope: 'tenant' }),
    );
    if (next) props.onChanged(next);
  }
  async function takeSpecial(actorId: string) {
    const next = await run(() =>
      api.setActorAccess(actorId, { module: props.module, level: 'none', scopeType: 'tenant' }),
    );
    if (next) props.onChanged(next);
  }

  return (
    <aside
      className="card detail"
      aria-labelledby="org-h-module"
      ref={props.panelRef}
      tabIndex={-1}
    >
      <div className="detail-head">
        <span className="org-module-icon" aria-hidden="true">
          <Icon className="icon" />
        </span>
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="card-title" id="org-h-module">
            {name}
          </h2>
          <span className="actor-role">
            {t(`modules.${props.module}.sub` as 'modules.chat.sub')}
          </span>
        </div>
      </div>
      <SaveFailure failure={failure} />
      {props.top}
      <section className="stack" aria-labelledby="org-h-module-roles">
        <h3 className="section-title" id="org-h-module-roles">
          {t('access.detail.roles')}
        </h3>
        <ul className="list org-access-list">
          {holders.roles.map((holder) => {
            const role = roleOf(holder.roleId);
            const label = roleName(i18n, role);
            return (
              <li className="list-item" key={holder.roleId}>
                <span className="list-main">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm org-access-name"
                    onClick={() => props.onSelectRole(holder.roleId)}
                  >
                    {label}
                  </button>
                  <span className="list-meta">
                    {holder.fixed
                      ? t('access.detail.ceo')
                      : `${levelText(i18n, holder.level)} · ${scopeText(i18n, holder.scope, props.units)}`}
                  </span>
                </span>
                {holder.fixed ? (
                  <Lock className="icon icon-sm" aria-label={t('access.detail.fixed')} />
                ) : props.view.mayManage ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={t('access.detail.take.label', { who: label, module: name })}
                    disabled={busy}
                    onClick={() => void takeRole(holder.roleId)}
                  >
                    <X className="icon" aria-hidden="true" />
                    {t('access.detail.take')}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="stack" aria-labelledby="org-h-module-specials">
        <h3 className="section-title org-special-title" id="org-h-module-specials">
          <Star className="icon" aria-hidden="true" />
          {t('access.detail.specials')}
        </h3>
        {holders.specials.length === 0 ? (
          <p className="muted">{t('access.detail.noSpecials')}</p>
        ) : (
          <ul className="list org-access-list">
            {holders.specials.map((holder) => {
              const actor = props.actors.find((item) => item.id === holder.actorId);
              const label = actor?.displayName ?? holder.actorId;
              return (
                <li className="list-item is-special" key={holder.actorId}>
                  <span className="list-main">
                    <span className="list-title">{label}</span>
                    <span className="list-meta">
                      {`${levelText(i18n, holder.level)} · ${scopeText(i18n, holder.scope, props.units)}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={t('access.detail.take.label', { who: label, module: name })}
                    disabled={busy}
                    onClick={() => void takeSpecial(holder.actorId)}
                  >
                    <X className="icon" aria-hidden="true" />
                    {t('access.detail.take')}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {chosen ? (
          <form
            className="org-access-give"
            onSubmit={(event) => {
              event.preventDefault();
              props.onGiveSpecial(chosen);
            }}
          >
            <SelectField
              id="module-special-person"
              label={t('access.detail.givePerson')}
              value={chosen}
              onChange={(event) => setPerson(event.target.value)}
            >
              {candidates.map((actor) => (
                <option key={actor.id} value={actor.id}>
                  {actor.displayName}
                </option>
              ))}
            </SelectField>
            <button type="submit" className="btn btn-secondary">
              {t('access.detail.give')}
            </button>
          </form>
        ) : null}
      </section>
    </aside>
  );
}

/** Task_40: size of a module view next to a person. */
export const VIEW_WIDTH = 176;
export const VIEW_HEIGHT = 44;

/**
 * Task_40: module views hang at a person (each exactly one module, several
 * per person). They are nodes of the arrangement (`view:<actor>.<module>`):
 * a dashed line from the person's right edge, a click opens the access popup
 * of the person for this module. A view of a person not shown is not drawn.
 */
export function ModuleViews(props: {
  positions: ReadonlyMap<string, CanvasPoint>;
  actors: readonly { id: string; displayName: string }[];
  chart: ChartLayout;
  place: (key: string, x: number, y: number) => CanvasPoint;
  onOpen: (actorId: string, module: ModuleCode) => void;
}) {
  const i18n = useI18n();
  const shown = new Set(props.chart.nodes.keys());
  const views = moduleViewsOf(props.positions, shown);
  if (views.length === 0) return null;
  const items = views.map((view) => {
    const at = props.place(view.key, view.x, view.y);
    const person = props.chart.nodes.get(view.actorId)!;
    return { ...view, at, person };
  });
  return (
    <>
      <svg className="org-viewlinks" aria-hidden="true">
        {items.map((item) => (
          <path
            key={item.key}
            className="org-viewlink"
            d={sideLink(
              { x: item.person.x + item.person.width, y: item.person.y + item.person.height / 2 },
              { x: item.at.x, y: item.at.y + VIEW_HEIGHT / 2 },
            )}
          />
        ))}
      </svg>
      {items.map((item) => {
        const Icon = MODULE_ICONS[item.module];
        const name = props.actors.find((actor) => actor.id === item.actorId)?.displayName ?? '';
        return (
          <button
            key={item.key}
            type="button"
            className="org-node org-view"
            data-place={item.key}
            data-view={item.key}
            style={{ left: item.at.x, top: item.at.y, width: VIEW_WIDTH, height: VIEW_HEIGHT }}
            aria-label={i18n.t('canvas.view.label', {
              module: moduleName(i18n, item.module),
              name,
            })}
            onClick={() => props.onOpen(item.actorId, item.module)}
          >
            <span className="org-module-icon org-module-icon-sm" aria-hidden="true">
              <Icon className="icon" />
            </span>
            <span className="org-module-text">
              <span className="org-module-title">{moduleName(i18n, item.module)}</span>
              <span className="org-view-of">{i18n.t('canvas.view.of', { name })}</span>
            </span>
          </button>
        );
      })}
    </>
  );
}

/** Task_40: a soft curve from the right edge of a person to the left edge of a view. */
export function sideLink(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const bend = Math.max(24, Math.abs(to.x - from.x) / 2);
  return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
}
