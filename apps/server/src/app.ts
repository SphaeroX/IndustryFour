import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import {
  buildOrgTree,
  ORG_CHART_DEFAULT_DEPTH,
  ORG_CHART_MAX_DEPTH,
  parseEventQuery,
  validateLoginInput,
  type ApiError,
  type Clock,
  type FieldErrorCode,
  type OrgChartView,
  type SessionView,
} from '@industryfour/core';
import type { ActionCatalog, Authorizer } from './actions/catalog.ts';
import { masterUserOnly } from './actions/provisional-authorizer.ts';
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
import { findEvent, listEvents } from './events/event-repository.ts';
import { signUp } from './tenants/sign-up.ts';
import { findTenantView, isMasterUser } from './tenants/tenant-repository.ts';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Routes are protected unless they say otherwise. */
    public?: boolean;
  }
  interface FastifyRequest {
    auth: SessionIdentity | null;
  }
  interface FastifyInstance {
    /** Every registered route, used by the test that finds unprotected routes. */
    routeCatalog: RouteEntry[];
  }
}

export interface RouteEntry {
  method: string;
  url: string;
  public: boolean;
}

export type App = FastifyInstance;

export interface AppOptions {
  appDatabaseUrl: string;
  secureCookies: boolean;
  logger: boolean;
  /** Source of time; the system clock unless a test or the simulation passes another. */
  clock?: Clock;
  /** Permission check of the action catalog (default: provisional `masterUserOnly` until Task_06). */
  authorize?: Authorizer;
}

export async function buildApp(options: AppOptions): Promise<App> {
  const database = connectDatabase(options.appDatabaseUrl);
  const { db } = database;
  const clock = options.clock ?? systemClock;
  const catalog = buildActionCatalog({ clock, authorize: options.authorize ?? masterUserOnly });
  const app = Fastify({ logger: options.logger, exposeHeadRoutes: false });

  app.decorate('routeCatalog', [] as RouteEntry[]);
  app.addHook('onRoute', (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) {
      app.routeCatalog.push({ method, url: route.url, public: route.config?.public === true });
    }
  });
  app.addHook('onClose', () => database.close());

  await app.register(cookie);
  app.decorateRequest('auth', null);

  // Central authentication: every route is protected unless marked public.
  app.addHook('onRequest', async (request, reply) => {
    if (!request.routeOptions.url || request.routeOptions.config.public) return;
    const token = request.cookies[SESSION_COOKIE];
    request.auth = token ? await findSession(db, clock, token) : null;
    if (!request.auth) return sendError(reply, 401, { error: 'unauthenticated' });
  });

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
    const outcome = await signUp(db, catalog, clock, request.body);
    if (outcome.status === 'invalid') return sendValidationError(reply, outcome.errors);
    if (outcome.status !== 'done') return sendError(reply, 403, { error: 'forbidden' });
    reply.setCookie(SESSION_COOKIE, outcome.token, cookieOptions);
    const view = await sessionView(db, outcome.tenantId, outcome.actorId);
    return reply.code(201).send(view);
  });

  app.post('/api/session', { config: { public: true } }, async (request, reply) => {
    const input = validateLoginInput(request.body);
    if (!input.ok) return sendValidationError(reply, input.errors);
    const success = await login(db, clock, input.value);
    if (!success) return sendError(reply, 401, { error: 'invalid_credentials' });
    reply.setCookie(SESSION_COOKIE, success.token, cookieOptions);
    return sessionView(db, success.tenantId, success.actorId);
  });

  app.get('/api/session', async (request, reply) => {
    const auth = authOf(request);
    const view = await sessionView(db, auth.tenantId, auth.actorId);
    return view ?? sendError(reply, 401, { error: 'unauthenticated' });
  });

  app.delete('/api/session', async (request, reply) => {
    const auth = authOf(request);
    await inTenant(db, request, (scope) => logout(scope, clock, auth));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.code(204).send();
  });

  app.get('/api/tenant', async (request, reply) => {
    const tenant = await inTenant(db, request, findTenantView);
    return tenant ?? sendError(reply, 404, { error: 'not_found' });
  });

  app.get('/api/actors', async (request) => inTenant(db, request, listActors));

  app.get<{ Params: { id: string } }>('/api/actors/:id', async (request, reply) => {
    const actor = await inTenant(db, request, (scope) => findActor(scope, request.params.id));
    return actor ?? sendError(reply, 404, { error: 'not_found' });
  });

  // Org chart (Task_05): the tree from the top, or a branch (`root`) loaded on demand.
  app.get<{ Querystring: { root?: string; depth?: string } }>(
    '/api/org-chart',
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
        };
      });
      return view ?? sendError(reply, 404, { error: 'not_found' });
    },
  );

  app.post('/api/actors', async (request, reply) => {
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

  app.post<{ Params: { id: string } }>('/api/actors/:id/move', async (request, reply) => {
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
  });

  app.post<{ Params: { id: string } }>('/api/actors/:id/deactivate', async (request, reply) => {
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
  });

  app.post('/api/org-units', async (request, reply) => {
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
    if (outcome.status === 'invalid') await sendValidationError(reply, outcome.errors);
    else await sendError(reply, 403, { error: 'forbidden' });
    return null;
  }

  // Audit trail. Until Task_06 only the master user may read it.
  app.get('/api/events', async (request, reply) => {
    const query = parseEventQuery(request.query);
    if (!query.ok) return sendValidationError(reply, query.errors);
    const page = await inTenant(db, request, async (scope) =>
      (await isMasterUser(scope, authOf(request).actorId)) ? listEvents(scope, query.value) : null,
    );
    return page ?? sendError(reply, 403, { error: 'forbidden' });
  });

  app.get<{ Params: { id: string } }>('/api/events/:id', async (request, reply) => {
    const result = await inTenant(db, request, async (scope) =>
      (await isMasterUser(scope, authOf(request).actorId))
        ? { event: await findEvent(scope, request.params.id) }
        : null,
    );
    if (!result) return sendError(reply, 403, { error: 'forbidden' });
    return result.event ?? sendError(reply, 404, { error: 'not_found' });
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
