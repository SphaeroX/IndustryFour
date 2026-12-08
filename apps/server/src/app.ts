import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import {
  validateCreateTenantInput,
  validateLoginInput,
  type ApiError,
  type FieldErrorCode,
  type SessionView,
} from '@industryfour/core';
import { findActor, listActors } from './actors/actor-repository.ts';
import { login } from './auth/login.ts';
import {
  deleteSession,
  findSession,
  SESSION_COOKIE,
  SESSION_LIFETIME_HOURS,
  type SessionIdentity,
} from './auth/sessions.ts';
import { connectDatabase, withTenant, type Database, type TenantScope } from './db/database.ts';
import { createTenant, MailDomainTakenError } from './tenants/create-tenant.ts';
import { findTenantView } from './tenants/tenant-repository.ts';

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
}

export async function buildApp(options: AppOptions): Promise<App> {
  const database = connectDatabase(options.appDatabaseUrl);
  const { db } = database;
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
    request.auth = token ? await findSession(db, token) : null;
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
    const input = validateCreateTenantInput(request.body);
    if (!input.ok) return sendValidationError(reply, input.errors);
    try {
      const created = await createTenant(db, input.value);
      reply.setCookie(SESSION_COOKIE, created.token, cookieOptions);
      const view = await sessionView(db, created.tenantId, created.actorId);
      return reply.code(201).send(view);
    } catch (error) {
      if (error instanceof MailDomainTakenError) {
        return sendValidationError(reply, { mailDomainLabel: 'taken' });
      }
      throw error;
    }
  });

  app.post('/api/session', { config: { public: true } }, async (request, reply) => {
    const input = validateLoginInput(request.body);
    if (!input.ok) return sendValidationError(reply, input.errors);
    const success = await login(db, input.value);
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
    await inTenant(db, request, (scope) => deleteSession(scope, auth.sessionId));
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

  return app;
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
