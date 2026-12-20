import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import {
  buildOrgTree,
  checkPermission,
  EXPLAINED_DENIALS,
  GENERAL_TASK_TYPE,
  ORG_CHART_DEFAULT_DEPTH,
  ORG_CHART_MAX_DEPTH,
  parseEventQuery,
  SYSTEM_PERMISSIONS,
  validateLoginInput,
  type ApiError,
  type Clock,
  type FieldErrorCode,
  type InboxSettingsPageView,
  type ModelPricesView,
  type ModelSettingsView,
  type OrgChartView,
  type SessionView,
} from '@industryfour/core';
import type { ActionCatalog, Authorizer } from './actions/catalog.ts';
import { buildActionCatalog } from './actions/registry.ts';
import { findActor, isUuid, listActors, listOrgUnits } from './actors/actor-repository.ts';
import { login, logout } from './auth/login.ts';
import {
  findSession,
  SESSION_COOKIE,
  SESSION_LIFETIME_HOURS,
  type SessionIdentity,
} from './auth/sessions.ts';
import { connectDatabase, withTenant, type Database, type TenantScope } from './db/database.ts';
import { systemClock } from './clock/system-clock.ts';
import { companyNow } from './simulation/company-time.ts';
import {
  createConnectorRegistry,
  type ConnectorRegistry,
} from './connectors/connector-registry.ts';
import { registerSimulationRoutes } from './simulation/simulation-routes.ts';
import {
  createSimulation,
  type Simulation,
  type SimulationModule,
} from './simulation/simulation-service.ts';
import { registerProjectRoutes } from './projects/project-routes.ts';
import { findEvent, listEvents } from './events/event-repository.ts';
import { findApproval } from './approvals/approval-repository.ts';
import {
  approvalDetailView,
  approvalListView,
  approvalSummaryView,
  standingApprovalListView,
} from './approvals/approval-views.ts';
import { createBudgetGuard, settleOrphanedReservations } from './costs/budget-guard.ts';
import { priceList } from './costs/cost-repository.ts';
import { costOverviewView, isPeriod } from './costs/cost-views.ts';
import type { ModelConnectors } from './models/connector.ts';
import { connectorsFromEnv } from './models/connectors/connector-config.ts';
import { SIMULATED_CONNECTORS } from './connectors/simulated.ts';
import { registerPurchasingRoutes, stockTile } from './purchasing/purchasing-routes.ts';
import { registerSalesRoutes } from './sales/sales-routes.ts';
import { DEFAULT_SIMULATION_MODULES } from './bank/bank-module.ts';
import { registerLedgerRoutes } from './ledger/ledger-routes.ts';
import { createModelLayer, type ModelLayer } from './models/model-layer.ts';
import {
  createAgentRuntime,
  type AgentRuntime,
  type AgentRuntimeOptions,
} from './agents/agent-runtime.ts';
import { agentDetailView, orgChartAgentsView } from './agents/agent-views.ts';
import { createHiringService } from './agent-catalog/hiring.ts';
import { confirmProposal } from './chat/chat-proposals.ts';
import { createChatService } from './chat/chat-service.ts';
import {
  chatOverviewView,
  directConversationView,
  knowledgeConversationView,
} from './chat/chat-views.ts';
import { registerDevTestModelRoute } from './agents/dev-test-model.ts';
import { createInboxService, type InboxService } from './inbox/inbox-service.ts';
import { anomalyListView, mailboxView } from './inbox/inbox-views.ts';
import { listCategories, listMailGroups, loadDecisionSettings } from './inbox/inbox-repository.ts';
import { loadModelSettings, loadPlaceholderSettings } from './models/model-settings-repository.ts';
import { rightsAuthorizer } from './permissions/authorizer.ts';
import {
  createPlaceholderFilter,
  defaultGlossarySources,
} from './placeholders/placeholder-filter.ts';
import { supplierGlossary } from './purchasing/purchasing-glossary.ts';
import { customerGlossary } from './market/market-glossary.ts';
import { orderBookTile, salesBookTile } from './market/market-repository.ts';
import { machineTiles } from './production/production-repository.ts';
import { findRun } from './simulation/simulation-repository.ts';
import { registerProductionRoutes } from './production/production-routes.ts';
import { registerVentureRoutes } from './ventures/venture-routes.ts';
import {
  auditVisibility,
  ownPermissionsView,
  actorPermissionsView,
  rolesView,
} from './permissions/permission-views.ts';
import { loadHolder } from './permissions/permission-repository.ts';
import type { RouteAccess } from './permissions/route-access.ts';
import { startInboxSweep } from './inbox/inbox-sweep.ts';
import { startDeadlineSweep } from './tasks/deadline-sweep.ts';
import {
  countOpenAssigned,
  findTaskRow,
  listGoals,
  listTaskTypes,
} from './tasks/task-repository.ts';
import { commissionsView } from './tasks/commission-repository.ts';
import { goalDetailView, goalsView } from './goals/goal-repository.ts';
import { canvasLayoutView } from './canvas/canvas-repository.ts';
import { taskDetailView, taskListView, taskSetupView } from './tasks/task-views.ts';
import { createDemoTenant, type DemoTenant, type DemoTenantOptions } from './demo/demo-tenant.ts';
import { DEMO_LABEL } from './demo/demo-content.ts';
import { signUp } from './tenants/sign-up.ts';
import { findTenantView } from './tenants/tenant-repository.ts';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Routes are protected unless they say otherwise. */
    public?: boolean;
    /** Permission check of a protected route (Task_06); missing means refused. */
    access?: RouteAccess;
  }
  interface FastifyRequest {
    auth: SessionIdentity | null;
  }
  interface FastifyInstance {
    /** Every registered route, used by the test that finds unprotected routes. */
    routeCatalog: RouteEntry[];
    /** The one way to an AI model (Task_09); later tasks call `app.models.call`. */
    models: ModelLayer;
    /** The agent runtime (Task_12); tests call `app.agents.tick()`. */
    agents: AgentRuntime;
    /**
     * Mailbox and decision AI (Task_14). `receive` is the inbound interface for
     * messages from outside; in version 1 only the simulation calls it.
     */
    inbox: InboxService;
    /** Nacharbeit Demo-Firma: the demo company, null when it is switched off. */
    demoTenant: DemoTenant | null;
    /** Task_17: scenarios, the step of the simulation clock and the reset; tests call `step`. */
    simulation: Simulation;
    /** Task_17: connections to the outside, locked to the simulated variants in a simulation. */
    connectors: ConnectorRegistry;
  }
}

export interface RouteEntry {
  method: string;
  url: string;
  public: boolean;
  access?: RouteAccess;
}

export type App = FastifyInstance;

/** How often the server routes pending messages and computes anomalies (Task_14). */
export const INBOX_SWEEP_INTERVAL_MS = 60_000;

export interface AppOptions {
  appDatabaseUrl: string;
  secureCookies: boolean;
  logger: boolean;
  /** Source of time; the system clock unless a test or the simulation passes another. */
  clock?: Clock;
  /** Permission check of the action catalog (default: the rights model, `rightsAuthorizer`). */
  authorize?: Authorizer;
  /** Runs the deadline run of tasks in the background (the server does; tests call it directly). */
  deadlineSweep?: boolean;
  /** Connections to AI models (Task_09); default: from the environment (`.env`). */
  modelConnectors?: ModelConnectors;
  /**
   * Settles reservations of model costs left open by a stopped server (Task_11).
   * Only the server at its start: tests share one database across processes.
   */
  settleOrphanedReservations?: boolean;
  /**
   * Agent runtime (Task_12): `tick` runs the wake tick in the background (the
   * server does; tests call `app.agents.tick()`); the rest is for tests only.
   */
  agentRuntime?: Pick<AgentRuntimeOptions, 'leaseOwner' | 'crashAfter'> & { tick?: boolean };
  /**
   * Development only (docs/testing.md): a route that scripts the test model.
   * Never set in production; `main.ts` sets it from I4_DEV_TEST_MODEL_SCRIPT.
   */
  devTestModelScript?: boolean;
  /**
   * Development only (Task_14): a route that feeds a message from outside into
   * the inbound interface of the logged-in company, for the browser check.
   * Never set in production; `main.ts` sets it with I4_DEV_TEST_MODEL_SCRIPT.
   */
  devInbound?: boolean;
  /**
   * Runs the routing of pending messages and the anomaly rules in the background,
   * every `INBOX_SWEEP_INTERVAL_MS` or at the given interval (browser tests).
   */
  inboxSweep?: boolean | { intervalMs: number };
  /** Task_15: folder of the agent templates (default: apps/server/agent-templates). */
  agentTemplatesDir?: string;
  /** Task_16: folder of the document types (default: apps/server/document-types). */
  documentTypesDir?: string;
  /**
   * Nacharbeit Demo-Firma: builds the demo company at the start (after
   * `app.ready()`, in the background) and offers its accounts on the login page.
   * `main.ts` sets it from I4_DEMO_TENANT (`loadDemoConfig`); tests only on purpose.
   */
  demoTenant?: DemoTenantOptions;
  /**
   * Task_17: steps the companies whose simulation clock runs, at their tempo
   * (the server does; tests call `app.simulation.step`).
   */
  simulationDriver?: boolean;
  /** Task_17: modules of the outside world (Tasks 18 to 21 add theirs; tests pass probes). */
  simulationModules?: readonly SimulationModule[];
  /** Task_17: folder of the scenarios (default: apps/server/scenarios). */
  scenariosDir?: string;
  /**
   * Task_17: variants of the connections to the outside (Tasks 18 to 21 add the
   * simulated ones). Whatever is passed, a simulated company gets only those.
   */
  connectors?: Parameters<typeof createConnectorRegistry>[0];
}

export async function buildApp(options: AppOptions): Promise<App> {
  const database = connectDatabase(options.appDatabaseUrl);
  const { db } = database;
  const clock = options.clock ?? systemClock;
  // Task_17/18: the connections to the outside world; without own ones (tests) the
  // simulated variants of version 1 (the bank).
  const outside = createConnectorRegistry(
    options.connectors ?? { simulated: SIMULATED_CONNECTORS },
  );
  const catalog = buildActionCatalog({
    clock,
    connectors: outside,
    authorize: options.authorize ?? rightsAuthorizer,
    documentTypesDir: options.documentTypesDir,
    agentTemplatesDir: options.agentTemplatesDir,
  });
  const app = Fastify({ logger: options.logger, exposeHeadRoutes: false });

  app.decorate('routeCatalog', [] as RouteEntry[]);
  const connectors = options.modelConnectors ?? connectorsFromEnv();
  let demo: DemoTenant | null = null;
  const models = createModelLayer({
    db,
    catalog,
    connectors,
    log: (entry) => app.log.info({ modelCall: entry }, 'model call'),
    // Task_10: placeholders on the way out, plain text on the way back.
    filters: [
      createPlaceholderFilter({
        db,
        catalog,
        glossary: [...defaultGlossarySources, supplierGlossary, customerGlossary],
      }),
    ],
    // Task_11: price, budgets and reservation before the call, booking after it.
    guard: createBudgetGuard({ db, catalog, clock }),
    // Nachtrag des Nutzers: the public demo company in production, test model only.
    testModelOnly: (tenantId) => demo?.testModelOnly(tenantId) ?? false,
  });
  if (options.settleOrphanedReservations) await settleOrphanedReservations(db, catalog);
  app.decorate('models', models);
  const inbox = createInboxService({ db, catalog, models, clock });
  app.decorate('inbox', inbox);
  const agents = createAgentRuntime({
    db,
    catalog,
    models,
    clock,
    rateRisk: (tenantId, call) => inbox.rateRisk(tenantId, call),
    ...options.agentRuntime,
    onError: (error) => app.log.error(error),
  });
  app.decorate('agents', agents);
  const hiring = createHiringService({ db, catalog, templatesDir: options.agentTemplatesDir });
  demo = options.demoTenant
    ? createDemoTenant(
        {
          db,
          catalog,
          clock,
          inbox,
          hiring,
          agentTemplatesDir: options.agentTemplatesDir,
          log: {
            info: (message) => app.log.info(message),
            error: (error, message) => app.log.error(error, message),
          },
        },
        options.demoTenant,
      )
    : null;
  app.decorate('demoTenant', demo);
  const simulation = createSimulation({
    db,
    catalog,
    clock,
    hiring,
    inbox,
    agents,
    models,
    modules: options.simulationModules ?? DEFAULT_SIMULATION_MODULES,
    scenariosDir: options.scenariosDir,
    agentTemplatesDir: options.agentTemplatesDir,
    onError: (error) => app.log.error(error),
  });
  app.decorate('simulation', simulation);
  app.decorate('connectors', outside);
  if (options.simulationDriver) {
    const stop = simulation.startDriver();
    app.addHook('onClose', async () => stop());
  }
  if (demo) {
    // Built in the background: the server answers while the demo is being built.
    app.addHook('onReady', async () => void demo.ready());
    app.addHook('preClose', async () => void (await demo.ready()));
  }
  if (options.agentRuntime?.tick) {
    const stop = agents.start();
    app.addHook('onClose', async () => stop());
  }
  app.addHook('onRoute', (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) {
      app.routeCatalog.push({
        method,
        url: route.url,
        public: route.config?.public === true,
        access: route.config?.access,
      });
    }
  });
  if (options.inboxSweep) {
    const stop = startInboxSweep(
      async () => {
        await inbox.classifyPending();
        await inbox.sweepAnomalies();
      },
      typeof options.inboxSweep === 'object'
        ? options.inboxSweep.intervalMs
        : INBOX_SWEEP_INTERVAL_MS,
      (error) => app.log.error(error),
    );
    app.addHook('onClose', async () => stop());
  }
  if (options.deadlineSweep) {
    const stop = startDeadlineSweep(db, catalog, clock, (error) => app.log.error(error));
    app.addHook('onClose', async () => stop());
  }
  app.addHook('onClose', () => database.close());

  await app.register(cookie);
  app.decorateRequest('auth', null);

  // Central authentication: every route is protected unless marked public.
  app.addHook('onRequest', async (request, reply) => {
    if (!request.routeOptions.url || request.routeOptions.config.public) return;
    const token = request.cookies[SESSION_COOKIE];
    request.auth = token ? await findSession(db, clock, token) : null;
    if (!request.auth) return sendError(reply, 401, { error: 'unauthenticated' });
    // Central permission check (Task_06): default deny for undeclared routes.
    if (!(await mayEnter(request, request.routeOptions.config.access))) {
      return sendError(reply, 403, { error: 'forbidden' });
    }
  });

  /** Whether the logged-in actor passes the declared access of the route. */
  async function mayEnter(request: FastifyRequest, access: RouteAccess | undefined) {
    if (access === undefined) return false;
    if (access === 'authenticated') return true;
    const actor = { kind: 'human' as const, id: authOf(request).actorId };
    return inTenant(db, request, async (scope) => {
      if ('action' in access) {
        if (!catalog.get(access.action)) return false;
        return (await catalog.check(scope, { actor }, access.action)).allowed;
      }
      const holder = await loadHolder(scope, actor);
      return holder !== null && checkPermission(holder, access.permission, [], []).allowed;
    });
  }

  app.setNotFoundHandler((_request, reply) => sendError(reply, 404, { error: 'not_found' }));
  app.setErrorHandler((error: { statusCode?: number }, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500)
      return sendError(reply, status, { error: 'validation_failed' });
    request.log.error(error);
    return sendError(reply, 500, { error: 'internal_error' });
  });

  const cookieOptions = {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: options.secureCookies,
    maxAge: SESSION_LIFETIME_HOURS * 60 * 60,
  };

  app.get('/api/health', { config: { public: true } }, async () => ({ status: 'ok' }));

  app.post('/api/tenants', { config: { public: true } }, async (request, reply) => {
    // The address of the demo company stays free for it, whether it is on or not.
    const label = (request.body as { mailDomainLabel?: unknown } | null)?.mailDomainLabel;
    if (typeof label === 'string' && label.trim().toLowerCase() === DEMO_LABEL) {
      return sendValidationError(reply, { mailDomainLabel: 'taken' });
    }
    // Task_17: a company may start from a scenario of the simulation.
    const { scenario, seed, comparison, ...signUpInput } = bodyObject(request.body);
    const outcome =
      scenario === undefined || scenario === null || scenario === ''
        ? await signUp(db, catalog, clock, request.body)
        : await simulation.startFromScenario({
            scenarioCode: String(scenario),
            account: signUpInput,
            ...(typeof seed === 'string' && seed !== '' ? { seed } : {}),
            // Task_28: the comparison firms start with it.
            ...(comparison === true ? { comparison: true } : {}),
          });
    if (outcome.status === 'invalid') return sendValidationError(reply, outcome.errors);
    if (outcome.status !== 'done') return sendError(reply, 403, { error: 'forbidden' });
    reply.setCookie(SESSION_COOKIE, outcome.token, cookieOptions);
    const view = await sessionView(db, outcome.tenantId, outcome.actorId);
    return reply.code(201).send(view);
  });

  if (demo) {
    // Public, but only while the demo is on and built; otherwise it reveals nothing.
    app.get('/api/demo-access', { config: { public: true } }, async (_request, reply) => {
      const view = demo.accessView();
      if (view) return view;
      // Still building: the login page asks again a few times.
      if (demo.building()) return sendError(reply, 503, { error: 'demo_building' });
      return sendError(reply, 404, { error: 'not_found' });
    });
  }

  app.post('/api/session', { config: { public: true } }, async (request, reply) => {
    const input = validateLoginInput(request.body);
    if (!input.ok) return sendValidationError(reply, input.errors);
    const success = await login(db, clock, input.value);
    if (!success) return sendError(reply, 401, { error: 'invalid_credentials' });
    reply.setCookie(SESSION_COOKIE, success.token, cookieOptions);
    return sessionView(db, success.tenantId, success.actorId);
  });

  const anyone = { config: { access: 'authenticated' as const } };
  const action = (name: string) => ({ config: { access: { action: name } } });

  app.get('/api/session', anyone, async (request, reply) => {
    const auth = authOf(request);
    const view = await sessionView(db, auth.tenantId, auth.actorId);
    return view ?? sendError(reply, 401, { error: 'unauthenticated' });
  });

  app.delete('/api/session', anyone, async (request, reply) => {
    const auth = authOf(request);
    await inTenant(db, request, (scope) => logout(scope, clock, auth));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.code(204).send();
  });

  app.get('/api/tenant', anyone, async (request, reply) => {
    const tenant = await inTenant(db, request, findTenantView);
    return tenant ?? sendError(reply, 404, { error: 'not_found' });
  });

  // The org chart is readable for everybody logged in (Task_05); it shows no protected fields.
  app.get('/api/actors', anyone, async (request) => inTenant(db, request, listActors));

  app.get<{ Params: { id: string } }>('/api/actors/:id', anyone, async (request, reply) => {
    const actor = await inTenant(db, request, (scope) => findActor(scope, request.params.id));
    return actor ?? sendError(reply, 404, { error: 'not_found' });
  });

  // Org chart (Task_05): the tree from the top, or a branch (`root`) loaded on demand.
  app.get<{ Querystring: { root?: string; depth?: string } }>(
    '/api/org-chart',
    anyone,
    async (request, reply) => {
      const { root, depth: depthText } = request.query;
      const depth = depthText === undefined ? ORG_CHART_DEFAULT_DEPTH : Number(depthText);
      if (!Number.isInteger(depth) || depth < 1 || depth > ORG_CHART_MAX_DEPTH) {
        return sendValidationError(reply, { depth: 'invalid_format' });
      }
      if (root !== undefined && !isUuid(root)) return sendError(reply, 404, { error: 'not_found' });
      const invocation = { actor: { kind: 'human' as const, id: authOf(request).actorId } };
      const view = await inTenant(db, request, async (scope): Promise<OrgChartView | null> => {
        const tree = buildOrgTree(await listActors(scope), { rootId: root?.toLowerCase(), depth });
        if (!tree && root !== undefined) return null;
        const allowed = async (name: string) =>
          (await catalog.check(scope, invocation, name)).allowed;
        return {
          root: tree,
          units: await listOrgUnits(scope),
          permissions: {
            createActor: await allowed('actor.create'),
            moveActor: await allowed('actor.move'),
            deactivateActor: await allowed('actor.deactivate'),
            createOrgUnit: await allowed('org_unit.create'),
          },
          agents: await orgChartAgentsView(scope, allowed),
        };
      });
      return view ?? sendError(reply, 404, { error: 'not_found' });
    },
  );

  // Agents (Task_12): definition, runs, emergency stop, messages.
  app.get<{ Params: { id: string } }>('/api/agents/:id', anyone, async (request, reply) => {
    if (!isUuid(request.params.id)) return sendError(reply, 404, { error: 'not_found' });
    const invocation = { actor: { kind: 'human' as const, id: authOf(request).actorId } };
    const view = await inTenant(db, request, async (scope) =>
      agentDetailView(
        scope,
        request.params.id.toLowerCase(),
        async (name) => (await catalog.check(scope, invocation, name)).allowed,
      ),
    );
    return view ?? sendError(reply, 404, { error: 'not_found' });
  });

  app.post<{ Params: { id: string } }>(
    '/api/agents/:id/profile',
    action('agent.configure'),
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const outcome = await runAction(catalog, request, reply, 'agent.configure', {
        ...body,
        actorId: request.params.id,
      });
      if (!outcome) return reply;
      return { agentId: request.params.id };
    },
  );

  // Task_15: the agent catalog and hiring from it (each step with its approval).
  app.get('/api/agent-catalog', anyone, async (request) => {
    const auth = authOf(request);
    return hiring.catalogView(auth.tenantId, auth.actorId);
  });

  app.post('/api/agent-catalog/hire', action('actor.create'), async (request, reply) => {
    const auth = authOf(request);
    const result = await hiring.hire(auth.tenantId, auth.actorId, request.body);
    if (result.status === 'invalid') return sendValidationError(reply, result.errors);
    if (result.status === 'denied') return sendError(reply, 403, { error: 'forbidden' });
    return reply.code(result.hiring.state === 'ready' ? 201 : 202).send({ hiring: result.hiring });
  });

  app.post('/api/agent-stops', action('agent.stop'), async (request, reply) => {
    const outcome = await runAction<{ stopId: string }>(
      catalog,
      request,
      reply,
      'agent.stop',
      request.body,
    );
    if (!outcome) return reply;
    // Not-Aus: a model call that hangs right now is aborted at once.
    await agents.abortStopped(authOf(request).tenantId);
    return reply.code(201).send({ stopId: outcome.stopId });
  });

  app.post<{ Params: { id: string } }>(
    '/api/agent-stops/:id/resume',
    action('agent.resume'),
    async (request, reply) => {
      const outcome = await runAction(catalog, request, reply, 'agent.resume', {
        stopId: request.params.id,
      });
      if (!outcome) return reply;
      return { stopId: request.params.id };
    },
  );

  app.post(
    '/api/agent-runtime-settings',
    action('agent_runtime.configure'),
    async (request, reply) => {
      const outcome = await runAction(
        catalog,
        request,
        reply,
        'agent_runtime.configure',
        request.body,
      );
      if (!outcome) return reply;
      return outcome;
    },
  );

  app.post('/api/messages', action('message.send'), async (request, reply) => {
    const outcome = await runAction<{ messageId: string }>(
      catalog,
      request,
      reply,
      'message.send',
      request.body,
    );
    if (!outcome) return reply;
    return reply.code(201).send({ messageId: outcome.messageId });
  });

  // Central chat (Task_13): the company knowledge and conversations with actors.
  const chat = createChatService({ db, catalog, models });
  const may = (request: FastifyRequest, scope: TenantScope, name: string) =>
    catalog
      .check(scope, { actor: { kind: 'human', id: authOf(request).actorId } }, name)
      .then((decision) => decision.allowed);

  app.get('/api/chat', anyone, async (request) =>
    inTenant(db, request, async (scope) =>
      chatOverviewView(scope, authOf(request).actorId, {
        canAsk: await may(request, scope, 'chat.ask'),
        canSend: await may(request, scope, 'message.send'),
      }),
    ),
  );

  const knowledgeView = (request: FastifyRequest) =>
    inTenant(db, request, async (scope) =>
      knowledgeConversationView(
        scope,
        authOf(request).actorId,
        await may(request, scope, 'chat.ask'),
      ),
    );

  app.get('/api/chat/knowledge', anyone, async (request) => knowledgeView(request));

  app.post('/api/chat/knowledge', action('chat.ask'), async (request, reply) => {
    const auth = authOf(request);
    const outcome = await chat.ask(auth.tenantId, auth.actorId, bodyObject(request.body));
    if (outcome.status === 'invalid') return sendValidationError(reply, outcome.errors);
    if (outcome.status !== 'done') return sendError(reply, 403, { error: 'forbidden' });
    return reply.code(201).send(await knowledgeView(request));
  });

  app.get<{ Params: { id: string } }>('/api/chat/with/:id', anyone, async (request, reply) => {
    if (!isUuid(request.params.id)) return sendError(reply, 404, { error: 'not_found' });
    const view = await inTenant(db, request, async (scope) =>
      directConversationView(
        scope,
        authOf(request).actorId,
        request.params.id.toLowerCase(),
        await may(request, scope, 'message.send'),
      ),
    );
    return view ?? sendError(reply, 404, { error: 'not_found' });
  });

  app.post<{ Params: { id: string } }>(
    '/api/chat/proposals/:id/confirm',
    // The proposed action itself checks the rights of the asker (task or venture).
    action('chat_proposal.settle'),
    async (request, reply) => {
      const auth = authOf(request);
      if (!isUuid(request.params.id)) return sendError(reply, 404, { error: 'not_found' });
      const outcome = await confirmProposal(
        db,
        catalog,
        auth.tenantId,
        auth.actorId,
        request.params.id.toLowerCase(),
        bodyObject(request.body),
      );
      if (outcome.status === 'not_found') return sendError(reply, 404, { error: 'not_found' });
      if (outcome.status === 'invalid') return sendValidationError(reply, outcome.errors);
      if (outcome.status === 'denied') return sendError(reply, 403, { error: 'forbidden' });
      const view = await knowledgeView(request);
      return reply.code(outcome.status === 'pending_approval' ? 202 : 200).send(view);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/chat/proposals/:id/dismiss',
    action('chat_proposal.settle'),
    async (request, reply) => {
      const outcome = await runAction(catalog, request, reply, 'chat_proposal.settle', {
        entryId: request.params.id,
        decision: 'dismissed',
      });
      if (!outcome) return reply;
      return knowledgeView(request);
    },
  );

  if (options.devTestModelScript) registerDevTestModelRoute(app, connectors.test);

  // Mailbox and decision AI (Task_14).
  app.get('/api/mailbox', anyone, async (request) =>
    inTenant(db, request, async (scope) =>
      mailboxView(scope, authOf(request).actorId, {
        send: await may(request, scope, 'message.send'),
        configure: await may(request, scope, 'mail_group.create'),
      }),
    ),
  );

  app.post('/api/mail', action('message.send'), async (request, reply) => {
    const auth = authOf(request);
    const outcome = await inbox.send(auth.tenantId, auth.actorId, bodyObject(request.body));
    if (outcome.status === 'invalid') return sendValidationError(reply, outcome.errors);
    if (outcome.status !== 'done') return sendError(reply, 403, { error: 'forbidden' });
    return reply.code(201).send({ messageId: outcome.result.messageId });
  });

  app.get(
    '/api/inbox-settings',
    { config: { access: { permission: 'inbox.configure' } } },
    async (request) =>
      inTenant(db, request, async (scope) => ({
        groups: await listMailGroups(scope),
        categories: await listCategories(scope),
        decision: await loadDecisionSettings(scope),
      })),
  );

  // B7: the settings page reads both parts at once, each only with its right.
  app.get('/api/settings/inbox', anyone, async (request, reply) => {
    const view = await inTenant(db, request, async (scope) => {
      const inbox = await may(request, scope, 'mail_group.create');
      const decision = await may(request, scope, 'decision_settings.update');
      if (!inbox && !decision) return null;
      return {
        permissions: { inbox, decision },
        inbox: inbox
          ? {
              groups: (await listMailGroups(scope)).map((group) => ({
                id: group.id,
                name: group.name,
                email: group.email,
                orgUnitId: group.orgUnitId,
                goalId: group.goalId,
              })),
              categories: (await listCategories(scope)).map((category) => ({
                id: category.id,
                groupId: category.groupId,
                code: category.code,
                name: category.name,
                description: category.description,
                typeCode: category.taskTypeCode ?? GENERAL_TASK_TYPE,
                goalId: category.goalId,
              })),
              units: await listOrgUnits(scope),
              goals: await listGoals(scope),
              types: (await listTaskTypes(scope)).map((type) => ({
                code: type.code,
                name: type.name,
              })),
            }
          : null,
        decision: decision
          ? {
              settings: await loadDecisionSettings(scope),
              actions: catalog
                .describe()
                .filter(
                  (entry) => !(SYSTEM_PERMISSIONS as readonly string[]).includes(entry.permission),
                )
                .map((entry) => entry.name)
                .sort(),
            }
          : null,
      } satisfies InboxSettingsPageView;
    });
    if (!view) return sendError(reply, 403, { error: 'forbidden' });
    return view;
  });

  app.post('/api/mail-groups', action('mail_group.create'), async (request, reply) => {
    const outcome = await runAction<{ groupId: string; email: string }>(
      catalog,
      request,
      reply,
      'mail_group.create',
      request.body,
    );
    if (!outcome) return reply;
    return reply.code(201).send(outcome);
  });

  app.post('/api/message-categories', action('message_category.create'), async (request, reply) => {
    const outcome = await runAction<{ categoryId: string }>(
      catalog,
      request,
      reply,
      'message_category.create',
      request.body,
    );
    if (!outcome) return reply;
    return reply.code(201).send(outcome);
  });

  app.post('/api/decision-settings', action('decision_settings.update'), async (request, reply) => {
    const outcome = await runAction(
      catalog,
      request,
      reply,
      'decision_settings.update',
      request.body,
    );
    if (!outcome) return reply;
    return outcome;
  });

  app.get('/api/anomalies', anyone, async (request) =>
    inTenant(db, request, (scope) => anomalyListView(scope, authOf(request).actorId)),
  );

  if (options.devInbound) {
    // Development only: the logged-in company receives a message from outside.
    app.post('/api/dev/inbound-messages', anyone, async (request, reply) => {
      const outcome = await inbox.receive(authOf(request).tenantId, bodyObject(request.body));
      if (outcome.status === 'invalid') return sendValidationError(reply, outcome.errors);
      if (outcome.status !== 'done') return sendError(reply, 403, { error: 'forbidden' });
      return reply.code(201).send({ messageId: outcome.result.messageId });
    });
  }

  app.post('/api/actors', action('actor.create'), async (request, reply) => {
    const outcome = await runAction<{ actorId: string }>(
      catalog,
      request,
      reply,
      'actor.create',
      request.body,
    );
    if (!outcome) return reply;
    const actor = await inTenant(db, request, (scope) => findActor(scope, outcome.actorId));
    return reply.code(201).send({ actor });
  });

  app.post<{ Params: { id: string } }>(
    '/api/actors/:id/move',
    action('actor.move'),
    async (request, reply) => {
      const input = { ...bodyObject(request.body), actorId: request.params.id };
      const outcome = await runAction<{ actorId: string }>(
        catalog,
        request,
        reply,
        'actor.move',
        input,
      );
      if (!outcome) return reply;
      return { actor: await inTenant(db, request, (scope) => findActor(scope, outcome.actorId)) };
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/actors/:id/deactivate',
    action('actor.deactivate'),
    async (request, reply) => {
      const input = { actorId: request.params.id };
      const outcome = await runAction<{ actorId: string }>(
        catalog,
        request,
        reply,
        'actor.deactivate',
        input,
      );
      if (!outcome) return reply;
      return { actor: await inTenant(db, request, (scope) => findActor(scope, outcome.actorId)) };
    },
  );

  app.post('/api/org-units', action('org_unit.create'), async (request, reply) => {
    const outcome = await runAction<{ orgUnitId: string }>(
      catalog,
      request,
      reply,
      'org_unit.create',
      request.body,
    );
    if (!outcome) return reply;
    const units = await inTenant(db, request, listOrgUnits);
    return reply.code(201).send(units.find((unit) => unit.id === outcome.orgUnitId));
  });

  // Tasks (Task_07): one's own and those one may see; every change is an action.
  app.get('/api/tasks', anyone, async (request) =>
    inTenant(db, request, (scope) => taskListView(scope, authOf(request).actorId)),
  );

  app.get('/api/tasks/summary', anyone, async (request) => ({
    open: await inTenant(db, request, (scope) => countOpenAssigned(scope, authOf(request).actorId)),
  }));

  app.get('/api/tasks/setup', anyone, async (request) =>
    inTenant(db, request, (scope) => taskSetupView(scope, authOf(request).actorId)),
  );

  app.get<{ Params: { id: string } }>('/api/tasks/:id', anyone, async (request, reply) => {
    const view = await inTenant(db, request, (scope) =>
      taskDetailView(scope, authOf(request).actorId, request.params.id),
    );
    return view ?? sendError(reply, 404, { error: 'not_found' });
  });

  app.post('/api/tasks', action('task.create'), async (request, reply) => {
    const outcome = await runAction<{ taskId: string }>(
      catalog,
      request,
      reply,
      'task.create',
      request.body,
    );
    if (!outcome) return reply;
    const view = await inTenant(db, request, (scope) =>
      taskDetailView(scope, authOf(request).actorId, outcome.taskId),
    );
    return reply.code(201).send(view ?? { id: outcome.taskId });
  });

  for (const step of ['accept', 'reject', 'start', 'document', 'complete', 'cancel'] as const) {
    const name = `task.${step}`;
    app.post<{ Params: { id: string } }>(
      `/api/tasks/:id/${step}`,
      action(name),
      async (request, reply) => {
        const input = { ...bodyObject(request.body), taskId: request.params.id };
        const outcome = await runAction<{ taskId: string }>(catalog, request, reply, name, input);
        if (!outcome) return reply;
        const view = await inTenant(db, request, (scope) =>
          taskDetailView(scope, authOf(request).actorId, outcome.taskId),
        );
        // After a rejection the task may no longer be visible to the one who rejected it.
        return view ?? { id: outcome.taskId };
      },
    );
  }

  app.post('/api/goals', action('goal.create'), async (request, reply) => {
    const outcome = await runAction<{ goalId: string }>(
      catalog,
      request,
      reply,
      'goal.create',
      request.body,
    );
    if (!outcome) return reply;
    const setup = await inTenant(db, request, (scope) =>
      taskSetupView(scope, authOf(request).actorId),
    );
    return reply.code(201).send(setup.goals.find((goal) => goal.id === outcome.goalId));
  });

  // Task_38: the shared arrangement of the canvas (the own view lies in the browser).
  app.get('/api/canvas', anyone, async (request) =>
    inTenant(db, request, (scope) => canvasLayoutView(scope, authOf(request).actorId)),
  );

  app.post('/api/canvas', action('canvas.arrange'), async (request, reply) => {
    const outcome = await runAction(catalog, request, reply, 'canvas.arrange', request.body);
    if (!outcome) return reply;
    return inTenant(db, request, (scope) => canvasLayoutView(scope, authOf(request).actorId));
  });

  // Task_37: the goal tree with responsible positions.
  app.get('/api/goals', anyone, async (request) =>
    inTenant(db, request, (scope) => goalsView(scope, authOf(request).actorId)),
  );

  app.get<{ Params: { id: string } }>('/api/goals/:id', anyone, async (request, reply) => {
    const view = await inTenant(db, request, (scope) =>
      goalDetailView(scope, authOf(request).actorId, request.params.id),
    );
    return view ?? sendError(reply, 404, { error: 'not_found' });
  });

  const goalRoutes = [
    ['move', 'goal.move'],
    ['state', 'goal.set_state'],
    ['owners', 'goal.assign_owner'],
  ] as const;
  for (const [path, name] of goalRoutes) {
    app.post<{ Params: { id: string } }>(
      `/api/goals/:id/${path}`,
      action(name),
      async (request, reply) => {
        const input = { ...bodyObject(request.body), goalId: request.params.id };
        const outcome = await runAction(catalog, request, reply, name, input);
        if (!outcome) return reply;
        return inTenant(db, request, (scope) => goalsView(scope, authOf(request).actorId));
      },
    );
  }

  app.post<{ Params: { id: string; actorId: string } }>(
    '/api/goals/:id/owners/:actorId/delete',
    action('goal.unassign_owner'),
    async (request, reply) => {
      const input = { goalId: request.params.id, actorId: request.params.actorId };
      const outcome = await runAction(catalog, request, reply, 'goal.unassign_owner', input);
      if (!outcome) return reply;
      return inTenant(db, request, (scope) => goalsView(scope, authOf(request).actorId));
    },
  );

  app.post('/api/task-types', action('task_type.create'), async (request, reply) => {
    const outcome = await runAction<{ code: string }>(
      catalog,
      request,
      reply,
      'task_type.create',
      request.body,
    );
    if (!outcome) return reply;
    const setup = await inTenant(db, request, (scope) =>
      taskSetupView(scope, authOf(request).actorId),
    );
    return reply.code(201).send(setup.types.find((type) => type.code === outcome.code));
  });

  /**
   * Runs an action for the logged-in human. Sends the error itself and returns
   * null when the action did not run; otherwise returns the result of the action.
   */
  async function runAction<Result>(
    actions: ActionCatalog,
    request: FastifyRequest,
    reply: FastifyReply,
    name: string,
    input: unknown,
  ): Promise<Result | null> {
    const auth = authOf(request);
    const outcome = await actions.run(
      db,
      auth.tenantId,
      { actor: { kind: 'human', id: auth.actorId } },
      name,
      input,
    );
    if (outcome.status === 'done') return outcome.result as Result;
    if (outcome.status === 'pending_approval') {
      // Task_08: filed as a request; it runs once a human approved it.
      const approval = await inTenant(db, request, (scope) =>
        approvalDetailView(scope, auth.actorId, outcome.approvalId, (action) =>
          secretFieldsOf(actions, action),
        ),
      );
      await reply.code(202).send({ approval });
      return null;
    }
    if (outcome.status === 'invalid') await sendValidationError(reply, outcome.errors);
    else if (
      outcome.status === 'denied' &&
      (EXPLAINED_DENIALS as readonly string[]).includes(outcome.reason)
    )
      await sendError(reply, 403, { error: 'forbidden', reason: outcome.reason });
    else await sendError(reply, 403, { error: 'forbidden' });
    return null;
  }

  // Task_17: the simulation clock of the control room.
  registerSimulationRoutes(app, {
    db,
    simulation,
    anyone,
    action,
    inRequest: (request, fn) => inTenant(db, request, fn),
    identityOf: authOf,
    runAction: (request, reply, name, input) => runAction(catalog, request, reply, name, input),
    setSession: (reply, token) => reply.setCookie(SESSION_COOKIE, token, cookieOptions),
    sessionView: (tenantId, actorId) => sessionView(db, tenantId, actorId),
    validationError: sendValidationError,
    error: sendError,
    mayReadLedger: async (scope, actorId) =>
      (await catalog.check(scope, { actor: { kind: 'human', id: actorId } }, 'ledger.view'))
        .allowed,
    stockTile: async (scope, actorId) =>
      (await catalog.check(scope, { actor: { kind: 'human', id: actorId } }, 'stock.view')).allowed
        ? stockTile(scope)
        : null,
    orderBookTile: async (scope, actorId) =>
      (
        await catalog.check(
          scope,
          { actor: { kind: 'human', id: actorId } },
          'customer_request.view',
        )
      ).allowed
        ? orderBookTile(scope)
        : null,
    salesBookTile: async (scope, actorId) =>
      (await catalog.check(scope, { actor: { kind: 'human', id: actorId } }, 'sales_order.view'))
        .allowed
        ? salesBookTile(scope)
        : null,
    machineTiles: (scope, actorId, now, timeZone) =>
      machineTiles(scope, { kind: 'human', id: actorId }, now, timeZone),
  });

  // Task_18: ledger, open items, payments and the statement of the simulated bank.
  registerLedgerRoutes(app, {
    catalog,
    action,
    inRequest: (request, fn) => inTenant(db, request, fn),
    identityOf: authOf,
    runAction: (request, reply, name, input) => runAction(catalog, request, reply, name, input),
  });

  // Task_19: stock, suppliers, orders, goods receipts and supplier invoices.
  registerPurchasingRoutes(app, {
    catalog,
    action,
    inRequest: (request, fn) => inTenant(db, request, fn),
    identityOf: authOf,
    runAction: (request, reply, name, input) => runAction(catalog, request, reply, name, input),
  });

  // Task_25: offers to customers.
  registerSalesRoutes(app, {
    catalog,
    action,
    inRequest: (request, fn) => inTenant(db, request, fn),
    identityOf: authOf,
    runAction: (request, reply, name, input) => runAction(catalog, request, reply, name, input),
    notFound: (reply) => sendError(reply, 404, { error: 'not_found' }),
  });

  // Task_21: machines, production orders, faults and maintenance.
  registerProductionRoutes(app, {
    catalog,
    anyone,
    inRequest: (request, fn) => inTenant(db, request, fn),
    identityOf: authOf,
    now: async (scope) => (await findRun(scope))?.simTime ?? clock.now(),
    runAction: (request, reply, name, input) => runAction(catalog, request, reply, name, input),
    notFound: (reply) => sendError(reply, 404, { error: 'not_found' }),
  });

  // Task_22: ventures through the stages of product development.
  registerVentureRoutes(app, {
    catalog,
    anyone,
    inRequest: (request, fn) => inTenant(db, request, fn),
    identityOf: authOf,
    runAction: (request, reply, name, input) => runAction(catalog, request, reply, name, input),
    notFound: (reply) => sendError(reply, 404, { error: 'not_found' }),
    documentTypesDir: options.documentTypesDir,
  });

  // Task_16: project rooms, their boards and handoff documents.
  registerProjectRoutes(app, {
    catalog,
    anyone,
    action,
    inRequest: (request, fn) => inTenant(db, request, fn),
    viewerOf: (request) => authOf(request).actorId,
    runAction,
    notFound: (reply) => sendError(reply, 404, { error: 'not_found' }),
    documentTypesDir: options.documentTypesDir,
  });

  // Permissions (Task_06): one's own, those of an actor, giving and taking them.
  app.get('/api/session/permissions', anyone, async (request) =>
    inTenant(db, request, (scope) => ownPermissionsView(scope, authOf(request).actorId)),
  );

  app.get<{ Params: { id: string } }>(
    '/api/actors/:id/permissions',
    // Own permissions for everybody, others' with `permission.read` for their place.
    anyone,
    async (request, reply) => {
      const result = await inTenant(db, request, (scope) =>
        actorPermissionsView(scope, authOf(request).actorId, request.params.id),
      );
      if (result === 'forbidden') return sendError(reply, 403, { error: 'forbidden' });
      return result ?? sendError(reply, 404, { error: 'not_found' });
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/actors/:id/permissions',
    action('permission.grant'),
    async (request, reply) => {
      const input = { ...bodyObject(request.body), actorId: request.params.id };
      const outcome = await runAction(catalog, request, reply, 'permission.grant', input);
      if (!outcome) return reply;
      const view = await inTenant(db, request, (scope) =>
        actorPermissionsView(scope, authOf(request).actorId, request.params.id),
      );
      return reply.code(201).send(view);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/actors/:id/permissions/revoke',
    action('permission.revoke'),
    async (request, reply) => {
      const input = { ...bodyObject(request.body), actorId: request.params.id };
      const outcome = await runAction(catalog, request, reply, 'permission.revoke', input);
      if (!outcome) return reply;
      return inTenant(db, request, (scope) =>
        actorPermissionsView(scope, authOf(request).actorId, request.params.id),
      );
    },
  );

  // Roles (Task_33): the roles of the company, new roles, their rights, the role of an actor.
  app.get('/api/roles', anyone, async (request) =>
    inTenant(db, request, (scope) => rolesView(scope, authOf(request).actorId)),
  );

  app.post('/api/roles', action('role.create'), async (request, reply) => {
    const outcome = await runAction<{ roleId: string }>(
      catalog,
      request,
      reply,
      'role.create',
      request.body,
    );
    if (!outcome) return reply;
    return reply
      .code(201)
      .send(await inTenant(db, request, (scope) => rolesView(scope, authOf(request).actorId)));
  });

  app.post<{ Params: { id: string } }>(
    '/api/roles/:id/entries',
    action('role.update'),
    async (request, reply) => {
      const input = { ...bodyObject(request.body), roleId: request.params.id };
      const outcome = await runAction(catalog, request, reply, 'role.update', input);
      if (!outcome) return reply;
      return inTenant(db, request, (scope) => rolesView(scope, authOf(request).actorId));
    },
  );

  // Task_34: access to a module as a level, for a role or as a special right of one actor.
  app.post<{ Params: { id: string } }>(
    '/api/roles/:id/access',
    action('role.set_access'),
    async (request, reply) => {
      const input = { ...bodyObject(request.body), roleId: request.params.id };
      const outcome = await runAction(catalog, request, reply, 'role.set_access', input);
      if (!outcome) return reply;
      return inTenant(db, request, (scope) => rolesView(scope, authOf(request).actorId));
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/actors/:id/access',
    action('actor.set_access'),
    async (request, reply) => {
      const input = { ...bodyObject(request.body), actorId: request.params.id };
      const outcome = await runAction(catalog, request, reply, 'actor.set_access', input);
      if (!outcome) return reply;
      return inTenant(db, request, (scope) => rolesView(scope, authOf(request).actorId));
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/actors/:id/role',
    action('actor.assign_role'),
    async (request, reply) => {
      const input = { ...bodyObject(request.body), actorId: request.params.id };
      const outcome = await runAction(catalog, request, reply, 'actor.assign_role', input);
      if (!outcome) return reply;
      return inTenant(db, request, (scope) =>
        actorPermissionsView(scope, authOf(request).actorId, request.params.id),
      );
    },
  );

  // Task_36: commission paths between roles; tasks and messages along them.
  app.get<{ Querystring: { roleId?: string } }>('/api/commissions', anyone, async (request) =>
    inTenant(db, request, (scope) =>
      commissionsView(scope, authOf(request).actorId, request.query.roleId ?? null),
    ),
  );

  app.post('/api/commission-paths', action('commission_path.create'), async (request, reply) => {
    const outcome = await runAction(
      catalog,
      request,
      reply,
      'commission_path.create',
      request.body,
    );
    if (!outcome) return reply;
    return reply
      .code(201)
      .send(
        await inTenant(db, request, (scope) =>
          commissionsView(scope, authOf(request).actorId, null),
        ),
      );
  });

  app.post<{ Params: { id: string } }>(
    '/api/commission-paths/:id/delete',
    action('commission_path.delete'),
    async (request, reply) => {
      const outcome = await runAction(catalog, request, reply, 'commission_path.delete', {
        pathId: request.params.id,
      });
      if (!outcome) return reply;
      return inTenant(db, request, (scope) =>
        commissionsView(scope, authOf(request).actorId, null),
      );
    },
  );

  // The run checks the path to the target role and says why it refuses
  // (`no_commission_path`); a check before the input would only say "forbidden".
  app.post('/api/commissions/tasks', anyone, async (request, reply) => {
    const outcome = await runAction<{ taskId: string }>(
      catalog,
      request,
      reply,
      'task.commission',
      request.body,
    );
    if (!outcome) return reply;
    const task = await inTenant(db, request, (scope) => findTaskRow(scope, outcome.taskId));
    return reply.code(201).send({ id: outcome.taskId, assigneeId: task?.assigneeId ?? null });
  });

  app.post('/api/commissions/messages', anyone, async (request, reply) => {
    const outcome = await runAction<{ messageId: string; recipientId: string }>(
      catalog,
      request,
      reply,
      'message.commission',
      request.body,
    );
    if (!outcome) return reply;
    return reply.code(201).send({ messageId: outcome.messageId, recipientId: outcome.recipientId });
  });

  // Approvals (Task_08): the inbox, the three outcomes, resubmitting, standing approvals.
  app.get('/api/approvals', anyone, async (request) =>
    inTenant(db, request, (scope) => approvalListView(scope, authOf(request).actorId)),
  );

  app.get('/api/approvals/summary', anyone, async (request) =>
    inTenant(db, request, (scope) => approvalSummaryView(scope, authOf(request).actorId)),
  );

  const approvalDetail = (request: FastifyRequest, id: string) =>
    inTenant(db, request, (scope) =>
      approvalDetailView(scope, authOf(request).actorId, id, (name) =>
        secretFieldsOf(catalog, name),
      ),
    );

  app.get<{ Params: { id: string } }>('/api/approvals/:id', anyone, async (request, reply) => {
    const view = await approvalDetail(request, request.params.id);
    return view ?? sendError(reply, 404, { error: 'not_found' });
  });

  for (const [path, name] of [
    ['approve', 'approval.approve'],
    ['reject', 'approval.reject'],
    ['request-revision', 'approval.request_revision'],
  ] as const) {
    app.post<{ Params: { id: string } }>(
      `/api/approvals/:id/${path}`,
      action(name),
      async (request, reply) => {
        // Only these fields: the decider comes from the session, never from the body.
        const body = bodyObject(request.body);
        const input = {
          approvalId: request.params.id,
          checksum: body.checksum,
          reason: body.reason,
        };
        const outcome = await runAction<{ approvalId: string }>(
          catalog,
          request,
          reply,
          name,
          input,
        );
        if (!outcome) return reply;
        // Task_15: a hiring from the catalog goes on once its agent exists.
        if (name === 'approval.approve') {
          await hiring.afterDecision(authOf(request).tenantId, outcome.approvalId);
        }
        return approvalDetail(request, outcome.approvalId);
      },
    );
  }

  app.post<{ Params: { id: string } }>(
    '/api/approvals/:id/resubmit',
    anyone,
    async (request, reply) => {
      const auth = authOf(request);
      const row = await inTenant(db, request, (scope) => findApproval(scope, request.params.id));
      if (!row || row.requesterId !== auth.actorId) {
        return sendError(reply, 403, { error: 'forbidden' });
      }
      const outcome = await catalog.run(
        db,
        auth.tenantId,
        { actor: { kind: 'human', id: auth.actorId }, revises: row.id },
        row.actionName,
        request.body,
      );
      if (outcome.status === 'pending_approval') {
        return reply
          .code(202)
          .send({ approval: await approvalDetail(request, outcome.approvalId) });
      }
      if (outcome.status === 'invalid') return sendValidationError(reply, outcome.errors);
      return sendError(reply, 403, { error: 'forbidden' });
    },
  );

  app.post('/api/approval-rules', action('approval_rule.create'), async (request, reply) => {
    const outcome = await runAction(catalog, request, reply, 'approval_rule.create', request.body);
    if (!outcome) return reply;
    return reply.code(201).send(outcome);
  });

  app.get('/api/standing-approvals', anyone, async (request) =>
    inTenant(db, request, async (scope) =>
      standingApprovalListView(scope, authOf(request).actorId, await companyNow(scope, clock)),
    ),
  );

  const standingView = async (request: FastifyRequest, id: string) => {
    const list = await inTenant(db, request, async (scope) =>
      standingApprovalListView(scope, authOf(request).actorId, await companyNow(scope, clock)),
    );
    return [...list.granted, ...list.received].find((item) => item.id === id);
  };

  app.post(
    '/api/standing-approvals',
    action('standing_approval.create'),
    async (request, reply) => {
      const outcome = await runAction<{ standingApprovalId: string }>(
        catalog,
        request,
        reply,
        'standing_approval.create',
        request.body,
      );
      if (!outcome) return reply;
      return reply.code(201).send(await standingView(request, outcome.standingApprovalId));
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/standing-approvals/:id/revoke',
    action('standing_approval.revoke'),
    async (request, reply) => {
      const input = { standingApprovalId: request.params.id };
      const outcome = await runAction<{ standingApprovalId: string }>(
        catalog,
        request,
        reply,
        'standing_approval.revoke',
        input,
      );
      if (!outcome) return reply;
      return standingView(request, outcome.standingApprovalId);
    },
  );

  app.post('/api/test-purchases', action('test_purchase.place'), async (request, reply) => {
    const outcome = await runAction<{ purchaseId: string }>(
      catalog,
      request,
      reply,
      'test_purchase.place',
      request.body,
    );
    if (!outcome) return reply;
    return reply.code(201).send({ purchase: { id: outcome.purchaseId } });
  });

  // AI models (Task_09): which model may see which data class, per company.
  const modelSettingsView = (request: FastifyRequest): Promise<ModelSettingsView> =>
    inTenant(db, request, async (scope) => ({
      settings: await loadModelSettings(scope),
      placeholders: await loadPlaceholderSettings(scope),
      connectors: models.status(authOf(request).tenantId),
      mayUpdate: (
        await catalog.check(
          scope,
          { actor: { kind: 'human', id: authOf(request).actorId } },
          'model_settings.update',
        )
      ).allowed,
    }));

  app.get(
    '/api/model-settings',
    { config: { access: { permission: 'model_settings.update' } } },
    async (request) => modelSettingsView(request),
  );

  app.post('/api/model-settings', action('model_settings.update'), async (request, reply) => {
    const outcome = await runAction(catalog, request, reply, 'model_settings.update', request.body);
    if (!outcome) return reply;
    return modelSettingsView(request);
  });

  // Model costs and operating budgets (Task_11).
  const humanOf = (request: FastifyRequest) => ({
    actor: { kind: 'human' as const, id: authOf(request).actorId },
  });
  const costPermissions = (request: FastifyRequest, scope: TenantScope) =>
    Promise.all([
      catalog.check(scope, humanOf(request), 'operating_budget.set'),
      catalog.check(scope, humanOf(request), 'model_price.set'),
    ]).then(([budget, price]) => ({ setBudget: budget.allowed, setPrice: price.allowed }));
  const costRead = { config: { access: { permission: 'cost.read' } } };

  app.get<{ Querystring: { period?: string } }>('/api/costs', costRead, async (request, reply) => {
    const { period } = request.query;
    if (period !== undefined && !isPeriod(period)) {
      return sendValidationError(reply, { period: 'invalid_format' });
    }
    return inTenant(db, request, async (scope) =>
      costOverviewView(
        scope,
        clock,
        authOf(request).actorId,
        period,
        await costPermissions(request, scope),
      ),
    );
  });

  app.post('/api/operating-budgets', action('operating_budget.set'), async (request, reply) => {
    const outcome = await runAction<{ budgetId: string }>(
      catalog,
      request,
      reply,
      'operating_budget.set',
      request.body,
    );
    if (!outcome) return reply;
    return { budgetId: outcome.budgetId };
  });

  const pricesView = (request: FastifyRequest): Promise<ModelPricesView> =>
    inTenant(db, request, async (scope) => ({
      prices: await priceList(scope, await companyNow(scope, clock)),
      permissions: { setPrice: (await costPermissions(request, scope)).setPrice },
    }));

  app.get('/api/model-prices', costRead, async (request) => pricesView(request));

  app.post('/api/model-prices', action('model_price.set'), async (request, reply) => {
    const outcome = await runAction(catalog, request, reply, 'model_price.set', request.body);
    if (!outcome) return reply;
    return reply.code(201).send(await pricesView(request));
  });

  // Audit trail (Task_04): with `audit.read`, filtered to the scopes of that permission.
  const auditRead = { config: { access: { permission: 'audit.read' } } };

  app.get('/api/events', auditRead, async (request, reply) => {
    const query = parseEventQuery(request.query);
    if (!query.ok) return sendValidationError(reply, query.errors);
    return inTenant(db, request, async (scope) =>
      listEvents(scope, query.value, await auditVisibility(scope, authOf(request).actorId)),
    );
  });

  app.get<{ Params: { id: string } }>('/api/events/:id', auditRead, async (request, reply) => {
    const event = await inTenant(db, request, async (scope) =>
      findEvent(scope, request.params.id, await auditVisibility(scope, authOf(request).actorId)),
    );
    return event ?? sendError(reply, 404, { error: 'not_found' });
  });

  return app;
}

function bodyObject(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

function authOf(request: FastifyRequest): SessionIdentity {
  if (!request.auth) throw new Error('Route is protected but has no session');
  return request.auth;
}

/** Runs a callback in the tenant of the logged-in user; route handlers never pass a tenant id. */
function inTenant<T>(
  db: Database,
  request: FastifyRequest,
  fn: (scope: TenantScope) => Promise<T>,
): Promise<T> {
  return withTenant(db, authOf(request).tenantId, fn);
}

async function sessionView(
  db: Database,
  tenantId: string,
  actorId: string,
): Promise<SessionView | null> {
  return withTenant(db, tenantId, async (scope) => {
    const actor = await findActor(scope, actorId);
    const tenant = await findTenantView(scope);
    return actor && tenant ? { actor, tenant } : null;
  });
}

function sendError(reply: FastifyReply, status: number, body: ApiError) {
  return reply.code(status).send(body);
}

function sendValidationError(reply: FastifyReply, fields: Partial<Record<string, FieldErrorCode>>) {
  return sendError(reply, 422, {
    error: 'validation_failed',
    fields: fields as Record<string, FieldErrorCode>,
  });
}

/** Sensitive input fields of an action: stored only sealed, re-entered on resubmission. */
function secretFieldsOf(catalog: ActionCatalog, actionName: string): string[] {
  return catalog.get(actionName)?.input.sensitiveFields() ?? [];
}
