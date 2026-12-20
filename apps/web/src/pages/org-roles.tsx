import { useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { BadgeCheck, Lock, Plus, X } from 'lucide-react';
import {
  ROLE_SCOPE_MODES,
  type ActorView,
  type CommissionPathView,
  type RoleScopeMode,
  type RoleView,
  type RolesView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { SelectField, TextField, useFirstErrorFocus } from '../components/fields.tsx';
import { useI18n, type I18n } from '../i18n/i18n.tsx';
import { plural } from '../lib/org-chart.ts';
import { roleLabelKey } from '../lib/rights.ts';
import type { CanvasExtra } from './org-canvas.tsx';
import { CommissionMarker, commissionArrows, type CommissionDrag } from './org-commissions.tsx';
import { fieldErrorText } from './field-errors.ts';
import { FormPanel, useSave } from './org-forms.tsx';
import {
  MODULE_LANE_HEIGHT,
  MODULE_WIDTH,
  ModuleLane,
  type DragState,
  type ModuleLaneProps,
} from './org-modules.tsx';

/**
 * Task_33: roles as nodes. A lane of role nodes right of the chart; the chosen
 * role shows its positions with dotted lines, its rights in the inspector.
 */

const ROLE_WIDTH = 220;
const ROLE_HEIGHT = 40;
const ROLE_GAP = 10;
const LANE_HEAD = 44;

type T = Pick<I18n, 't' | 'has'>;

export function roleName(i18n: T, role: Pick<RoleView, 'code' | 'name'>): string {
  const label = roleLabelKey(role);
  if ('name' in label) return label.name;
  return i18n.has(label.key) ? i18n.t(label.key) : (role.code ?? '');
}

export function positionsText(i18n: T, count: number): string {
  return i18n.t(`org.count.positions.${plural(count)}`, { count });
}

export interface RoleLaneProps {
  view: RolesView;
  selectedRoleId: string | null;
  onSelect: (roleId: string) => void;
  i18n: T;
  /** Task_34: the column of modules right of the roles, with the access lines. */
  modules?: ModuleLaneProps & {
    drag: DragState | null;
    onStartDrag: (
      roleId: string,
      from: { x: number; y: number },
      worldPoint: (x: number, y: number) => { x: number; y: number },
    ) => void;
    /** The point of a role pressed with the keyboard: the form without a module. */
    onKeyLink: (roleId: string) => void;
  };
  /** Task_36: commission paths as arrows on the left; the left point draws a new one. */
  commissions?: {
    paths: readonly CommissionPathView[];
    drag: CommissionDrag | null;
    onStartDrag: (
      roleId: string,
      from: { x: number; y: number },
      worldPoint: (x: number, y: number) => { x: number; y: number },
    ) => void;
  };
}

/** Space between the role column and the module column (room for the labels). */
const MODULE_LANE_GAP = 140;

/** The lane of role nodes as an extra of the canvas. */
export function roleLane(props: RoleLaneProps): CanvasExtra {
  const { view, i18n } = props;
  const roles = view.roles;
  const modules = props.modules;
  const height = Math.max(
    LANE_HEAD + roles.length * (ROLE_HEIGHT + ROLE_GAP),
    modules ? MODULE_LANE_HEIGHT : 0,
  );
  return {
    width: ROLE_WIDTH + (modules ? MODULE_LANE_GAP + MODULE_WIDTH : 0),
    height,
    render(origin, chart, tools) {
      const selected = roles.find((role) => role.id === props.selectedRoleId);
      const yOf = (index: number) => origin.y + LANE_HEAD + index * (ROLE_HEIGHT + ROLE_GAP);
      // Task_38: every role stands at its stored place, else in the column.
      const boxes = roles.map((role, index) =>
        tools.place(`role:${role.id}`, origin.x, yOf(index)),
      );
      const box = (index: number) => boxes[index]!;
      const selectedIndex = selected ? roles.indexOf(selected) : -1;
      const lines =
        selected && selectedIndex >= 0
          ? selected.memberIds.flatMap((id) => {
              const node = chart.nodes.get(id);
              if (!node) return [];
              const fromX = box(selectedIndex).x;
              const fromY = box(selectedIndex).y + ROLE_HEIGHT / 2;
              const toX = node.x + node.width;
              const toY = node.y + node.height / 2;
              const mid = (fromX + toX) / 2;
              return [
                <path
                  key={id}
                  className="org-roleline"
                  d={`M ${fromX} ${fromY} C ${mid} ${fromY}, ${mid} ${toY}, ${toX} ${toY}`}
                />,
              ];
            })
          : [];
      const commissions = props.commissions;
      const leftPoint = (roleId: string) => {
        const index = roles.findIndex((role) => role.id === roleId);
        return index < 0 ? null : { x: box(index).x, y: box(index).y + ROLE_HEIGHT / 2 };
      };
      const arrows = commissions
        ? commissionArrows(commissions.paths, leftPoint, props.selectedRoleId)
        : [];
      const drawing = commissions?.drag ?? null;
      const anchors = {
        role: (roleId: string) => {
          const index = roles.findIndex((role) => role.id === roleId);
          return index < 0
            ? null
            : { x: box(index).x + ROLE_WIDTH, y: box(index).y + ROLE_HEIGHT / 2 };
        },
      };
      return (
        <>
          {modules ? (
            <ModuleLane
              lane={modules}
              origin={{ x: origin.x + ROLE_WIDTH + MODULE_LANE_GAP, y: origin.y }}
              chart={chart}
              anchors={anchors}
              place={tools.place}
              drag={modules.drag}
            />
          ) : null}
          {arrows.length > 0 || drawing ? (
            <svg
              className="org-commissionlines"
              width={origin.x + ROLE_WIDTH}
              height={Math.max(chart.height, height)}
              aria-hidden="true"
              focusable="false"
            >
              <CommissionMarker />
              {arrows}
              {drawing ? (
                <path
                  className="org-commission is-preview"
                  d={`M ${drawing.from.x} ${drawing.from.y} L ${drawing.to.x} ${drawing.to.y}`}
                />
              ) : null}
            </svg>
          ) : null}
          {lines.length > 0 ? (
            <svg
              className="org-rolelines"
              width={origin.x + ROLE_WIDTH}
              height={Math.max(chart.height, height)}
              aria-hidden="true"
              focusable="false"
            >
              {lines}
            </svg>
          ) : null}
          <div
            className="org-rolelane-head"
            style={{ left: origin.x, top: origin.y, width: ROLE_WIDTH }}
          >
            <span className="org-rolelane-title">{i18n.t('roles.lane')}</span>
          </div>
          {roles.map((role, index) => {
            const name = roleName(i18n, role);
            const count = positionsText(i18n, role.memberIds.length);
            return (
              <button
                key={role.id}
                type="button"
                className={`org-node org-rolecard${role.fixed ? ' is-fixed' : ''}${
                  role.id === props.selectedRoleId ? ' is-selected' : ''
                }${drawing?.over === role.id ? ' is-drop-target' : ''}`}
                data-role-id={role.id}
                data-place={`role:${role.id}`}
                style={{
                  left: box(index).x,
                  top: box(index).y,
                  width: ROLE_WIDTH,
                  height: ROLE_HEIGHT,
                }}
                aria-pressed={role.id === props.selectedRoleId}
                data-role={role.code ?? role.id}
                onClick={() => props.onSelect(role.id)}
              >
                <BadgeCheck className="icon icon-sm" aria-hidden="true" />
                <span className="org-rolecard-name">{name}</span>
                <span className="org-rolecard-count" aria-hidden="true">
                  {role.memberIds.length}
                </span>
                <span className="sr-only">{count}</span>
                {role.fixed ? (
                  <Lock className="icon icon-sm org-rolecard-lock" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
          {commissions && view.mayManage
            ? roles.map((role, index) =>
                role.fixed ? null : (
                  <button
                    key={`commission-${role.id}`}
                    type="button"
                    className="org-node org-port org-port-commission"
                    style={{ left: box(index).x - 6, top: box(index).y + ROLE_HEIGHT / 2 - 6 }}
                    aria-label={i18n.t('commission.port', { role: roleName(i18n, role) })}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      commissions.onStartDrag(
                        role.id,
                        { x: box(index).x, y: box(index).y + ROLE_HEIGHT / 2 },
                        tools.worldPoint,
                      );
                    }}
                    onClick={(event) => {
                      // A key selects the role: its side panel links paths by form.
                      if (event.detail === 0) props.onSelect(role.id);
                    }}
                  />
                ),
              )
            : null}
          {modules && view.mayManage
            ? roles.map((role, index) =>
                role.fixed ? null : (
                  <button
                    key={`port-${role.id}`}
                    type="button"
                    className="org-node org-port org-port-access"
                    style={{
                      left: box(index).x + ROLE_WIDTH - 6,
                      top: box(index).y + ROLE_HEIGHT / 2 - 6,
                    }}
                    aria-label={i18n.t('access.port', { role: roleName(i18n, role) })}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      modules.onStartDrag(
                        role.id,
                        { x: box(index).x + ROLE_WIDTH, y: box(index).y + ROLE_HEIGHT / 2 },
                        tools.worldPoint,
                      );
                    }}
                    onClick={(event) => {
                      // A pointer is handled on release; a key opens the form.
                      if (event.detail === 0) modules.onKeyLink(role.id);
                    }}
                  />
                ),
              )
            : null}
        </>
      );
    },
  };
}

export interface RoleDetailProps {
  role: RoleView;
  view: RolesView;
  actors: readonly ActorView[];
  panelRef: RefObject<HTMLElement | null>;
  onChanged: (view: RolesView) => void;
  onSelectActor: (actorId: string) => void;
  /** Task_36: "Darf beauftragen" and "Zuletzt" (paths and commissions of the role). */
  commissions?: ReactNode;
}

/** Inspector of a role: its rights (add, remove), its positions. */
export function RoleDetail({
  role,
  view,
  actors,
  panelRef,
  onChanged,
  onSelectActor,
  commissions,
}: RoleDetailProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const formRef = useFirstErrorFocus(errors);
  const name = roleName(i18n, role);
  const members = role.memberIds
    .map((id) => actors.find((actor) => actor.id === id))
    .filter((actor): actor is ActorView => !!actor);
  const editable = view.mayManage && !role.fixed;
  const addable = view.addable;
  const [permission, setPermission] = useState('');
  const [scope, setScope] = useState<RoleScopeMode>('own_unit');
  const chosen = addable.includes(permission) ? permission : addable[0];

  const permissionText = (value: string) =>
    i18n.has(`permission.${value}`) ? t(`permission.${value}` as 'permission.audit.read') : value;

  async function change(input: {
    change: 'add' | 'remove';
    permission: string;
    scope: RoleScopeMode;
  }) {
    const next = await run(() => api.changeRole(role.id, input));
    if (next) onChanged(next);
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !chosen) return;
    void change({ change: 'add', permission: chosen, scope });
  }

  return (
    <aside className="card detail" aria-labelledby="org-h-role" ref={panelRef} tabIndex={-1}>
      <div className="detail-head">
        <span className="org-rolecard-avatar" aria-hidden="true">
          <BadgeCheck className="icon" />
        </span>
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="card-title" id="org-h-role">
            {name}
          </h2>
          <span className="actor-role">
            {t('roles.detail.sub', { count: positionsText(i18n, members.length) })}
          </span>
        </div>
      </div>
      {failure ? (
        <Alert
          kind="error"
          title={t('org.saveError.title')}
          body={t(failure === 'forbidden' ? 'roles.detail.denied' : 'org.saveError.body')}
        />
      ) : null}
      {role.isCeo ? (
        <p className="field-hint">
          <Lock className="icon icon-sm" aria-hidden="true" /> {t('roles.detail.ceo')}
        </p>
      ) : role.code === 'none' ? (
        <p className="field-hint">{t('roles.detail.none')}</p>
      ) : (
        <section className="stack" aria-labelledby="org-h-role-rights">
          <h3 className="section-title" id="org-h-role-rights">
            {t('roles.detail.rights')}
          </h3>
          {role.entries.length === 0 ? (
            <p className="muted">{t('roles.detail.empty')}</p>
          ) : (
            <ul className="list org-role-rights">
              {role.entries.map((entry) => (
                <li className="list-item" key={`${entry.permission} ${entry.scope}`}>
                  <span className="list-main">
                    <span className="list-title">{permissionText(entry.permission)}</span>
                    <span className="list-meta">
                      {t(`roles.scope.${entry.scope}`)}
                      {entry.humansOnly ? ` · ${t('roles.humansOnly')}` : ''}
                    </span>
                  </span>
                  {editable ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={t('roles.detail.remove.label', {
                        permission: permissionText(entry.permission),
                      })}
                      disabled={busy}
                      onClick={() =>
                        void change({
                          change: 'remove',
                          permission: entry.permission,
                          scope: entry.scope,
                        })
                      }
                    >
                      <X className="icon" aria-hidden="true" />
                      {t('roles.detail.remove')}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {editable ? (
            <p className="field-hint">
              {t('roles.detail.affects', { count: positionsText(i18n, members.length) })}
            </p>
          ) : null}
        </section>
      )}
      {editable && chosen ? (
        <form className="stack" noValidate onSubmit={add} ref={formRef}>
          <h3 className="section-title">{t('roles.detail.add.title')}</h3>
          <SelectField
            id="role-permission"
            label={t('roles.detail.add.permission')}
            value={chosen}
            disabled={busy}
            error={fieldErrorText(i18n, 'roles.detail.add', 'permission', errors.permission)}
            onChange={(event) => setPermission(event.target.value)}
          >
            {addable.map((value) => (
              <option key={value} value={value}>
                {permissionText(value)}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="role-scope"
            label={t('roles.detail.add.scope')}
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
          <div className="detail-actions">
            <button type="submit" className="btn" aria-busy={busy || undefined}>
              <Plus className="icon" aria-hidden="true" />
              {t('roles.detail.add.submit')}
            </button>
          </div>
        </form>
      ) : !view.mayManage && !role.fixed ? (
        <p className="field-hint">{t('roles.detail.readOnly')}</p>
      ) : null}
      {commissions}
      <section className="stack" aria-labelledby="org-h-role-members">
        <h3 className="section-title" id="org-h-role-members">
          {t('roles.detail.members')}
        </h3>
        {members.length === 0 ? (
          <p className="muted">{t('roles.detail.noMembers')}</p>
        ) : (
          <ul className="list">
            {members.map((actor) => (
              <li className="list-item" key={actor.id}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onSelectActor(actor.id)}
                >
                  {actor.displayName}
                </button>
                <span className="list-meta">{actor.roleTitle}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}

export interface CreateRolePanelProps {
  onCancel: () => void;
  onSaved: (view: RolesView, roleId: string | undefined) => void;
}

/** "Rolle anlegen": a name; rights follow in the inspector of the role. */
export function CreateRolePanel({ onCancel, onSaved }: CreateRolePanelProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const [name, setName] = useState('');
  async function submit() {
    const view = await run(() => api.createRole(name));
    if (!view) return;
    const created = view.roles.find(
      (role) => role.name?.toLowerCase() === name.trim().toLowerCase(),
    );
    onSaved(view, created?.id);
  }
  return (
    <FormPanel
      title={t('roles.create.title')}
      submitLabel={t('roles.create.submit')}
      submitIcon={<Plus className="icon" aria-hidden="true" />}
      busy={busy}
      errors={errors}
      failure={failure}
      onSubmit={() => void submit()}
      onCancel={onCancel}
    >
      <TextField
        id="role-name"
        type="text"
        label={t('roles.create.name')}
        hint={t('roles.create.name.hint')}
        autoComplete="off"
        value={name}
        disabled={busy}
        error={fieldErrorText(i18n, 'roles.create', 'name', errors.name)}
        onChange={(event) => setName(event.target.value)}
      />
    </FormPanel>
  );
}
