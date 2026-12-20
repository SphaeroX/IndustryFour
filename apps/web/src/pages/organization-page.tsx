import {
  ArrowRight,
  Bot,
  CircleDollarSign,
  Factory,
  FileCheck,
  Gauge,
  MailCheck,
  ChevronRight,
  CircleCheck,
  CircleMinus,
  BadgeCheck,
  Star,
  Hourglass,
  Info,
  LibraryBig,
  ListChecks,
  Lock,
  Network,
  Pencil,
  Play,
  Plus,
  Power,
  TriangleAlert,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link, useMatch, useNavigate } from 'react-router';
import {
  formatMicros,
  formatMinorUnits,
  isWithin,
  parseMoneyInput,
  PASSWORD_MIN_LENGTH,
  ROLE_TITLE_SUGGESTIONS,
  roleTemplateNeedsUnit,
  type ActorCostView,
  type GoalsView,
  type AgentCatalogView,
  type AgentDetailView,
  type AgentTemplate,
  type HelperView,
  type HiringView,
  type AgentStateView,
  type OrgChartAgentsView,
  type ActorPermissionsView,
  type ApprovalDetailView,
  type ActorView,
  type OrgChartNodeView,
  type OrgChartView,
  type OrgUnitView,
  type OwnPermissionsView,
  type CommissionPathView,
  type ModuleCode,
  type RolesView,
  type RoleTemplateCode,
  type TenantView,
  type CanvasPoint,
  MODULE_CODES,
  snapToGrid,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { ActorAvatar } from '../components/avatar.tsx';
import { BudgetMeter } from '../components/budget-meter.tsx';
import {
  SelectField,
  TextAreaField,
  TextField,
  useFirstErrorFocus,
} from '../components/fields.tsx';
import { agentBadge, agentInOperation, ownStop, tenantStop } from '../lib/agent-status.ts';
import { useI18n, type I18n } from '../i18n/i18n.tsx';
import {
  countPositions,
  replaceSubtree,
  summaryText,
  type PositionCounts,
} from '../lib/org-chart.ts';
import { OrgCanvas, type MenuRequest } from './org-canvas.tsx';
import { CreateGoalPanel, GoalDetail, GoalDuties, goalLane, useGoalDrag } from './org-goals.tsx';
import { CreateRolePanel, RoleDetail, roleLane, roleName } from './org-roles.tsx';
import { ChatDetail, ChatPanel, OwnTasks } from './org-chat.tsx';
import {
  AccessPanel,
  ModuleDetail,
  moduleName,
  ModuleViews,
  useAccessDrag,
  type AccessTarget,
} from './org-modules.tsx';
import { CommissionSection, useCommissionDrag } from './org-commissions.tsx';
import { FormPanel, useSave } from './org-forms.tsx';
import {
  assignableRoles,
  mayActOn,
  mayOpenRights,
  scopeOfValue,
  scopeText,
  scopeValue,
} from '../lib/rights.ts';
import { useDateFormats } from '../lib/use-dates.ts';
import { useSession } from '../session/session.tsx';
import { useCanvasArrangement } from './org-arrange.tsx';
import { CanvasMenu } from './org-menu.tsx';
import { SettingNodes, SettingsDialog } from './org-settings.tsx';
import { WorkBar } from './org-work.tsx';
import {
  COMPANY_SETTINGS,
  settingKey,
  settingLinks,
  settingOfPath,
  visibleSettings,
  type SettingCode,
} from '../lib/company-settings.ts';
import { moduleViewsOf, nextViewSpot, portSuggestions, viewKey } from '../lib/org-suggestions.ts';
import { canvasMenuEntries, type MenuEntryId, type MenuTarget } from '../lib/canvas-menu.ts';
import { fieldErrorText } from './field-errors.ts';

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready';
      chart: OrgChartView;
      actors: ActorView[];
      own: OwnPermissionsView;
      /** Task_11: costs of the month per actor, only with `cost.read`. */
      costs: ReadonlyMap<string, ActorCostView>;
      /** The month of those costs (YYYY-MM, company time zone). */
      period: string | null;
      /** Task_33: the roles of the company (null: not loaded, the chart shows without). */
      roles: RolesView | null;
      /** Task_35: open tasks of the viewer, shown at the node "Aufgaben". */
      openTasks: number | null;
      /** Task_36: the commission paths of the company. */
      paths: CommissionPathView[];
      /** Task_37: the goal tree (null: not loaded, the chart shows without). */
      goals: GoalsView | null;
    };

/** Side panel next to the chart; without one it shows the selected position. */
type Panel =
  /** Task_32: "+" below a position presets the supervisor. */
  | { kind: 'create'; supervisorId?: string }
  /** B4: opened from a hiring, the unit panel goes back to it with its entries. */
  | { kind: 'unit'; returnTo?: { template: AgentTemplate; draft: HireDraft } }
  | { kind: 'move'; actorId: string }
  | { kind: 'deactivate'; actorId: string }
  | { kind: 'rights'; actorId: string }
  | { kind: 'agent'; actorId: string }
  | { kind: 'catalog' }
  /** Task_40: from the point below a position, the agent reports to it. */
  | { kind: 'hire'; template: AgentTemplate; draft?: HireDraft; supervisorId?: string }
  /** Task_33: a new role. */
  | { kind: 'role-create' }
  /** Task_34: "Zugriff auf <Modul>" for a role or as a special right of one actor. */
  | { kind: 'access'; target: AccessTarget; module?: ModuleCode }
  /** Task_37: a goal, or a sub-goal below `parentId`. */
  | { kind: 'goal-create'; parentId: string | null };

/** Entries of the hiring form, kept while the viewer creates a unit (B4). */
interface HireDraft {
  displayName: string;
  roleTitle: string;
  supervisorId: string;
  orgUnitId: string;
  mission: string;
  budget: string;
  tools: string[];
}

/**
 * Org chart (design "organigramm", states aufbau, aufbau-ohne-recht, aufbau-leer,
 * anlegen, laedt, fehler). Every actor is a position; changes run as actions on
 * the server (Task_05). Budget, status of work and emergency stop of agents
 * follow with the agent runtime (Task_09 and later).
 */
export function OrganizationPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const navigate = useNavigate();
  // Task_42: rendered outside the routes (canvas behind popups): read the address itself.
  const selectedId = useMatch('/organization/:actorId')?.params.actorId;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [panel, setPanel] = useState<Panel | null>(null);
  /** Task_08: the request filed for the last position (shown until the next change). */
  const [requested, setRequested] = useState<ApprovalDetailView | null>(null);
  /** Task_15: the hiring from the catalog filed last (waits for approvals). */
  const [filed, setFiled] = useState<HiringView | null>(null);
  /** B4: a unit just created (it shows in the chart only once a position is in it). */
  const [unitCreated, setUnitCreated] = useState<string | null>(null);
  /** Task_32: the company node is selected (its facts and settings in the inspector). */
  const [companySelected, setCompanySelected] = useState(false);
  /** Task_32: a line was drawn; waits for "Neu unterordnen?". */
  const [pendingMove, setPendingMove] = useState<{ actorId: string; supervisorId: string } | null>(
    null,
  );
  /** Task_33: a role node is selected (its rights and positions in the inspector). */
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  /** Task_34: a module node is selected (who has access in the inspector). */
  const [selectedModule, setSelectedModule] = useState<ModuleCode | null>(null);
  /** Task_35: the chat itself open in the side panel (from the node "Chat"). */
  const [chatOpen, setChatOpen] = useState(false);
  /** Task_37: a goal node is selected (its owners, sub-goals and tasks in the inspector). */
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  /** Task_34: "Alle Zugriffe" instead of only those of the selection. */
  const [showAllAccess, setShowAllAccess] = useState(false);
  const accessDrag = useAccessDrag((roleId, module) => {
    // Task_35: the chat is the base chat of every role, no line is drawn to it.
    if (module === 'chat') return;
    focusPending.current = true;
    setPendingMove(null);
    setPanel({ kind: 'access', target: { kind: 'role', roleId }, ...(module ? { module } : {}) });
  });
  /** Task_36: a commission path drawn from the left point of a role to a role. */
  const commissionDrag = useCommissionDrag((fromRoleId, toRoleId) => {
    focusPending.current = true;
    setPanel(null);
    setSelectedModule(null);
    setSelectedRoleId(fromRoleId);
    if (!toRoleId) return;
    void api.createCommissionPath({ fromRoleId, toRoleId }).then((reply) => {
      if (reply.ok) setPaths(reply.data.paths);
    });
  });
  /** Task_37: a line drawn from a goal to a position links it as responsible. */
  const goalDrag = useGoalDrag(
    (goalId, actorId) => {
      focusPending.current = true;
      setPanel(null);
      selectGoal(goalId);
      if (!actorId) return;
      void api.assignGoalOwner(goalId, actorId).then((reply) => {
        if (reply.ok) setGoals(reply.data);
      });
    },
    (goalId, parentId) => {
      // Task_40: a line from a goal to another goal makes it a sub-goal there.
      setPanel(null);
      void api.moveGoal(goalId, parentId).then((reply) => {
        if (reply.ok) {
          setGoals(reply.data);
          const title = (id: string) =>
            reply.data.goals.find((goal) => goal.id === id)?.title ?? '';
          setNotice({
            kind: 'info',
            text: t('canvas.goal.moved', { goal: title(goalId), parent: title(parentId) }),
          });
        } else {
          const cycle = JSON.stringify(reply.error).includes('creates_cycle');
          setNotice({ kind: 'error', text: t(cycle ? 'canvas.goal.cycle' : 'org.saveError.body') });
        }
      });
    },
  );
  const setGoals = (goals: GoalsView) =>
    setLoad((current) => (current.status === 'ready' ? { ...current, goals } : current));
  const setPaths = (paths: CommissionPathView[]) =>
    setLoad((current) => (current.status === 'ready' ? { ...current, paths } : current));
  const { state: session } = useSession();
  const viewerId = session.status === 'authenticated' ? session.session.actor.id : '';
  /** Task_39: the open context menu of the canvas. */
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  /** Task_40: a line from a position ended on a role: the question before. */
  const [pendingRole, setPendingRole] = useState<{ actorId: string; roleId: string } | null>(null);
  /** Task_41: the setting of the company open over the canvas. */
  const [setting, setSetting] = useState<SettingCode | null>(null);
  /** Task_40: the agent catalog for the suggestions below a position (loaded once asked). */
  const [templates, setTemplates] = useState<AgentTemplate[] | null>(null);
  /** Task_40: a short note over the canvas (a goal moved, a cycle refused). */
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  /** Task_39: where a node created from the menu is placed once it exists. */
  const placeAt = useRef<CanvasPoint | null>(null);
  // Task_42: the node just placed at the click keeps the view of the canvas.
  const [placedNew, setPlacedNew] = useState<string | null>(null);
  // A form closed without a new node (cancelled, or a request for approval) forgets the point.
  useEffect(() => {
    if (panel === null) placeAt.current = null;
  }, [panel]);
  const arrangement = useCanvasArrangement(
    session.status === 'authenticated' ? session.session.tenant.id : '',
    viewerId,
  );
  const detailRef = useRef<HTMLElement>(null);
  const focusPending = useRef(false);

  const reload = useCallback(async () => {
    const [chart, actors, own, roles, summary, commissions, goals] = await Promise.all([
      api.getOrgChart(),
      api.listActors(),
      api.getOwnPermissions(),
      api.getRoles(),
      api.getTaskSummary(),
      api.getCommissions(),
      api.getGoals(),
    ]);
    if (!chart.ok || !actors.ok || !own.ok) return setLoad({ status: 'error' });
    // Budgets are extra: without the right or on a failure the chart shows without them.
    const mayCosts = own.data.grants.some((grant) => grant.permission === 'cost.read');
    const costs = mayCosts ? await api.getCosts() : null;
    setLoad({
      status: 'ready',
      chart: chart.data,
      actors: actors.data,
      own: own.data,
      costs: new Map(
        costs?.ok ? costs.data.actors.map((line) => [line.actorId, line] as const) : [],
      ),
      period: costs?.ok ? costs.data.period : null,
      roles: roles.ok ? roles.data : null,
      openTasks: summary.ok ? summary.data.open : null,
      paths: commissions.ok ? commissions.data.paths : [],
      goals: goals.ok ? goals.data : null,
    });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // After a click on a position its details come into view and get the focus
  // (on a phone they stand below the chart). Only after a click, not on load.
  useEffect(() => {
    const element = detailRef.current;
    if (!focusPending.current || !element) return;
    focusPending.current = false;
    const top = element.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.75) element.scrollIntoView({ block: 'start' });
    element.focus({ preventScroll: true });
  });

  function selectPosition() {
    focusPending.current = true;
    setPanel(null);
    setCompanySelected(false);
    setSelectedRoleId(null);
    setSelectedGoalId(null);
  }

  /** Task_37: a goal node chosen (from the lane, a list or a drawn line). */
  function selectGoal(goalId: string) {
    focusPending.current = true;
    setCompanySelected(false);
    setSelectedRoleId(null);
    setSelectedModule(null);
    setChatOpen(false);
    setSelectedGoalId(goalId);
    if (selectedId) navigate('/organization');
  }

  if (load.status === 'loading') return <LoadingState />;
  if (load.status === 'error') {
    return (
      <>
        <PageHead />
        <Alert
          kind="error"
          title={t('org.error.title')}
          body={t('org.error.body')}
          action={{
            label: t('org.retry'),
            onClick: () => {
              setLoad({ status: 'loading' });
              void reload();
            },
          }}
        />
      </>
    );
  }

  const { chart, actors, own, costs, period, roles } = load;
  const roleOf = new Map(
    (roles?.roles ?? []).flatMap((role) => role.memberIds.map((id) => [id, role] as const)),
  );
  const selectedRole = roles?.roles.find((role) => role.id === selectedRoleId);
  const goalsView = load.goals;
  const selectedGoal = goalsView?.goals.find((goal) => goal.id === selectedGoalId);
  const { permissions } = chart;
  const settingsVisible = visibleSettings(own.grants);
  const withBudget = new Set(
    actors.filter((actor) => costs.get(actor.id)?.budget).map((actor) => actor.id),
  );
  // Task_12: state of the agents, emergency stops and what the viewer may do.
  const agentsView: OrgChartAgentsView = chart.agents ?? {
    states: {},
    stops: [],
    permissions: { stop: false, resume: false, configure: false },
    helpers: {},
  };
  const companyStop = tenantStop(agentsView.stops);
  // The emergency stop shows once an agent can work (has a budget) or something goes on.
  const hasAgents = actors.some(
    (actor) =>
      actor.kind === 'agent' &&
      actor.status === 'active' &&
      agentInOperation(agentsView.states[actor.id]),
  );

  async function stopAgents(
    target: { targetType: 'tenant' } | { targetType: 'agent'; targetId: string },
  ) {
    const result = await api.stopAgents(target);
    if (!result.ok) return setLoad({ status: 'error' });
    await reload();
  }
  async function resumeStop(stopId: string) {
    const result = await api.resumeAgents(stopId);
    if (!result.ok) return setLoad({ status: 'error' });
    await reload();
  }
  const readOnly = !Object.values(permissions).some(Boolean);
  const root = chart.root;
  const empty = !root || root.childCount === 0;

  async function toggle(node: OrgChartNodeView) {
    const open = node.children !== null && !collapsed.has(node.id);
    const next = new Set(collapsed);
    if (open) next.add(node.id);
    else next.delete(node.id);
    if (!open && node.children === null) {
      const branch = await api.getOrgChart(node.id);
      if (!branch.ok || !branch.data.root) return setLoad({ status: 'error' });
      const loaded = branch.data.root;
      setLoad((current) =>
        current.status === 'ready' && current.chart.root
          ? {
              ...current,
              chart: { ...current.chart, root: replaceSubtree(current.chart.root, loaded) },
            }
          : current,
      );
    }
    setCollapsed(next);
  }

  /** After a change: fresh data, the panel closes, the changed position is selected. */
  async function saved(actorId?: string) {
    if (actorId) placeNew(`actor:${actorId}`);
    setPanel(null);
    setUnitCreated(null);
    setCollapsed(new Set());
    await reload();
    if (actorId) navigate(`/organization/${actorId}`);
  }

  /** Task_39: a node created from the menu comes to the point of the click. */
  function placeNew(key: string) {
    const point = placeAt.current;
    placeAt.current = null;
    if (!point) return;
    arrangement.onPlace(key, snapToGrid(point));
    setPlacedNew(key);
  }

  function menuTarget(key: string | null): MenuTarget {
    if (!key) return { kind: 'canvas' };
    if (key === 'company') return { kind: 'company' };
    const [kind, id = ''] = key.split(/:(.*)/s) as [string, string];
    if (kind === 'actor') {
      const actor = actors.find((candidate) => candidate.id === id);
      const active = actor?.status === 'active';
      return {
        kind: 'actor',
        id,
        addBelow: !!actor && active && permissions.createActor,
        move:
          !!actor &&
          active &&
          permissions.moveActor &&
          mayActOn(own, viewerId, 'actor.move', actor, chart.units),
        deactivate:
          !!actor &&
          active &&
          actor.supervisorId !== null &&
          permissions.deactivateActor &&
          mayActOn(own, viewerId, 'actor.deactivate', actor, chart.units),
        rights: !!actor && mayOpenRights(own, viewerId, actor, chart.units),
        view: !!actor && active,
      };
    }
    if (kind === 'view') return { kind: 'view', id, arrange: arrangement.mayArrange };
    if (kind === 'goal') {
      const goal = goalsView?.goals.find((candidate) => candidate.id === id);
      return { kind: 'goal', id, open: goal?.state === 'open' };
    }
    if (kind === 'role') return { kind: 'role', id };
    return { kind: 'module', id };
  }

  const menuRights = {
    createActor: permissions.createActor,
    createOrgUnit: permissions.createOrgUnit,
    manageRoles: !!roles?.mayManage,
    createGoal: !!goalsView?.mayCreate,
  };

  function menuTitle(target: MenuTarget): string | null {
    switch (target.kind) {
      case 'company':
        return session.status === 'authenticated' ? session.session.tenant.name : null;
      case 'actor':
        return actors.find((actor) => actor.id === target.id)?.displayName ?? null;
      case 'goal':
        return goalsView?.goals.find((goal) => goal.id === target.id)?.title ?? null;
      case 'role': {
        const role = roles?.roles.find((candidate) => candidate.id === target.id);
        return role ? roleName(i18n, role) : null;
      }
      case 'module':
        return moduleName(i18n, target.id as ModuleCode);
      case 'view': {
        const [actorId = '', module = ''] = target.id.split('.');
        const actor = actors.find((candidate) => candidate.id === actorId);
        return t('canvas.view.label', {
          module: moduleName(i18n, module as ModuleCode),
          name: actor?.displayName ?? '',
        });
      }
      default:
        return null;
    }
  }

  /** Task_39: the menu of a node or of the empty canvas. */
  function openNodeMenu(request: MenuRequest) {
    // Task_41: a setting on the canvas: open it or take it away.
    if (request.key?.startsWith('setting:')) {
      const code = request.key.slice('setting:'.length) as SettingCode;
      const key = request.key;
      setMenu({
        at: request.at,
        title: t(`org.company.${code}` as 'org.company.models'),
        entries: [
          { id: 'open', label: t('canvas.menu.open') },
          { id: 'remove', label: t('canvas.menu.fromCanvas') },
        ],
        onChoose: (id) => {
          setMenu(null);
          if (id === 'open') setSetting(code);
          else arrangement.remove(key);
        },
      });
      return;
    }
    const target = menuTarget(request.key);
    if (target.kind === 'company') {
      // Task_41: the company also brings its settings to the canvas.
      const onCanvas = new Set(arrangement.positions.keys());
      const extra = settingsVisible
        .filter((code) => !onCanvas.has(settingKey(code)))
        .map((code) => ({
          id: `setting:${code}`,
          label: t('canvas.menu.toCanvas', {
            name: t(`org.company.${code}` as 'org.company.models'),
          }),
        }));
      setMenu({
        at: request.at,
        ...(request.above ? { above: true } : {}),
        title: menuTitle(target) ?? t('canvas.menu.title'),
        entries: [{ id: 'open', label: t('canvas.menu.open') }, ...extra],
        onChoose: (id) => {
          if (!id.startsWith('setting:')) return chooseMenu(id as MenuEntryId, request, target);
          setMenu(null);
          const code = id.slice('setting:'.length) as SettingCode;
          const company = document.querySelector<HTMLElement>('[data-place="company"]');
          const x =
            (parseFloat(company?.style.left ?? '0') || 0) + (company?.offsetWidth ?? 0) + 48;
          const y =
            (parseFloat(company?.style.top ?? '0') || 0) +
            COMPANY_SETTINGS.findIndex((entry) => entry.code === code) * 64;
          arrangement.onPlace(settingKey(code), snapToGrid({ x, y }));
        },
      });
      return;
    }
    const entries = canvasMenuEntries(target, menuRights);
    // Nothing to offer (no rights to create here): no menu.
    if (entries.length === 0) return;
    setMenu({
      at: request.at,
      ...(request.above ? { above: true } : {}),
      title:
        target.kind === 'canvas'
          ? t('canvas.menu.title')
          : (menuTitle(target) ?? t('canvas.menu.title')),
      entries: entries.map((entry) => ({
        id: entry.id,
        label: t(`canvas.menu.${entry.id.replace(/-/g, '_')}` as 'canvas.menu.open'),
      })),
      onChoose: (id) => chooseMenu(id as MenuEntryId, request, target),
    });
  }

  /** Task_40: suggestions at the open point below a position. */
  async function openSuggestions(supervisorId: string, request: MenuRequest) {
    const supervisor = actors.find((actor) => actor.id === supervisorId);
    if (!supervisor || !root) return;
    let catalog = templates;
    if (!catalog && permissions.createActor) {
      const reply = await api.getAgentCatalog();
      catalog = reply.ok ? reply.data.templates : [];
      setTemplates(catalog);
    }
    const lang = i18n.language.startsWith('de') ? 'de' : 'en';
    const found = portSuggestions(root, supervisorId, {
      mayMove: (actorId) => {
        const target = actors.find((actor) => actor.id === actorId);
        return (
          !!target &&
          permissions.moveActor &&
          mayActOn(own, viewerId, 'actor.move', target, chart.units)
        );
      },
      templates: (catalog ?? []).map((template) => template.code),
      mayCreate: permissions.createActor,
    });
    const entries = [
      ...(found.newPerson ? [{ id: 'person', label: t('canvas.suggest.person') }] : []),
      ...found.templates.map((code) => ({
        id: `tpl:${code}`,
        label: t('canvas.suggest.template', {
          name: catalog!.find((template) => template.code === code)!.name[lang],
        }),
      })),
      ...found.positions.map((actorId) => ({
        id: `pos:${actorId}`,
        label: t('canvas.suggest.position', {
          name: actors.find((actor) => actor.id === actorId)?.displayName ?? '',
        }),
      })),
    ];
    if (entries.length === 0) return;
    setMenu({
      at: request.at,
      title: t('canvas.suggest.title', { name: supervisor.displayName }),
      entries,
      onChoose: (id) => {
        setMenu(null);
        if (id === 'person') {
          selectPosition();
          navigate(`/organization/${supervisorId}`);
          setPanel({ kind: 'create', supervisorId });
        } else if (id.startsWith('tpl:')) {
          const template = catalog!.find((candidate) => candidate.code === id.slice(4));
          if (template) setPanel({ kind: 'hire', template, supervisorId });
        } else if (id.startsWith('pos:')) {
          setPendingMove({ actorId: id.slice(4), supervisorId });
        }
      },
    });
  }

  /** Task_40: a module view next to a person (in the shared arrangement or the own view). */
  function attachView(actorId: string, module: ModuleCode) {
    const node = document.querySelector<HTMLElement>(`[data-place="actor:${CSS.escape(actorId)}"]`);
    if (!node) return;
    const box = {
      id: actorId,
      x: parseFloat(node.style.left) || 0,
      y: parseFloat(node.style.top) || 0,
      width: node.offsetWidth,
      height: node.offsetHeight,
    };
    const existing = moduleViewsOf(arrangement.positions, new Set([actorId])).length;
    arrangement.onPlace(viewKey(actorId, module), nextViewSpot(box, existing));
  }

  function chooseMenu(entry: MenuEntryId, current: MenuRequest, target: MenuTarget) {
    setMenu(null);
    const create = (next: Panel) => {
      placeAt.current = current.world;
      setCompanySelected(false);
      setSelectedRoleId(null);
      setSelectedGoalId(null);
      if (selectedId) navigate('/organization');
      setPanel(next);
    };
    const onActor = (next: Panel | null) => {
      if (target.kind !== 'actor') return;
      selectPosition();
      navigate(`/organization/${target.id}`);
      if (next) setPanel(next);
    };
    switch (entry) {
      case 'hire-human':
        return create({ kind: 'create' });
      case 'hire-agent':
        return create({ kind: 'catalog' });
      case 'goal':
        return create({ kind: 'goal-create', parentId: null });
      case 'role':
        return create({ kind: 'role-create' });
      case 'unit':
        return create({ kind: 'unit' });
      case 'sub-goal':
        if (target.kind === 'goal') setPanel({ kind: 'goal-create', parentId: target.id });
        return;
      case 'add-below':
        return target.kind === 'actor'
          ? onActor({ kind: 'create', supervisorId: target.id })
          : undefined;
      case 'move':
        return target.kind === 'actor' ? onActor({ kind: 'move', actorId: target.id }) : undefined;
      case 'deactivate':
        return target.kind === 'actor'
          ? onActor({ kind: 'deactivate', actorId: target.id })
          : undefined;
      case 'rights':
        return target.kind === 'actor'
          ? onActor({ kind: 'rights', actorId: target.id })
          : undefined;
      case 'view': {
        if (target.kind !== 'actor') return;
        const actor = actors.find((candidate) => candidate.id === target.id);
        const taken = new Set(
          moduleViewsOf(arrangement.positions, new Set([target.id])).map((view) => view.module),
        );
        setMenu({
          at: current.at,
          title: t('canvas.menu.viewTitle', { name: actor?.displayName ?? '' }),
          entries: MODULE_CODES.filter((module) => !taken.has(module)).map((module) => ({
            id: module,
            label: moduleName(i18n, module),
          })),
          onChoose: (module) => {
            setMenu(null);
            attachView(target.id, module as ModuleCode);
          },
        });
        return;
      }
      case 'access': {
        if (target.kind !== 'view') return;
        const [actorId = '', module = ''] = target.id.split('.');
        setPanel({
          kind: 'access',
          target: { kind: 'actor', actorId },
          module: module as ModuleCode,
        });
        return;
      }
      case 'remove-view':
        if (current.key) arrangement.remove(current.key);
        return;
      case 'open': {
        // The same as a click on the node.
        const node = document.querySelector<HTMLElement>(
          `[data-place="${CSS.escape(current.key ?? '')}"]`,
        );
        const link = node?.matches('button')
          ? node
          : node?.querySelector<HTMLElement>('a.position');
        link?.click();
        return;
      }
    }
  }

  const selected = selectedId ? actors.find((actor) => actor.id === selectedId) : undefined;
  const side = sidePanel();

  return (
    <>
      <PageHead sub={summaryText(t, countPositions(actors))}>
        {permissions.createOrgUnit ||
        permissions.createActor ||
        roles?.mayManage ||
        (agentsView.permissions.stop && hasAgents && !companyStop) ? (
          <div className="page-actions">
            {permissions.createOrgUnit ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPanel({ kind: 'unit' })}
              >
                <Users className="icon" aria-hidden="true" />
                {t('org.action.createUnit')}
              </button>
            ) : null}
            {roles?.mayManage ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSelectedRoleId(null);
                  setCompanySelected(false);
                  setPanel({ kind: 'role-create' });
                  if (selectedId) navigate('/organization');
                }}
              >
                <BadgeCheck className="icon" aria-hidden="true" />
                {t('roles.create')}
              </button>
            ) : null}
            {permissions.createActor ? (
              <button type="button" className="btn" onClick={() => setPanel({ kind: 'create' })}>
                <UserPlus className="icon" aria-hidden="true" />
                {t('org.action.createActor')}
              </button>
            ) : null}
            {agentsView.permissions.stop && hasAgents && !companyStop ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void stopAgents({ targetType: 'tenant' })}
              >
                <Power className="icon" aria-hidden="true" />
                {t('org.agents.stopAll')}
              </button>
            ) : null}
          </div>
        ) : null}
      </PageHead>
      {companyStop ? (
        <Alert
          kind="info"
          title={t('org.agents.stoppedAll.title')}
          body={t('org.agents.stoppedAll.body')}
          {...(agentsView.permissions.resume
            ? {
                action: {
                  label: t('org.agents.resume'),
                  icon: Play,
                  onClick: () => void resumeStop(companyStop.stopId),
                },
              }
            : {})}
        />
      ) : null}
      {readOnly ? (
        <Alert kind="info" title={t('org.readOnly.title')} body={t('org.readOnly.body')} />
      ) : null}
      {requested ? (
        <Alert
          kind="info"
          title={t('org.requested.title')}
          body={t('org.requested.body', {
            name: String(requested.input.displayName ?? ''),
            decider: requested.decider.displayName,
          })}
          action={{
            label: t('approvals.open'),
            icon: ArrowRight,
            onClick: () => navigate(`/approvals/${requested.id}`),
          }}
        />
      ) : null}
      {filed ? (
        <Alert
          kind="info"
          title={t('org.catalog.filed.title')}
          body={t('org.catalog.filed.body', { name: filed.displayName })}
          {...(filed.personnelApprovalId
            ? {
                action: {
                  label: t('approvals.open'),
                  icon: ArrowRight,
                  onClick: () => navigate(`/approvals/${filed.personnelApprovalId}`),
                },
              }
            : {})}
        />
      ) : null}
      {unitCreated ? (
        <Alert
          kind="info"
          title={t('org.unit.created.title', { name: unitCreated })}
          body={t('org.unit.created.body')}
        />
      ) : null}
      {chartView()}
    </>
  );

  function chartView() {
    const mayMoveAny = permissions.moveActor && !readOnly;
    return (
      <div className="org-chart" aria-label={t('org.chart')}>
        {permissions.createActor || mayMoveAny ? (
          <p className="org-hint field-hint">
            <Info className="icon icon-sm" aria-hidden="true" />
            {t('org.hint')}
          </p>
        ) : null}
        {setting ? (
          <SettingsDialog
            code={setting}
            onClose={() => {
              setSetting(null);
              // A setting may have changed what the canvas shows (budgets on the cards).
              void reload();
            }}
          />
        ) : null}
        {notice ? (
          <div
            className={`org-notice is-${notice.kind}`}
            role={notice.kind === 'error' ? 'alert' : 'status'}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-icon"
              aria-label={t('org.inspector.close')}
              onClick={() => setNotice(null)}
            >
              <X className="icon" aria-hidden="true" />
            </button>
          </div>
        ) : null}
        {root ? (
          <OrgCanvas
            root={root}
            collapsed={collapsed}
            selectedId={companySelected ? undefined : selectedId}
            company={{
              name: session.status === 'authenticated' ? session.session.tenant.name : '',
              sub: t('org.company.sub', {
                mode:
                  session.status === 'authenticated'
                    ? t(`org.company.mode.${session.session.tenant.operatingMode}`)
                    : '',
              }),
              meta: t('org.company.meta', { count: countPositions(actors).positions }),
            }}
            onMenu={openNodeMenu}
            {...(permissions.createActor || mayMoveAny
              ? {
                  onPortClick: (actorId: string, request: MenuRequest) =>
                    void openSuggestions(actorId, request),
                }
              : {})}
            {...(own.grants.some((grant) => grant.permission === 'permission.grant')
              ? {
                  onLinkRole: (actorId: string, roleId: string) =>
                    setPendingRole({ actorId, roleId }),
                }
              : {})}
            overlay={(_origin, layout, tools) => (
              <>
                <SettingNodes
                  positions={arrangement.positions}
                  visible={settingsVisible}
                  chart={layout}
                  links={(code) => settingLinks(code, actors, withBudget)}
                  place={tools.place}
                  onOpen={setSetting}
                />
                <ModuleViews
                  positions={arrangement.positions}
                  actors={actors}
                  chart={layout}
                  place={tools.place}
                  onOpen={(actorId, module) =>
                    setPanel({ kind: 'access', target: { kind: 'actor', actorId }, module })
                  }
                />
              </>
            )}
            menu={
              menu ? (
                <CanvasMenu
                  at={menu.at}
                  {...(menu.above ? { above: true } : {})}
                  title={menu.title}
                  entries={menu.entries}
                  onChoose={menu.onChoose}
                  onClose={() => setMenu(null)}
                />
              ) : null
            }
            positions={arrangement.positions}
            onPlace={arrangement.onPlace}
            arrangeTools={arrangement.tools}
            dock={<WorkBar />}
            placedNew={placedNew}
            companySelected={companySelected}
            onSelectCompany={() => {
              setPanel(null);
              setCompanySelected(true);
              setSelectedRoleId(null);
              setSelectedGoalId(null);
              if (selectedId) navigate('/organization');
            }}
            card={(node) => (
              <PositionCard
                actor={node}
                cost={costs.get(node.id)}
                agent={agentsView.states[node.id]}
                helper={agentsView.helpers[node.id]}
                units={chart.units}
                selected={!companySelected && node.id === selectedId}
                alone={node.id === root.id && empty}
                role={roleOf.get(node.id) ? roleName(i18n, roleOf.get(node.id)!) : undefined}
                specials={roles?.specials[node.id] ?? 0}
                onSelect={selectPosition}
              />
            )}
            onToggle={(node) => void toggle(node)}
            mayAdd={permissions.createActor}
            onAdd={(supervisorId) => setPanel({ kind: 'create', supervisorId })}
            ghostUnder={panel?.kind === 'create' ? (panel.supervisorId ?? root.id) : null}
            ghostLabel={t('org.node.ghost')}
            mayMove={
              mayMoveAny
                ? (actorId) => {
                    const target = actors.find((actor) => actor.id === actorId);
                    return (
                      !!target &&
                      target.status === 'active' &&
                      mayActOn(own, viewerId, 'actor.move', target, chart.units)
                    );
                  }
                : null
            }
            onMove={(actorId, supervisorId) => setPendingMove({ actorId, supervisorId })}
            {...(empty && panel?.kind !== 'create' ? { empty: emptyCard() } : {})}
            {...(() => {
              const rolesExtra = roles
                ? roleLane({
                    view: roles,
                    selectedRoleId,
                    i18n,
                    onSelect: (roleId) => {
                      focusPending.current = true;
                      setPanel(null);
                      setCompanySelected(false);
                      setSelectedModule(null);
                      setSelectedGoalId(null);
                      setSelectedRoleId(roleId);
                      if (selectedId) navigate('/organization');
                    },
                    commissions: {
                      paths: load.status === 'ready' ? load.paths : [],
                      drag: commissionDrag.drag,
                      onStartDrag: commissionDrag.start,
                    },
                    modules: {
                      view: roles,
                      selection: {
                        ...(selectedRoleId ? { roleId: selectedRoleId } : {}),
                        ...(selectedId ? { actorId: selectedId } : {}),
                        ...(selectedModule ? { module: selectedModule } : {}),
                      },
                      selectedModule,
                      openTasks: load.status === 'ready' ? load.openTasks : null,
                      showAll: showAllAccess,
                      onToggleAll: () => setShowAllAccess((value) => !value),
                      onSelectModule: (module) => {
                        focusPending.current = true;
                        setPanel(null);
                        setCompanySelected(false);
                        setSelectedRoleId(null);
                        setSelectedGoalId(null);
                        setChatOpen(false);
                        setSelectedModule(module);
                        if (selectedId) navigate('/organization');
                      },
                      onDrop: () => undefined,
                      i18n,
                      drag: accessDrag.drag,
                      onStartDrag: accessDrag.start,
                      onKeyLink: (roleId) => {
                        focusPending.current = true;
                        setPanel({ kind: 'access', target: { kind: 'role', roleId } });
                      },
                    },
                  })
                : null;
              const goals = load.status === 'ready' ? load.goals : null;
              const goalsExtra = goals
                ? goalLane({
                    view: goals,
                    selectedGoalId,
                    selectedActorId: selectedId ?? null,
                    i18n,
                    onSelect: (goalId) => {
                      setPanel(null);
                      selectGoal(goalId);
                    },
                    onAdd: (parentId) => {
                      focusPending.current = true;
                      setCompanySelected(false);
                      setSelectedRoleId(null);
                      setSelectedModule(null);
                      setPanel({ kind: 'goal-create', parentId });
                      if (selectedId) navigate('/organization');
                    },
                    drag: goalDrag.drag,
                    onStartDrag: goalDrag.start,
                  })
                : null;
              return {
                ...(rolesExtra ? { extra: rolesExtra } : {}),
                ...(goalsExtra ? { leading: goalsExtra } : {}),
              };
            })()}
            revealExtra={selectedRoleId ?? selectedModule}
            revealLeading={selectedGoalId}
            inspector={
              pendingMove ? (
                moveConfirm(pendingMove)
              ) : pendingRole ? (
                roleConfirm(pendingRole)
              ) : side ? (
                <>
                  {side}
                  {companySelected || selected || selectedRole || selectedModule || selectedGoal ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm btn-icon org-inspector-close"
                      aria-label={t('org.inspector.close')}
                      onClick={() => {
                        setPanel(null);
                        setCompanySelected(false);
                        setSelectedRoleId(null);
                        setSelectedModule(null);
                        setSelectedGoalId(null);
                        setChatOpen(false);
                        navigate('/organization');
                      }}
                    >
                      <X className="icon" aria-hidden="true" />
                    </button>
                  ) : null}
                </>
              ) : null
            }
          />
        ) : null}
      </div>
    );
  }

  function emptyCard() {
    return (
      <div className="card" style={{ width: '100%' }}>
        <div className="empty">
          <Network className="icon icon-lg" aria-hidden="true" />
          <span className="empty-title">{t('org.empty.title')}</span>
          <span style={{ fontSize: 14 }}>{t('org.empty.body')}</span>
          {permissions.createActor ? (
            <span className="row" style={{ justifyContent: 'center', marginTop: 'var(--space-2)' }}>
              <button type="button" className="btn" onClick={() => setPanel({ kind: 'create' })}>
                <UserPlus className="icon" aria-hidden="true" />
                {t('org.action.createActor')}
              </button>
              {/* Task_16: standard agents from the catalog (Task_15), same right. */}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPanel({ kind: 'catalog' })}
              >
                {t('org.empty.catalog')}
              </button>
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  /** Task_32: confirmation after a drawn line ("Neu unterordnen?"), then actor.move. */
  function moveConfirm(move: { actorId: string; supervisorId: string }) {
    const actor = actors.find((candidate) => candidate.id === move.actorId);
    const supervisor = actors.find((candidate) => candidate.id === move.supervisorId);
    if (!actor || !supervisor) return null;
    return (
      <MoveConfirm
        actor={actor}
        supervisor={supervisor}
        onCancel={() => setPendingMove(null)}
        onSaved={() => {
          setPendingMove(null);
          void saved(actor.id);
        }}
      />
    );
  }

  /** Task_40: "Rolle geben?" after a line from a position ended on a role. */
  function roleConfirm(link: { actorId: string; roleId: string }) {
    const actor = actors.find((candidate) => candidate.id === link.actorId);
    const role = roles?.roles.find((candidate) => candidate.id === link.roleId);
    if (!actor || !role) return null;
    const before = roles?.roles.find((candidate) => candidate.memberIds.includes(actor.id));
    return (
      <RoleConfirm
        actor={actor}
        roleName={roleName(i18n, role)}
        before={before ? roleName(i18n, before) : t('canvas.role.none')}
        roleId={role.id}
        onCancel={() => setPendingRole(null)}
        onSaved={() => {
          setPendingRole(null);
          void reload();
        }}
      />
    );
  }

  function sidePanel(): ReactNode {
    const close = () => setPanel(null);
    if (panel?.kind === 'create') {
      return (
        <CreateActorPanel
          key={panel.supervisorId ?? 'top'}
          actors={actors}
          units={chart.units}
          topId={panel.supervisorId ?? root?.id}
          rolesFor={(orgUnitId) =>
            assignableRoles(own, viewerId, roles?.roles ?? [], orgUnitId, chart.units).map(
              (role) => ({ id: role.id, label: roleName(i18n, role) }),
            )
          }
          onCancel={close}
          onSaved={(id) => void saved(id)}
          onRequested={(approval) => {
            setPanel(null);
            setRequested(approval);
          }}
          onCatalog={() => setPanel({ kind: 'catalog' })}
        />
      );
    }
    if (panel?.kind === 'role-create') {
      return (
        <CreateRolePanel
          onCancel={close}
          onSaved={(view, roleId) => {
            if (roleId) placeNew(`role:${roleId}`);
            setPanel(null);
            setLoad((current) =>
              current.status === 'ready' ? { ...current, roles: view } : current,
            );
            if (roleId) setSelectedRoleId(roleId);
          }}
        />
      );
    }
    if (panel?.kind === 'access' && roles) {
      return (
        <AccessPanel
          key={`${JSON.stringify(panel.target)}-${panel.module ?? ''}`}
          view={roles}
          target={panel.target}
          {...(panel.module ? { module: panel.module } : {})}
          actors={actors}
          units={chart.units}
          onCancel={close}
          onSaved={(view, module) => {
            setPanel(null);
            setLoad((current) =>
              current.status === 'ready' ? { ...current, roles: view } : current,
            );
            // The module shows the access just given.
            focusPending.current = true;
            setSelectedRoleId(null);
            setSelectedModule(module);
            if (selectedId) navigate('/organization');
          }}
        />
      );
    }
    if (panel?.kind === 'goal-create' && goalsView) {
      const parent = goalsView.goals.find((goal) => goal.id === panel.parentId) ?? null;
      return (
        <CreateGoalPanel
          key={panel.parentId ?? 'top'}
          parent={parent}
          onCancel={close}
          onSaved={(view, goalId) => {
            placeNew(`goal:${goalId}`);
            setPanel(null);
            setGoals(view);
            selectGoal(goalId);
          }}
        />
      );
    }
    if (selectedGoal && goalsView && !selectedId) {
      return (
        <GoalDetail
          key={selectedGoal.id}
          goal={selectedGoal}
          view={goalsView}
          actors={actors}
          mayAssignTo={(actor) => mayActOn(own, viewerId, 'goal.assign', actor, chart.units)}
          panelRef={detailRef}
          onChanged={setGoals}
          onSelectGoal={selectGoal}
          onSelectActor={(actorId) => {
            setSelectedGoalId(null);
            focusPending.current = true;
            navigate(`/organization/${actorId}`);
          }}
          onAddSub={() => {
            focusPending.current = true;
            setPanel({ kind: 'goal-create', parentId: selectedGoal.id });
          }}
        />
      );
    }
    if (selectedModule === 'chat' && !selectedId) {
      return chatOpen ? (
        <ChatPanel
          panelRef={detailRef}
          viewer={{
            id: viewerId,
            displayName:
              session.status === 'authenticated' ? session.session.actor.displayName : '',
          }}
          roles={roles}
        />
      ) : (
        <ChatDetail
          panelRef={detailRef}
          onOpen={() => {
            focusPending.current = true;
            setChatOpen(true);
          }}
        />
      );
    }
    if (selectedModule && roles && !selectedId) {
      return (
        <ModuleDetail
          {...(selectedModule === 'tasks' ? { top: <OwnTasks /> } : {})}
          key={selectedModule}
          module={selectedModule}
          view={roles}
          actors={actors}
          units={chart.units}
          panelRef={detailRef}
          onChanged={(view) =>
            setLoad((current) =>
              current.status === 'ready' ? { ...current, roles: view } : current,
            )
          }
          onGiveSpecial={(actorId) =>
            setPanel({
              kind: 'access',
              target: { kind: 'actor', actorId },
              module: selectedModule,
            })
          }
          onSelectRole={(roleId) => {
            setSelectedModule(null);
            setSelectedRoleId(roleId);
          }}
        />
      );
    }
    if (selectedRole && roles && !selectedId) {
      return (
        <RoleDetail
          key={selectedRole.id}
          role={selectedRole}
          view={roles}
          actors={actors}
          panelRef={detailRef}
          onChanged={(view) =>
            setLoad((current) =>
              current.status === 'ready' ? { ...current, roles: view } : current,
            )
          }
          onSelectActor={(actorId) => {
            setSelectedRoleId(null);
            focusPending.current = true;
            navigate(`/organization/${actorId}`);
          }}
          commissions={
            <CommissionSection
              role={selectedRole}
              roles={roles}
              actors={actors}
              paths={load.status === 'ready' ? load.paths : []}
              viewer={{
                id: viewerId,
                roleId: roleOf.get(viewerId)?.id ?? null,
                isCeo: roleOf.get(viewerId)?.isCeo ?? false,
              }}
              onPaths={(view) => setPaths(view.paths)}
            />
          }
        />
      );
    }
    if (panel?.kind === 'catalog') {
      return (
        <CatalogPanel
          onClose={close}
          onChoose={(template) => setPanel({ kind: 'hire', template })}
        />
      );
    }
    if (panel?.kind === 'hire') {
      const viewer = actors.find((actor) => actor.id === viewerId);
      return (
        <HirePanel
          key={panel.template.code}
          template={panel.template}
          draft={panel.draft}
          {...(panel.supervisorId ? { supervisorId: panel.supervisorId } : {})}
          onCreateUnit={(draft) =>
            setPanel({ kind: 'unit', returnTo: { template: panel.template, draft } })
          }
          actors={actors}
          units={chart.units}
          viewer={viewer}
          onCancel={() => setPanel({ kind: 'catalog' })}
          onSaved={(id) => {
            setFiled(null);
            void saved(id);
          }}
          onFiled={(hiring) => {
            setPanel(null);
            setFiled(hiring);
          }}
        />
      );
    }
    if (panel?.kind === 'unit') {
      const back = panel.returnTo;
      return (
        <CreateUnitPanel
          units={chart.units}
          onCancel={back ? () => setPanel({ kind: 'hire', ...back }) : close}
          onSaved={(unit) => {
            if (!back) return void saved().then(() => setUnitCreated(unit.name));
            setUnitCreated(unit.name);
            // Back to the hiring, everything kept, the new unit chosen.
            void reload().then(() =>
              setPanel({
                kind: 'hire',
                template: back.template,
                draft: { ...back.draft, orgUnitId: unit.id },
              }),
            );
          }}
        />
      );
    }
    if (selectedId && !selected) {
      return (
        <aside className="card detail">
          <p className="muted">{t('org.detail.notFound')}</p>
        </aside>
      );
    }
    if (companySelected && session.status === 'authenticated') {
      return (
        <CompanyDetail
          tenant={session.session.tenant}
          top={root}
          counts={countPositions(actors)}
          own={own}
          panelRef={detailRef}
          onOpenSetting={setSetting}
        />
      );
    }
    if (!selected) return null;
    if (panel?.kind === 'move' && panel.actorId === selected.id) {
      return (
        <MovePanel
          actor={selected}
          actors={actors}
          units={chart.units}
          onCancel={close}
          onSaved={() => void saved(selected.id)}
        />
      );
    }
    if (panel?.kind === 'rights' && panel.actorId === selected.id) {
      return (
        <RightsPanel
          actor={selected}
          self={selected.id === viewerId}
          units={chart.units}
          roles={roles?.roles ?? []}
          panelRef={detailRef}
          onClose={close}
          onChanged={() => void reload()}
        />
      );
    }
    if (panel?.kind === 'agent' && panel.actorId === selected.id) {
      return (
        <AgentPanel actor={selected} onCancel={close} onSaved={() => void saved(selected.id)} />
      );
    }
    if (panel?.kind === 'deactivate' && panel.actorId === selected.id) {
      return (
        <DeactivatePanel
          actor={selected}
          actors={actors}
          onCancel={close}
          onSaved={() => void saved()}
        />
      );
    }
    const isTop = selected.supervisorId === null;
    // Only where the viewer's permission covers this position (Task_07).
    const canMove =
      permissions.moveActor &&
      selected.status === 'active' &&
      mayActOn(own, viewerId, 'actor.move', selected, chart.units);
    const canDeactivate =
      permissions.deactivateActor &&
      selected.status === 'active' &&
      !isTop &&
      mayActOn(own, viewerId, 'actor.deactivate', selected, chart.units);
    const positionReadOnly = readOnly || (!canMove && !canDeactivate);
    const canSeeRights = mayOpenRights(own, viewerId, selected, chart.units);
    const rightsButton = canSeeRights ? (
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => setPanel({ kind: 'rights', actorId: selected.id })}
      >
        <ListChecks className="icon" aria-hidden="true" />
        {t('org.detail.rights')}
      </button>
    ) : null;
    return (
      <ActorDetail
        actor={selected}
        cost={costs.get(selected.id)}
        period={period}
        actors={actors}
        units={chart.units}
        panelRef={detailRef}
      >
        {goalsView ? (
          <GoalDuties view={goalsView} actorId={selected.id} onSelectGoal={selectGoal} />
        ) : null}
        {agentsView.helpers[selected.id] ? (
          <HelperFacts helper={agentsView.helpers[selected.id]!} actors={actors} />
        ) : null}
        {selected.kind === 'agent' ? (
          <HelperList creatorId={selected.id} helpers={agentsView.helpers} actors={actors} />
        ) : null}
        {selected.kind === 'agent' &&
        selected.status === 'active' &&
        agentInOperation(agentsView.states[selected.id]) ? (
          <AgentSection
            agentId={selected.id}
            state={agentsView.states[selected.id]}
            mayStop={agentsView.permissions.stop}
            mayConfigure={agentsView.permissions.configure}
            stopId={
              agentsView.permissions.resume
                ? ownStop(agentsView.stops, selected.id)?.stopId
                : undefined
            }
            onStop={() => void stopAgents({ targetType: 'agent', targetId: selected.id })}
            onResume={(stopId) => void resumeStop(stopId)}
            onConfigure={() => setPanel({ kind: 'agent', actorId: selected.id })}
          />
        ) : null}
        {permissions.createActor && selected.status === 'active' ? (
          <div className="detail-actions">
            <button
              type="button"
              className="btn"
              onClick={() => setPanel({ kind: 'create', supervisorId: selected.id })}
            >
              <UserPlus className="icon" aria-hidden="true" />
              {t('org.detail.addBelow')}
            </button>
          </div>
        ) : null}
        {canMove || canDeactivate ? (
          <div className="detail-actions">
            {canMove ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPanel({ kind: 'move', actorId: selected.id })}
              >
                <Network className="icon" aria-hidden="true" />
                {t('org.detail.move')}
              </button>
            ) : null}
            {canDeactivate ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPanel({ kind: 'deactivate', actorId: selected.id })}
              >
                <Lock className="icon" aria-hidden="true" />
                {t('org.detail.deactivate')}
              </button>
            ) : null}
            {rightsButton}
          </div>
        ) : positionReadOnly ? (
          <div className="detail-actions">
            <Alert
              kind="info"
              title={t('org.detail.readOnly.title')}
              body={t('org.detail.readOnly.body')}
            />
            {rightsButton}
          </div>
        ) : null}
      </ActorDetail>
    );
  }
}

function PageHead({ sub, children }: { sub?: string; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('org.title')}</h1>
        {sub ? <p className="page-sub">{sub}</p> : null}
      </div>
      {children}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="card position" aria-busy="true">
      <span className="position-head">
        <span className="avatar is-loading" />
        <span className="stack" style={{ gap: 6, flex: 1 }}>
          <span className="skeleton" style={{ width: '70%', height: 12 }} />
          <span className="skeleton" style={{ width: '45%', height: 10 }} />
        </span>
      </span>
      <span className="skeleton" style={{ width: '50%', height: 16 }} />
    </div>
  );
}

/** Design "organigramm#laedt". */
function LoadingState() {
  const { t } = useI18n();
  return (
    <>
      <PageHead sub={t('org.loading')} />
      <div className="org-chart">
        <div className="org-stage">
          <div className="org-canvas org-loading">
            <div className="org-loading-top">
              <SkeletonCard />
            </div>
            <div className="org-loading-row">
              {[0, 1, 2].map((index) => (
                <SkeletonCard key={index} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function unitName(units: readonly OrgUnitView[], id: string | null): string | undefined {
  return id ? units.find((unit) => unit.id === id)?.name : undefined;
}

function AgentTag() {
  const { t } = useI18n();
  return (
    <span className="actor-tag" title={t('actor.agent')}>
      {t('actor.agentTag')}
    </span>
  );
}

interface PositionCardProps {
  actor: ActorView;
  /** Task_11: shown as a meter when the agent has a budget. */
  cost?: ActorCostView | undefined;
  /** Task_12: state and current task of an agent. */
  agent?: AgentStateView | undefined;
  units: readonly OrgUnitView[];
  selected: boolean;
  /** The top without anybody below it (design "aufbau-leer"). */
  alone?: boolean;
  /** Task_15: a time-limited helper shows when it ends. */
  helper?: HelperView | undefined;
  /** Task_33: name of the position's role and its number of special rights. */
  role?: string | undefined;
  specials?: number;
  onSelect: () => void;
}

/** One position: a link that selects it. */
function PositionCard(props: PositionCardProps) {
  const { actor, cost, agent, units, selected, alone, helper, role, specials, onSelect } = props;
  const { t } = useI18n();
  const dates = useDateFormats();
  const unit = unitName(units, actor.orgUnitId);
  const task = agent?.taskTitle ?? unit ?? (alone ? t('org.top.alone') : undefined);
  const badge = agentBadge(agent);
  return (
    <Link
      to={`/organization/${actor.id}`}
      className="card card-interactive position"
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
    >
      <span className="position-head">
        <ActorAvatar
          kind={actor.kind}
          name={actor.displayName}
          size="md"
          dot={badge?.dot ? { className: badge.dot, label: t(badge.key) } : null}
        />
        <span className="stack" style={{ gap: 2 }}>
          <span className="position-name">
            <span className="position-name-text">{actor.displayName}</span>
            {actor.kind === 'agent' ? <AgentTag /> : null}
          </span>
          <span className="actor-role">{actor.roleTitle}</span>
        </span>
      </span>
      <span className="row" style={{ gap: 'var(--space-2)' }}>
        {badge ? (
          <span className={`badge ${badge.tone}`.trim()}>
            <BadgeIcon status={agent?.status} />
            {t(badge.key)}
          </span>
        ) : (
          <span className="badge badge-ok">
            <CircleCheck className="icon" aria-hidden="true" />
            {t('org.status.active')}
          </span>
        )}
        {helper && !helper.endedAt ? (
          <span className="badge">
            <Hourglass className="icon" aria-hidden="true" />
            {t('org.helper.until', { time: dates.time(helper.expiresAt) })}
          </span>
        ) : null}
        {role ? (
          <span className="org-node-rolechip">
            <BadgeCheck className="icon" aria-hidden="true" />
            <span className="org-node-rolechip-text">{role}</span>
            {specials ? (
              <span className="org-node-specials">
                <Star className="icon" aria-hidden="true" />+{specials}
                <span className="sr-only">{t('org.node.specials', { count: specials })}</span>
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      {task ? <span className="position-task">{task}</span> : null}
      {cost?.budget ? <BudgetMeter budget={cost.budget} label={t('costs.budget.label')} /> : null}
    </Link>
  );
}

interface ActorDetailProps {
  actor: ActorView;
  cost?: ActorCostView | undefined;
  period?: string | null;
  actors: readonly ActorView[];
  units: readonly OrgUnitView[];
  panelRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}

function ActorDetail({ actor, cost, period, actors, units, panelRef, children }: ActorDetailProps) {
  const { t, language } = useI18n();
  const supervisor = actors.find((candidate) => candidate.id === actor.supervisorId);
  return (
    <aside className="card detail" aria-labelledby="org-h-detail" ref={panelRef} tabIndex={-1}>
      <div className="detail-head">
        <ActorAvatar kind={actor.kind} name={actor.displayName} size="lg" />
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="card-title" id="org-h-detail">
            <span className="nowrap">
              {actor.displayName}
              {actor.kind === 'agent' ? (
                <>
                  {' '}
                  <AgentTag />
                </>
              ) : null}
            </span>
          </h2>
          <span className="actor-role">{actor.roleTitle}</span>
        </div>
      </div>
      <dl className="facts">
        <dt>{t('org.detail.address')}</dt>
        <dd className="mono">{actor.email}</dd>
        <dt>{t('org.detail.supervisor')}</dt>
        <dd>{supervisor ? supervisor.displayName : t('org.detail.top')}</dd>
        <dt>{t('org.detail.unit')}</dt>
        <dd>{unitName(units, actor.orgUnitId) ?? t('org.detail.noUnit')}</dd>
        <dt>{t('org.detail.status')}</dt>
        <dd>{t(`org.status.${actor.status}`)}</dd>
        <dt>{t('org.detail.login')}</dt>
        <dd>
          {t(
            actor.status === 'deactivated'
              ? 'org.detail.login.deactivated'
              : actor.kind === 'human'
                ? 'org.detail.login.human'
                : 'org.detail.login.agent',
          )}
        </dd>
      </dl>
      {cost?.budget ? (
        <div className="stack" style={{ gap: 'var(--space-2)' }}>
          <BudgetMeter
            budget={cost.budget}
            label={
              period
                ? t('org.detail.budget', { month: monthOf(period, language) })
                : t('costs.budget.label')
            }
            foot={[
              t('costs.flag.measuredAmount', {
                amount: formatMicros(cost.measuredMicros, cost.budget.currency, language),
              }),
              t('costs.flag.estimatedAmount', {
                amount: formatMicros(cost.estimatedMicros, cost.budget.currency, language),
              }),
            ].join(' · ')}
          />
          <Link to="/costs" style={{ fontSize: 13 }}>
            {t('org.detail.costs')}
          </Link>
        </div>
      ) : null}
      {children}
    </aside>
  );
}

/** "Dezember" for the period 2026-12. */
function monthOf(period: string, language: string): string {
  return new Intl.DateTimeFormat(language, { month: 'long', timeZone: 'UTC' }).format(
    new Date(`${period}-01T00:00:00Z`),
  );
}

function UnitOptions({ units }: { units: readonly OrgUnitView[] }) {
  return units.map((unit) => (
    <option key={unit.id} value={unit.id}>
      {unit.name}
    </option>
  ));
}

interface CreateActorPanelProps {
  actors: readonly ActorView[];
  units: readonly OrgUnitView[];
  topId: string | undefined;
  /** Task_33: roles the viewer may give completely in this unit. */
  rolesFor: (orgUnitId: string | null) => { id: string; label: string }[];
  onCancel: () => void;
  onSaved: (actorId: string) => void;
  onRequested: (approval: ApprovalDetailView) => void;
  /** Task_15: standard agents come from the catalog. */
  onCatalog: () => void;
}

function CreateActorPanel(props: CreateActorPanelProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const [form, setForm] = useState({
    kind: 'human',
    displayName: '',
    roleTitle: '',
    supervisorId: props.topId ?? '',
    orgUnitId: '',
    loginName: '',
    password: '',
    roleTemplate: '',
  });
  const human = form.kind === 'human';
  const templates = props.rolesFor(form.orgUnitId || null);

  function bind(field: keyof typeof form) {
    return {
      value: form[field],
      disabled: busy,
      error: fieldErrorText(i18n, 'org.create', field, errors[field]),
      onChange: (event: { target: { value: string } }) =>
        setForm((current) => {
          const next = { ...current, [field]: event.target.value };
          // A role the viewer may not give in the new unit is dropped.
          const allowed = props.rolesFor(next.orgUnitId || null).map((role) => role.id);
          return allowed.includes(next.roleTemplate) ? next : { ...next, roleTemplate: '' };
        }),
    };
  }

  async function submit() {
    // Task_33: the select holds the id of a role (field roleId of actor.create).
    const input = Object.fromEntries(
      Object.entries(form)
        .filter(([field, value]) => value !== '' && (human || field !== 'password'))
        .map(([field, value]) => [field === 'roleTemplate' ? 'roleId' : field, value]),
    );
    const data = await run(() => api.createActor(input));
    if (!data) return;
    // Task_08: unless the top fills it, a position waits for a human decision.
    if ('approval' in data) props.onRequested(data.approval);
    else props.onSaved(data.actor.id);
  }

  return (
    <FormPanel
      title={t('org.create.title')}
      submitLabel={t('org.create.submit')}
      submitIcon={<UserPlus className="icon" aria-hidden="true" />}
      busy={busy}
      errors={errors}
      failure={failure}
      onSubmit={() => void submit()}
      onCancel={props.onCancel}
    >
      <SelectField
        id="org-kind"
        label={t('org.create.kind')}
        {...bind('kind')}
        onChange={(event) => {
          // Task_15: a standard agent comes from the catalog.
          if (event.target.value === 'catalog') props.onCatalog();
          else bind('kind').onChange(event);
        }}
      >
        <option value="human">{t('org.create.kind.human')}</option>
        <option value="agent">{t('org.create.kind.agent')}</option>
        <option value="catalog">{t('org.create.kind.catalog')}</option>
      </SelectField>
      <TextField
        id="org-name"
        type="text"
        label={t('org.create.displayName')}
        autoComplete="off"
        {...bind('displayName')}
      />
      <TextField
        id="org-role"
        type="text"
        label={t('org.create.roleTitle')}
        hint={t('org.create.roleTitle.hint')}
        list="org-roles"
        autoComplete="off"
        {...bind('roleTitle')}
      />
      <datalist id="org-roles">
        {ROLE_TITLE_SUGGESTIONS.map((code) => (
          <option key={code} value={t(`roleTitle.${code}`)} />
        ))}
      </datalist>
      <SelectField
        id="org-supervisor"
        label={t('org.create.supervisorId')}
        {...bind('supervisorId')}
      >
        {props.actors
          .filter((actor) => actor.status === 'active')
          .map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.displayName}
            </option>
          ))}
      </SelectField>
      <SelectField id="org-unit" label={t('org.create.orgUnitId')} {...bind('orgUnitId')}>
        <option value="">{t('org.detail.noUnit')}</option>
        <UnitOptions units={props.units} />
      </SelectField>
      <SelectField
        id="org-template"
        label={t('org.create.roleTemplate')}
        hint={t('org.create.roleTemplate.hint')}
        {...bind('roleTemplate')}
      >
        <option value="">{t('org.create.roleTemplate.none')}</option>
        {templates.map((role) => (
          <option key={role.id} value={role.id}>
            {role.label}
          </option>
        ))}
      </SelectField>
      <TextField
        id="org-login"
        type="text"
        label={t('org.create.loginName')}
        hint={t('org.create.loginName.hint')}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        {...bind('loginName')}
      />
      {human ? (
        <TextField
          id="org-password"
          type="password"
          label={t('org.create.password')}
          hint={t('org.create.password.hint', { min: PASSWORD_MIN_LENGTH })}
          autoComplete="new-password"
          {...bind('password')}
        />
      ) : (
        <>
          <p className="field-hint">{t('org.create.agentHint')}</p>
          <p className="field-hint">
            {t('org.create.catalogHint')}{' '}
            <button type="button" className="btn btn-ghost btn-sm" onClick={props.onCatalog}>
              <LibraryBig className="icon" aria-hidden="true" />
              {t('org.catalog.open')}
            </button>
          </p>
        </>
      )}
    </FormPanel>
  );
}

interface CreateUnitPanelProps {
  units: readonly OrgUnitView[];
  onCancel: () => void;
  onSaved: (unit: OrgUnitView) => void;
}

function CreateUnitPanel(props: CreateUnitPanelProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');

  async function submit() {
    const data = await run(() => api.createOrgUnit({ name, ...(parentId ? { parentId } : {}) }));
    if (data) props.onSaved(data);
  }

  return (
    <FormPanel
      title={t('org.unit.title')}
      submitLabel={t('org.unit.submit')}
      submitIcon={<Users className="icon" aria-hidden="true" />}
      busy={busy}
      errors={errors}
      failure={failure}
      onSubmit={() => void submit()}
      onCancel={props.onCancel}
    >
      <TextField
        id="org-unit-name"
        type="text"
        label={t('org.unit.name')}
        autoComplete="off"
        value={name}
        disabled={busy}
        error={fieldErrorText(i18n, 'org.unit', 'name', errors.name)}
        onChange={(event) => setName(event.target.value)}
      />
      <SelectField
        id="org-unit-parent"
        label={t('org.unit.parentId')}
        value={parentId}
        disabled={busy}
        error={fieldErrorText(i18n, 'org.unit', 'parentId', errors.parentId)}
        onChange={(event) => setParentId(event.target.value)}
      >
        <option value="">{t('org.unit.noParent')}</option>
        <UnitOptions units={props.units} />
      </SelectField>
    </FormPanel>
  );
}

interface MovePanelProps {
  actor: ActorView;
  actors: readonly ActorView[];
  units: readonly OrgUnitView[];
  onCancel: () => void;
  onSaved: () => void;
}

function MovePanel({ actor, actors, units, onCancel, onSaved }: MovePanelProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const isTop = actor.supervisorId === null;
  const [supervisorId, setSupervisorId] = useState(actor.supervisorId ?? '');
  const [orgUnitId, setOrgUnitId] = useState(actor.orgUnitId ?? '');
  // Not below itself or one of its subordinates (the server refuses that, too).
  const candidates = actors.filter(
    (candidate) => candidate.status === 'active' && !isWithin(actors, actor.id, candidate.id),
  );

  async function submit() {
    const data = await run(() =>
      api.moveActor(actor.id, {
        ...(isTop ? {} : { supervisorId }),
        ...(orgUnitId ? { orgUnitId } : {}),
      }),
    );
    if (data) onSaved();
  }

  return (
    <FormPanel
      title={t('org.move.title', { name: actor.displayName })}
      submitLabel={t('org.move.submit')}
      submitIcon={<Network className="icon" aria-hidden="true" />}
      busy={busy}
      errors={errors}
      failure={failure}
      onSubmit={() => void submit()}
      onCancel={onCancel}
    >
      {isTop ? (
        <p className="field-hint">{t('org.move.topHint')}</p>
      ) : (
        <SelectField
          id="org-move-supervisor"
          label={t('org.create.supervisorId')}
          value={supervisorId}
          disabled={busy}
          error={fieldErrorText(i18n, 'org.move', 'supervisorId', errors.supervisorId)}
          onChange={(event) => setSupervisorId(event.target.value)}
        >
          {candidates.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.displayName}
            </option>
          ))}
        </SelectField>
      )}
      <SelectField
        id="org-move-unit"
        label={t('org.create.orgUnitId')}
        value={orgUnitId}
        disabled={busy}
        error={fieldErrorText(i18n, 'org.move', 'orgUnitId', errors.orgUnitId)}
        onChange={(event) => setOrgUnitId(event.target.value)}
      >
        <option value="">{t('org.detail.noUnit')}</option>
        <UnitOptions units={units} />
      </SelectField>
    </FormPanel>
  );
}

interface DeactivatePanelProps {
  actor: ActorView;
  actors: readonly ActorView[];
  onCancel: () => void;
  onSaved: () => void;
}

/** Confirmation: deactivating cannot be undone (no reactivation in version 1). */
function DeactivatePanel({ actor, actors, onCancel, onSaved }: DeactivatePanelProps) {
  const { t } = useI18n();
  const { busy, failure, run } = useSave();
  const successor = actors.find((candidate) => candidate.id === actor.supervisorId);

  async function submit() {
    const data = await run(() => api.deactivateActor(actor.id));
    if (data) onSaved();
  }

  return (
    <FormPanel
      title={t('org.deactivate.title', { name: actor.displayName })}
      submitLabel={t('org.deactivate.confirm')}
      submitIcon={<Lock className="icon" aria-hidden="true" />}
      danger
      busy={busy}
      failure={failure}
      onSubmit={() => void submit()}
      onCancel={onCancel}
    >
      <p>
        {t('org.deactivate.body', {
          name: actor.displayName,
          successor: successor?.displayName ?? t('org.detail.top'),
        })}
      </p>
    </FormPanel>
  );
}

function permissionLabel(i18n: Pick<I18n, 't' | 'has'>, name: string): string {
  const key = `permission.${name}`;
  return i18n.has(key) ? i18n.t(key) : name;
}

type RightsLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'forbidden' }
  | { status: 'ready'; view: ActorPermissionsView };

interface RightsPanelProps {
  actor: ActorView;
  /** The viewer's own rights: shown, never changed by himself. */
  self: boolean;
  units: readonly OrgUnitView[];
  /** Task_33: the roles of the company (names, choices for another role). */
  roles: readonly RolesView['roles'][number][];
  panelRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** After a change of the role: the chart shows the new role. */
  onChanged: () => void;
}

/**
 * Rights of a position (design "organigramm#rechte", Task_06): the grants with
 * scope and origin, "Nehmen" where the delegation rule allows it, and a form to
 * give what the viewer may give. The server decides; the panel only offers.
 */
function RightsPanel(props: RightsPanelProps) {
  const { actor, self, units, roles, panelRef, onClose } = props;
  const i18n = useI18n();
  const { t } = i18n;
  const dates = useDateFormats();
  const [load, setLoad] = useState<RightsLoad>({ status: 'loading' });
  const [permission, setPermission] = useState('');
  const [scope, setScope] = useState('');
  const [reason, setReason] = useState('');
  const [nextRole, setNextRole] = useState('');
  const { busy, errors, failure, run } = useSave();
  const giveRef = useFirstErrorFocus(errors);

  const refresh = useCallback(async () => {
    const result = await api.getActorPermissions(actor.id);
    if (result.ok) return setLoad({ status: 'ready', view: result.data });
    setLoad({ status: result.status === 403 ? 'forbidden' : 'error' });
  }, [actor.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const grantable = load.status === 'ready' ? load.view.grantable : [];
  const assignable =
    load.status === 'ready'
      ? roles.filter((role) => load.view.assignableRoleIds.includes(role.id))
      : [];
  const ownRole = load.status === 'ready' ? load.view.role : null;
  const ownRoleName = ownRole ? roleName(i18n, ownRole) : t('roles.none');
  // The CEO role gives every right: listed as one line, not one per right.
  const shownGrants =
    load.status === 'ready'
      ? load.view.grants.filter((grant) => !(ownRole?.isCeo && grant.origin === 'role'))
      : [];
  const chosen = grantable.find((entry) => entry.permission === permission) ?? grantable[0];
  const scopes = chosen?.scopes ?? [];
  const chosenScope = scopes.find((entry) => scopeValue(entry) === scope) ?? scopes[0];

  function scopeLabel(value: Parameters<typeof scopeText>[0]) {
    const text = scopeText(value, units);
    return t(text.key, { name: text.name });
  }

  async function give(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !chosen || !chosenScope) return;
    const done = await run(() =>
      api.grantPermission(actor.id, chosen.permission, chosenScope, reason.trim() || undefined),
    );
    if (done !== undefined) {
      setReason('');
      await refresh();
      props.onChanged();
    }
  }

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const roleId = nextRole || assignable[0]?.id;
    if (busy || !roleId) return;
    const done = await run(() => api.assignRole(actor.id, roleId));
    if (done !== undefined) {
      setNextRole('');
      await refresh();
      props.onChanged();
    }
  }

  async function take(name: string, value: Parameters<typeof scopeText>[0]) {
    const done = await run(() => api.revokePermission(actor.id, name, value));
    if (done !== undefined) {
      await refresh();
      props.onChanged();
    }
  }

  return (
    <aside
      className="card detail"
      aria-labelledby="org-h-rights"
      aria-busy={load.status === 'loading' || undefined}
      ref={panelRef}
      tabIndex={-1}
    >
      <h2 className="card-title" id="org-h-rights">
        {self ? t('rights.own') : t('rights.title', { name: actor.displayName })}
      </h2>
      {load.status === 'loading' ? <p className="muted">{t('rights.loading')}</p> : null}
      {load.status === 'error' ? (
        <Alert kind="error" title={t('rights.error')} body={t('org.error.body')} />
      ) : null}
      {load.status === 'forbidden' ? (
        <Alert kind="info" title={t('rights.forbidden')} body={t('rights.forbidden.body')} />
      ) : null}
      {failure ? (
        <Alert
          kind="error"
          title={t('org.saveError.title')}
          body={t(failure === 'forbidden' ? 'rights.denied' : 'org.saveError.body')}
        />
      ) : null}
      {load.status === 'ready' ? (
        <>
          <p className="org-rights-role">
            <BadgeCheck className="icon icon-sm" aria-hidden="true" />
            {ownRole?.isCeo ? t('rights.role.ceo') : t('rights.role', { role: ownRoleName })}
          </p>
          {!self && assignable.length > 0 ? (
            <form className="org-rights-assign" noValidate onSubmit={(event) => void assign(event)}>
              <SelectField
                id="rights-role"
                label={t('rights.assign.label')}
                value={nextRole || assignable[0]!.id}
                disabled={busy}
                onChange={(event) => setNextRole(event.target.value)}
              >
                {assignable.map((role) => (
                  <option key={role.id} value={role.id}>
                    {roleName(i18n, role)}
                  </option>
                ))}
              </SelectField>
              <button type="submit" className="btn btn-secondary" aria-busy={busy || undefined}>
                {t('rights.assign.submit')}
              </button>
            </form>
          ) : null}
          {shownGrants.length === 0 && !ownRole?.isCeo ? (
            <p className="muted">{t('rights.none')}</p>
          ) : (
            <ul className="list">
              {shownGrants.map((grant) => (
                <li
                  className={`list-item${grant.origin === 'special' ? ' is-special' : ''}`}
                  key={`${grant.origin} ${grant.permission} ${scopeValue(grant.scope)}`}
                >
                  <span className="list-main">
                    <span className="list-title">
                      {grant.origin === 'special' ? (
                        <Star className="icon icon-sm org-special-star" aria-hidden="true" />
                      ) : null}
                      {permissionLabel(i18n, grant.permission)}
                    </span>
                    <span className="list-meta">
                      {scopeLabel(grant.scope)} ·{' '}
                      {grant.origin === 'role'
                        ? t('rights.fromRole', { role: ownRoleName })
                        : grant.grantedBy
                          ? t('rights.special.meta', {
                              name: grant.grantedBy.displayName,
                              date: dates.date(grant.grantedAt),
                            })
                          : t('rights.special')}
                      {grant.reason ? ` · ${grant.reason}` : ''}
                    </span>
                  </span>
                  {grant.revocable ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={t('rights.revoke.label', {
                        permission: permissionLabel(i18n, grant.permission),
                      })}
                      disabled={busy}
                      onClick={() => void take(grant.permission, grant.scope)}
                    >
                      <X className="icon" aria-hidden="true" />
                      {t('rights.revoke')}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {self ? (
            <p className="field-hint">{t('rights.ownHint')}</p>
          ) : chosen && chosenScope ? (
            <form className="stack" noValidate onSubmit={(event) => void give(event)} ref={giveRef}>
              <h3 className="section-title">{t('rights.add.title')}</h3>
              <SelectField
                id="rights-permission"
                label={t('rights.add.permission')}
                value={chosen.permission}
                disabled={busy}
                error={fieldErrorText(i18n, 'rights', 'permission', errors.permission)}
                onChange={(event) => {
                  setPermission(event.target.value);
                  setScope('');
                }}
              >
                {grantable.map((entry) => (
                  <option key={entry.permission} value={entry.permission}>
                    {permissionLabel(i18n, entry.permission)}
                  </option>
                ))}
              </SelectField>
              <SelectField
                id="rights-scope"
                label={t('rights.add.scope')}
                value={scopeValue(chosenScope)}
                disabled={busy}
                error={fieldErrorText(i18n, 'rights', 'scopeId', errors.scopeId)}
                onChange={(event) => setScope(scopeValue(scopeOfValue(event.target.value)))}
              >
                {scopes.map((entry) => (
                  <option key={scopeValue(entry)} value={scopeValue(entry)}>
                    {scopeLabel(entry)}
                  </option>
                ))}
              </SelectField>
              <TextField
                id="rights-reason"
                type="text"
                label={t('rights.add.reason')}
                autoComplete="off"
                maxLength={200}
                value={reason}
                disabled={busy}
                onChange={(event) => setReason(event.target.value)}
              />
              <div className="detail-actions">
                <button type="submit" className="btn" aria-busy={busy || undefined}>
                  <Plus className="icon" aria-hidden="true" />
                  {t('rights.add.submit')}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">{t('rights.add.nothing')}</p>
          )}
        </>
      ) : null}
      <div className="detail-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          {t('rights.close')}
        </button>
      </div>
    </aside>
  );
}

/** Icons of the agent badges (design organigramm#normal). */
function BadgeIcon({ status }: { status: AgentStateView['status'] | undefined }) {
  const Icon =
    status === 'working' ? Info : status === 'waiting_approval' ? TriangleAlert : CircleMinus;
  return <Icon className="icon" aria-hidden="true" />;
}

interface AgentSectionProps {
  agentId: string;
  state: AgentStateView | undefined;
  mayStop: boolean;
  mayConfigure: boolean;
  /** The stop of exactly this agent, if the viewer may lift it. */
  stopId: string | undefined;
  onStop: () => void;
  onResume: (stopId: string) => void;
  onConfigure: () => void;
}

/** Task_12: work state, definition, latest runs and the emergency stop of one agent. */
function AgentSection(props: AgentSectionProps) {
  const { t } = useI18n();
  const [detail, setDetail] = useState<AgentDetailView | null>(null);
  const { agentId } = props;
  useEffect(() => {
    let current = true;
    void api.getAgent(agentId).then((result) => {
      if (current && result.ok) setDetail(result.data);
    });
    return () => {
      current = false;
    };
  }, [agentId, props.state?.status]);
  const status = props.state?.status ?? 'resting';
  const dates = useDateFormats();
  return (
    <div className="stack" style={{ gap: 'var(--space-3)' }}>
      <dl className="facts">
        <dt>{t('org.agent.work')}</dt>
        <dd>{t(`agent.status.${status}`)}</dd>
        <dt>{t('org.agent.task')}</dt>
        <dd>{props.state?.taskTitle ?? t('org.agent.noTask')}</dd>
        <dt>{t('org.agent.mission')}</dt>
        <dd>{detail?.mission || t('org.agent.noMission')}</dd>
        <dt>{t('org.agent.tools')}</dt>
        <dd className="mono" style={{ fontSize: 12 }}>
          {detail ? detail.tools.join(', ') : ''}
        </dd>
        <dt>{t('org.agent.maxSteps')}</dt>
        <dd>{detail?.maxSteps ?? ''}</dd>
      </dl>
      <div className="stack" style={{ gap: 'var(--space-1)' }}>
        <span className="field-label">{t('org.agent.runs')}</span>
        {detail && detail.runs.length > 0 ? (
          <ul className="stack" style={{ gap: 2, fontSize: 13, margin: 0, paddingLeft: 18 }}>
            {detail.runs.slice(0, 5).map((run) => (
              <li key={run.runId}>
                {dates.dateTime(run.startedAt)} ·{' '}
                {t(run.endReason ? `org.agent.run.${run.endReason}` : 'org.agent.run.running')} ·{' '}
                {t('org.agent.run.steps', { count: run.steps })}
              </li>
            ))}
          </ul>
        ) : (
          <span className="muted" style={{ fontSize: 13 }}>
            {t('org.agent.noRuns')}
          </span>
        )}
      </div>
      {props.mayConfigure || props.mayStop || props.stopId ? (
        <div className="detail-actions">
          {props.mayConfigure ? (
            <button type="button" className="btn btn-secondary" onClick={props.onConfigure}>
              <Pencil className="icon" aria-hidden="true" />
              {t('org.agent.configure')}
            </button>
          ) : null}
          {props.stopId ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => props.onResume(props.stopId!)}
            >
              <Play className="icon" aria-hidden="true" />
              {t('org.agents.resume')}
            </button>
          ) : props.mayStop && status !== 'stopped' ? (
            <button type="button" className="btn btn-danger" onClick={props.onStop}>
              <Power className="icon" aria-hidden="true" />
              {t('org.agent.stop')}
            </button>
          ) : null}
        </div>
      ) : null}
      {props.mayStop ? <p className="hint-line">{t('org.agent.stopHint')}</p> : null}
    </div>
  );
}

interface AgentPanelProps {
  actor: ActorView;
  onCancel: () => void;
  onSaved: () => void;
}

/** Task_12: defines mission, tools and step limit of an agent (humans only). */
function AgentPanel({ actor, onCancel, onSaved }: AgentPanelProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const [detail, setDetail] = useState<AgentDetailView | null>(null);
  const [mission, setMission] = useState('');
  const [tools, setTools] = useState<string[]>([]);
  const [maxSteps, setMaxSteps] = useState('12');
  const [maxHelpers, setMaxHelpers] = useState('3');
  useEffect(() => {
    void api.getAgent(actor.id).then((result) => {
      if (!result.ok) return;
      setDetail(result.data);
      setMission(result.data.mission);
      setTools(result.data.tools);
      setMaxSteps(String(result.data.maxSteps));
      setMaxHelpers(String(result.data.maxHelpers));
    });
  }, [actor.id]);

  async function submit() {
    const saved = await run(() =>
      api.configureAgent(actor.id, {
        mission,
        tools,
        maxSteps: Number(maxSteps),
        maxHelpers: Number(maxHelpers),
      }),
    );
    if (saved) onSaved();
  }

  return (
    <FormPanel
      title={t('org.agent.panel.title', { name: actor.displayName })}
      submitLabel={t('org.agent.panel.save')}
      busy={busy}
      errors={errors}
      failure={failure}
      onSubmit={() => void submit()}
      onCancel={onCancel}
    >
      <TextAreaField
        id="agent-mission"
        label={t('org.agent.mission')}
        value={mission}
        disabled={busy}
        rows={4}
        error={fieldErrorText(i18n, 'org.agent', 'mission', errors.mission)}
        onChange={(event) => setMission(event.target.value)}
      />
      <fieldset
        className="stack"
        style={{ gap: 'var(--space-1)', border: 0, padding: 0, margin: 0 }}
      >
        <legend className="field-label">{t('org.agent.tools')}</legend>
        {(detail?.selectableTools ?? []).map((name) => (
          <label key={name} className="row" style={{ gap: 'var(--space-2)', fontSize: 13 }}>
            <input
              type="checkbox"
              checked={tools.includes(name)}
              disabled={busy}
              onChange={(event) =>
                setTools((current) =>
                  event.target.checked
                    ? [...current, name]
                    : current.filter((tool) => tool !== name),
                )
              }
            />
            <span className="mono">{name}</span>
          </label>
        ))}
        {errors.tools ? (
          <span className="field-error">
            {fieldErrorText(i18n, 'org.agent', 'tools', errors.tools)}
          </span>
        ) : null}
      </fieldset>
      <TextField
        id="agent-max-steps"
        label={t('org.agent.maxSteps')}
        hint={t('org.agent.maxSteps.hint')}
        inputMode="numeric"
        value={maxSteps}
        disabled={busy}
        error={fieldErrorText(i18n, 'org.agent', 'maxSteps', errors.maxSteps)}
        onChange={(event) => setMaxSteps(event.target.value)}
      />
      {detail?.helper ? null : (
        <TextField
          id="agent-max-helpers"
          label={t('org.agent.maxHelpers')}
          hint={t('org.agent.maxHelpers.hint')}
          inputMode="numeric"
          value={maxHelpers}
          disabled={busy}
          error={fieldErrorText(i18n, 'org.agent', 'maxHelpers', errors.maxHelpers)}
          onChange={(event) => setMaxHelpers(event.target.value)}
        />
      )}
    </FormPanel>
  );
}

/** Task_15: a time-limited helper: whose it is, until when, and how it ended. */
function HelperFacts({ helper, actors }: { helper: HelperView; actors: readonly ActorView[] }) {
  const { t } = useI18n();
  const dates = useDateFormats();
  const creator = actors.find((actor) => actor.id === helper.creatorId);
  return (
    <dl className="facts">
      <dt>{t('org.helper.kind')}</dt>
      <dd>{t('org.helper.of', { name: creator?.displayName ?? '' })}</dd>
      <dt>{t('org.helper.expires')}</dt>
      <dd>{dates.dateTime(helper.expiresAt)}</dd>
      {helper.endedAt ? (
        <>
          <dt>{t('org.helper.ended')}</dt>
          <dd>
            {dates.dateTime(helper.endedAt)}
            {helper.endReason ? ` · ${t(`org.helper.end.${helper.endReason}`)}` : ''}
          </dd>
        </>
      ) : null}
    </dl>
  );
}

interface HelperListProps {
  creatorId: string;
  helpers: Readonly<Record<string, HelperView>>;
  actors: readonly ActorView[];
}

/** Task_15: the helpers an agent created, active ones first; ended ones stay listed. */
function HelperList({ creatorId, helpers, actors }: HelperListProps) {
  const { t } = useI18n();
  const dates = useDateFormats();
  const own = Object.entries(helpers)
    .filter(([, helper]) => helper.creatorId === creatorId)
    .sort(([, a], [, b]) => Number(a.endedAt !== null) - Number(b.endedAt !== null));
  if (own.length === 0) return null;
  return (
    <div className="stack" style={{ gap: 'var(--space-1)' }}>
      <span className="field-label">{t('org.helper.list')}</span>
      <ul className="helper-list stack" style={{ gap: 4, fontSize: 13, margin: 0, padding: 0 }}>
        {own.map(([id, helper]) => {
          const actor = actors.find((candidate) => candidate.id === id);
          return (
            <li key={id} className="row" style={{ gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              <Link to={`/organization/${id}`}>{actor?.displayName ?? id.slice(0, 8)}</Link>
              {helper.endedAt ? (
                <>
                  <span className="badge">
                    <CircleMinus className="icon" aria-hidden="true" />
                    {t('org.status.deactivated')}
                  </span>
                  <span className="muted">
                    {helper.endReason ? t(`org.helper.end.${helper.endReason}`) : ''}
                  </span>
                </>
              ) : (
                <span className="badge">
                  <Hourglass className="icon" aria-hidden="true" />
                  {t('org.helper.until', { time: dates.time(helper.expiresAt) })}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type CatalogLoad =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; view: AgentCatalogView };

interface CatalogPanelProps {
  onClose: () => void;
  onChoose: (template: AgentTemplate) => void;
}

/**
 * Task_15: the agent catalog (design addition "organigramm#katalog"): the
 * standard agents to choose from, and where the viewer's own hirings stand.
 * Without the rights a hiring needs it says which are missing ("#ohne-recht").
 */
function CatalogPanel({ onClose, onChoose }: CatalogPanelProps) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const navigate = useNavigate();
  const [load, setLoad] = useState<CatalogLoad>({ status: 'loading' });
  const panelRef = useRef<HTMLElement>(null);
  useIntoView(panelRef);
  useEffect(() => {
    void api.getAgentCatalog().then((result) => {
      setLoad(result.ok ? { status: 'ready', view: result.data } : { status: 'error' });
    });
  }, []);
  const lang = language.startsWith('de') ? 'de' : 'en';
  return (
    <aside className="card detail" aria-labelledby="org-h-catalog" ref={panelRef}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="card-title" id="org-h-catalog">
          {t('org.catalog.title')}
        </h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-label={t('org.form.cancel')}
          onClick={onClose}
        >
          <X className="icon" aria-hidden="true" />
        </button>
      </div>
      {load.status === 'loading' ? <p className="muted">{t('org.loading')}</p> : null}
      {load.status === 'error' ? (
        <Alert kind="error" title={t('org.error.title')} body={t('org.error.body')} />
      ) : null}
      {load.status === 'ready' ? (
        <>
          {!load.view.canHire ? (
            <Alert
              kind="info"
              title={t('org.catalog.noRight.title')}
              body={t('org.catalog.noRight.body', {
                rights: load.view.missing.map((name) => permissionLabel(i18n, name)).join(', '),
              })}
            />
          ) : (
            <p className="field-hint">{t('org.catalog.hint')}</p>
          )}
          <ul className="stack" style={{ gap: 'var(--space-2)', margin: 0, padding: 0 }}>
            {load.view.templates.map((template) => (
              <li key={template.code} style={{ listStyle: 'none' }}>
                <button
                  type="button"
                  className="card card-interactive position catalog-item"
                  disabled={!load.view.canHire}
                  onClick={() => onChoose(template)}
                >
                  <span className="position-head">
                    <ActorAvatar kind="agent" name={template.name[lang]} size="md" />
                    <span className="stack" style={{ gap: 2 }}>
                      <span className="position-name">{template.name[lang]}</span>
                      <span className="actor-role">{template.summary[lang]}</span>
                    </span>
                  </span>
                  <span className="position-task">
                    {t('org.catalog.budget', {
                      amount: formatMinorUnits(
                        template.budget.amountMinor,
                        template.budget.currency,
                        language,
                      ),
                    })}
                    {template.permissions.length + template.tools.length > 0
                      ? ` · ${t('org.catalog.tools', { count: template.tools.length })}`
                      : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {load.view.problems.length > 0 ? (
            <Alert
              kind="error"
              title={t('org.catalog.problems')}
              body={load.view.problems.join(' · ')}
            />
          ) : null}
          {load.view.hirings.length > 0 ? (
            <div className="stack" style={{ gap: 'var(--space-1)' }}>
              <span className="field-label">{t('org.catalog.hirings')}</span>
              <ul className="stack" style={{ gap: 4, fontSize: 13, margin: 0, padding: 0 }}>
                {load.view.hirings.map((hiring) => {
                  const approval =
                    hiring.state === 'awaiting_personnel'
                      ? hiring.personnelApprovalId
                      : hiring.state === 'awaiting_budget'
                        ? hiring.budgetApprovalId
                        : null;
                  return (
                    <li
                      key={hiring.hiringId}
                      className="hiring-item row"
                      style={{ gap: 'var(--space-2)', flexWrap: 'wrap' }}
                    >
                      {hiring.actorId ? (
                        <Link to={`/organization/${hiring.actorId}`}>{hiring.displayName}</Link>
                      ) : (
                        <span>{hiring.displayName}</span>
                      )}
                      <span
                        className={`badge ${hiring.state === 'ready' ? 'badge-ok' : hiring.state.startsWith('awaiting') ? 'badge-warning' : ''}`.trim()}
                      >
                        {t(`org.catalog.state.${hiring.state}`)}
                      </span>
                      {approval ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => navigate(`/approvals/${approval}`)}
                        >
                          <ArrowRight className="icon" aria-hidden="true" />
                          {t('approvals.open')}
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </aside>
  );
}

interface HirePanelProps {
  template: AgentTemplate;
  actors: readonly ActorView[];
  units: readonly OrgUnitView[];
  viewer: ActorView | undefined;
  onCancel: () => void;
  onSaved: (actorId: string) => void;
  onFiled: (hiring: HiringView) => void;
  /** Entries kept from before a detour to "Bereich anlegen" (B4). */
  draft?: HireDraft;
  onCreateUnit: (draft: HireDraft) => void;
  /** Task_40: the position it reports to (default: the viewer). */
  supervisorId?: string;
}

/**
 * Task_15: adapts a template before the hiring: name, place, mission (in the
 * viewer's language), tools and budget. Rights and role template come from
 * the template; every step runs with the viewer's rights and approvals.
 */
function HirePanel({
  template,
  actors,
  units,
  viewer,
  onCancel,
  onSaved,
  onFiled,
  draft,
  onCreateUnit,
  supervisorId: presetSupervisor,
}: HirePanelProps) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const lang = language.startsWith('de') ? 'de' : 'en';
  const { busy, errors, failure, run } = useSave();
  // B4: a template with rights in its own unit needs one; "Kein Bereich" would be
  // refused (widening those rights to the company would give more than it means).
  const needsUnit = roleTemplateNeedsUnit(template.roleTemplate, 'agent');
  const [form, setForm] = useState(() => {
    if (draft) {
      const { displayName, roleTitle, supervisorId, orgUnitId, mission, budget } = draft;
      return { displayName, roleTitle, supervisorId, orgUnitId, mission, budget };
    }
    return {
      displayName: '',
      roleTitle: template.roleTitle[lang],
      supervisorId: presetSupervisor ?? viewer?.id ?? '',
      orgUnitId: viewer?.orgUnitId ?? (needsUnit && units.length === 1 ? units[0]!.id : ''),
      mission: template.mission[lang],
      budget: new Intl.NumberFormat(language, {
        minimumFractionDigits: 2,
        useGrouping: false,
      }).format(template.budget.amountMinor / 100),
    };
  });
  const [tools, setTools] = useState<string[]>(draft?.tools ?? template.tools);
  const [budgetError, setBudgetError] = useState(false);
  // One object per attempt, so the form jumps to the first faulty field once (B4).
  const formErrors = useMemo(
    () => (budgetError ? { ...errors, budgetMinor: 'invalid_format' } : errors),
    [budgetError, errors],
  );
  const anchor = useRef<HTMLParagraphElement>(null);
  useIntoView(anchor);

  function bind(field: keyof typeof form) {
    return {
      value: form[field],
      disabled: busy,
      error: fieldErrorText(i18n, 'org.hire', field, errors[field]),
      onChange: (event: { target: { value: string } }) =>
        setForm((current) => ({ ...current, [field]: event.target.value })),
    };
  }

  async function submit() {
    const budgetMinor = parseMoneyInput(form.budget);
    setBudgetError(budgetMinor === null);
    if (budgetMinor === null) return;
    const data = await run(() =>
      api.hireFromCatalog({
        templateCode: template.code,
        displayName: form.displayName,
        roleTitle: form.roleTitle,
        ...(form.supervisorId ? { supervisorId: form.supervisorId } : {}),
        ...(form.orgUnitId ? { orgUnitId: form.orgUnitId } : {}),
        mission: form.mission,
        tools,
        budgetMinor,
      }),
    );
    if (!data) return;
    if (data.hiring.state === 'ready' && data.hiring.actorId) onSaved(data.hiring.actorId);
    else onFiled(data.hiring);
  }

  return (
    <FormPanel
      title={t('org.hire.title', { name: template.name[lang] })}
      submitLabel={t('org.hire.submit')}
      submitIcon={<UserPlus className="icon" aria-hidden="true" />}
      busy={busy}
      errors={formErrors}
      failure={failure}
      onSubmit={() => void submit()}
      onCancel={onCancel}
    >
      <p className="field-hint" ref={anchor}>
        {t('org.hire.hint')}
      </p>
      {needsUnit && units.length === 0 ? (
        <Alert
          kind="info"
          title={t('org.hire.needsUnit.title')}
          body={t('org.hire.needsUnit.body')}
          action={{
            label: t('org.unit.title'),
            icon: Users,
            onClick: () => onCreateUnit({ ...form, tools }),
          }}
        />
      ) : null}
      <TextField
        id="hire-name"
        type="text"
        label={t('org.create.displayName')}
        autoComplete="off"
        {...bind('displayName')}
      />
      <TextField
        id="hire-role"
        type="text"
        label={t('org.create.roleTitle')}
        autoComplete="off"
        {...bind('roleTitle')}
      />
      <SelectField
        id="hire-supervisor"
        label={t('org.create.supervisorId')}
        {...bind('supervisorId')}
      >
        {actors
          .filter((actor) => actor.status === 'active')
          .map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.displayName}
            </option>
          ))}
      </SelectField>
      <SelectField
        id="hire-unit"
        label={t('org.create.orgUnitId')}
        hint={needsUnit ? t('org.hire.unit.hint') : undefined}
        {...bind('orgUnitId')}
      >
        <option value="" disabled={needsUnit}>
          {needsUnit ? t('org.hire.unit.choose') : t('org.detail.noUnit')}
        </option>
        <UnitOptions units={units} />
      </SelectField>
      {needsUnit && units.length > 0 ? (
        <p className="field-hint">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onCreateUnit({ ...form, tools })}
          >
            <Users className="icon" aria-hidden="true" />
            {t('org.unit.title')}
          </button>
        </p>
      ) : null}
      <TextAreaField
        id="hire-mission"
        label={t('org.agent.mission')}
        rows={5}
        {...bind('mission')}
      />
      <fieldset
        className="stack"
        style={{ gap: 'var(--space-1)', border: 0, padding: 0, margin: 0 }}
      >
        <legend className="field-label">{t('org.agent.tools')}</legend>
        {template.tools.map((name) => (
          <label key={name} className="row" style={{ gap: 'var(--space-2)', fontSize: 13 }}>
            <input
              type="checkbox"
              checked={tools.includes(name)}
              disabled={busy}
              onChange={(event) =>
                setTools((current) =>
                  event.target.checked
                    ? [...current, name]
                    : current.filter((tool) => tool !== name),
                )
              }
            />
            <span>{toolLabel(i18n, name)}</span>
          </label>
        ))}
        {errors.tools ? (
          <span className="field-error">
            {fieldErrorText(i18n, 'org.hire', 'tools', errors.tools)}
          </span>
        ) : null}
      </fieldset>
      <TextField
        id="hire-budget"
        type="text"
        inputMode="decimal"
        label={t('org.hire.budget', { currency: template.budget.currency })}
        hint={t('org.hire.budget.hint')}
        value={form.budget}
        disabled={busy}
        error={
          budgetError
            ? t('field.error.invalid_format')
            : fieldErrorText(i18n, 'org.hire', 'budgetMinor', errors.budgetMinor)
        }
        onChange={(event) => setForm((current) => ({ ...current, budget: event.target.value }))}
      />
      <p className="field-hint">
        {t('org.hire.rights', {
          template: t(`roleTitle.${template.roleTemplate as RoleTemplateCode}`),
          rights: template.permissions
            .map((grant) => permissionLabel(i18n, grant.permission))
            .join(', '),
        })}
      </p>
    </FormPanel>
  );
}

/** A tool by its action text, else its permission text, else its name. */
function toolLabel(i18n: Pick<I18n, 't' | 'has'>, name: string): string {
  if (i18n.has(`action.${name}`)) return i18n.t(`action.${name}` as never);
  return i18n.has(`permission.${name}`) ? permissionLabel(i18n, name) : name;
}

/** On a phone a side panel stands below the chart: bring it into view when it opens. */
function useIntoView(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const top = element.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.75) {
      element.closest('aside')?.scrollIntoView({ block: 'start' });
    }
  }, [ref]);
}

interface CompanyDetailProps {
  tenant: TenantView;
  top: OrgChartNodeView | null;
  counts: PositionCounts;
  own: OwnPermissionsView;
  panelRef: RefObject<HTMLElement | null>;
  /** Task_41: a setting opens over the canvas; the link stays for a new tab. */
  onOpenSetting: (code: SettingCode) => void;
}

/** Task_32: the company node: facts and the ways into the settings (knoten.html#unternehmen). */
function CompanyDetail({ tenant, top, counts, own, panelRef, onOpenSetting }: CompanyDetailProps) {
  const { t } = useI18n();
  const has = (...permissions: string[]) =>
    own.grants.some((grant) => permissions.includes(grant.permission));
  const entries: Array<{ to: string; icon: ReactNode; title: string; sub: string; show: boolean }> =
    [
      {
        to: '/settings/models',
        icon: <Bot className="icon" aria-hidden="true" />,
        title: t('org.company.models'),
        sub: t('org.company.models.sub'),
        show: has('model_settings.update'),
      },
      {
        to: '/costs',
        icon: <CircleDollarSign className="icon" aria-hidden="true" />,
        title: t('org.company.budgets'),
        sub: t('org.company.budgets.sub'),
        show: has('cost.read'),
      },
      {
        to: '/approvals/standing',
        icon: <FileCheck className="icon" aria-hidden="true" />,
        title: t('org.company.approvals'),
        sub: t('org.company.approvals.sub'),
        show: true,
      },
      {
        to: '/settings/inbox',
        icon: <MailCheck className="icon" aria-hidden="true" />,
        title: t('org.company.inbox'),
        sub: t('org.company.inbox.sub'),
        show: has('inbox.configure', 'decision_settings.update'),
      },
      {
        to: '/control-room',
        icon: <Gauge className="icon" aria-hidden="true" />,
        title: t('org.company.simulation'),
        sub: t('org.company.simulation.sub'),
        show: true,
      },
    ];
  return (
    <aside className="card detail" aria-labelledby="org-h-company" ref={panelRef} tabIndex={-1}>
      <div className="detail-head">
        <span className="org-company-avatar org-company-avatar-lg" aria-hidden="true">
          <Factory className="icon" />
        </span>
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="card-title" id="org-h-company">
            {tenant.name}
          </h2>
          <span className="actor-role">
            {t('org.company.sub', { mode: t(`org.company.mode.${tenant.operatingMode}`) })}
          </span>
        </div>
      </div>
      <dl className="facts">
        <dt>{t('org.company.top')}</dt>
        <dd>{top ? `${top.displayName} (${top.roleTitle})` : '–'}</dd>
        <dt>{t('org.company.positions')}</dt>
        <dd>
          {t('org.company.positions.value', {
            count: counts.positions,
            humans: counts.humans,
            agents: counts.agents,
          })}
        </dd>
      </dl>
      <nav className="stack" aria-labelledby="org-h-settings" style={{ gap: 'var(--space-2)' }}>
        <h3 className="section-title" id="org-h-settings">
          {t('org.company.settings')}
        </h3>
        <div className="list org-settings">
          {entries
            .filter((entry) => entry.show)
            .map((entry) => (
              <Link
                key={entry.to}
                to={entry.to}
                className="list-item org-settings-item"
                onClick={(event) => {
                  const code = settingOfPath(entry.to);
                  // A new tab or window keeps the page; a plain click opens over the canvas.
                  if (
                    !code ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.button !== 0
                  )
                    return;
                  event.preventDefault();
                  onOpenSetting(code);
                }}
              >
                <span className="org-settings-icon">{entry.icon}</span>
                <span className="list-main">
                  <span className="list-title">{entry.title}</span>
                  <span className="list-meta">{entry.sub}</span>
                </span>
                <ChevronRight className="icon" aria-hidden="true" />
              </Link>
            ))}
        </div>
      </nav>
    </aside>
  );
}

/** Task_40: an open menu: of a node, of the canvas, the suggestions or the modules of a view. */
interface OpenMenu {
  at: { x: number; y: number };
  above?: boolean;
  title: string;
  entries: { id: string; label: string }[];
  onChoose: (id: string) => void;
}

interface RoleConfirmProps {
  actor: ActorView;
  roleName: string;
  before: string;
  roleId: string;
  onCancel: () => void;
  onSaved: () => void;
}

/** Task_40: a line from a position to a role: the question, then actor.assign_role. */
function RoleConfirm({
  actor,
  roleName: name,
  before,
  roleId,
  onCancel,
  onSaved,
}: RoleConfirmProps) {
  const { t } = useI18n();
  const { busy, errors, failure, run } = useSave();
  const refused = failure ?? (Object.keys(errors).length ? 'refused' : null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => confirm.current?.focus(), []);
  return (
    <aside
      className="card detail"
      role="dialog"
      aria-modal="false"
      aria-labelledby="org-h-role-confirm"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
      <h2 className="card-title" id="org-h-role-confirm">
        {t('canvas.role.title')}
      </h2>
      <p>{t('canvas.role.body', { name: actor.displayName, role: name, before })}</p>
      {refused ? (
        <Alert
          kind="error"
          title={t('org.saveError.title')}
          body={t(refused === 'forbidden' ? 'org.saveError.forbidden' : 'org.saveError.body')}
        />
      ) : null}
      <div className="detail-actions">
        <button
          ref={confirm}
          type="button"
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(() => api.assignRole(actor.id, roleId)).then((data) => {
              if (data !== undefined) onSaved();
            })
          }
        >
          <BadgeCheck className="icon" aria-hidden="true" />
          {t('canvas.role.confirm')}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>
          {t('org.moveConfirm.cancel')}
        </button>
      </div>
    </aside>
  );
}

interface MoveConfirmProps {
  actor: ActorView;
  supervisor: ActorView;
  onCancel: () => void;
  onSaved: () => void;
}

/** Task_32: "Neu unterordnen?" after a line was drawn; runs actor.move (no approval). */
function MoveConfirm({ actor, supervisor, onCancel, onSaved }: MoveConfirmProps) {
  const { t } = useI18n();
  const { busy, errors, failure, run } = useSave();
  const refused = failure ?? (Object.keys(errors).length ? 'refused' : null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => confirm.current?.focus(), []);
  return (
    <aside
      className="card detail"
      role="dialog"
      aria-modal="false"
      aria-labelledby="org-h-move-confirm"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
      <h2 className="card-title" id="org-h-move-confirm">
        {t('org.moveConfirm.title')}
      </h2>
      <p>
        {t('org.moveConfirm.body', { name: actor.displayName, supervisor: supervisor.displayName })}
      </p>
      {refused ? (
        <Alert
          kind="error"
          title={t('org.saveError.title')}
          body={t(
            refused === 'forbidden'
              ? 'org.saveError.forbidden'
              : refused === 'refused'
                ? 'org.moveConfirm.refused'
                : 'org.saveError.body',
          )}
        />
      ) : null}
      <div className="detail-actions">
        <button
          ref={confirm}
          type="button"
          className="btn"
          disabled={busy}
          onClick={() =>
            // The area stays as it is (a missing orgUnitId would mean "no area").
            void run(() =>
              api.moveActor(actor.id, {
                supervisorId: supervisor.id,
                ...(actor.orgUnitId ? { orgUnitId: actor.orgUnitId } : {}),
              }),
            ).then((data) => {
              if (data) onSaved();
            })
          }
        >
          <Network className="icon" aria-hidden="true" />
          {t('org.moveConfirm.submit')}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>
          {t('org.moveConfirm.cancel')}
        </button>
      </div>
    </aside>
  );
}
