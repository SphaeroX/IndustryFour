import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ActionCatalog } from '../actions/catalog.ts';
import type { TenantScope } from '../db/database.ts';
import { loadDocumentTypes } from './document-repository.ts';
import {
  documentDetailView,
  documentVersionView,
  projectBoardView,
  projectDocumentsView,
  projectListView,
  projectMessagesView,
  projectRoomView,
} from './project-views.ts';

/**
 * Routes of the project rooms (Task_16). Reading needs a session; whether the
 * project is visible decides the view (404 otherwise, nothing about its
 * existence). Every change runs an action of the catalog with its permission.
 */
export interface ProjectRouteContext {
  catalog: ActionCatalog;
  anyone: { config: { access: 'authenticated' } };
  action(name: string): { config: { access: { action: string } } };
  inRequest<T>(request: FastifyRequest, fn: (scope: TenantScope) => Promise<T>): Promise<T>;
  viewerOf(request: FastifyRequest): string;
  runAction<Result>(
    catalog: ActionCatalog,
    request: FastifyRequest,
    reply: FastifyReply,
    name: string,
    input: unknown,
  ): Promise<Result | null>;
  notFound(reply: FastifyReply): FastifyReply;
  documentTypesDir?: string;
}

type IdParams = { Params: { id: string } };

function body(request: FastifyRequest): Record<string, unknown> {
  const value = request.body;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function registerProjectRoutes(app: FastifyInstance, ctx: ProjectRouteContext): void {
  const { catalog, anyone, action, inRequest, viewerOf, runAction, notFound } = ctx;
  const typesDir = ctx.documentTypesDir;
  const view = <T>(
    request: FastifyRequest,
    reply: FastifyReply,
    build: (scope: TenantScope, viewerId: string) => Promise<T | null>,
  ) =>
    inRequest(request, (scope) => build(scope, viewerOf(request))).then(
      (result) => result ?? notFound(reply),
    );

  app.get('/api/projects', anyone, async (request) =>
    inRequest(request, (scope) => projectListView(scope, viewerOf(request))),
  );

  app.post('/api/projects', action('project.create'), async (request, reply) => {
    const outcome = await runAction<{ projectId: string }>(
      catalog,
      request,
      reply,
      'project.create',
      request.body,
    );
    if (!outcome) return reply;
    return reply.code(201).send({ id: outcome.projectId });
  });

  app.get<IdParams>('/api/projects/:id', anyone, async (request, reply) =>
    view(request, reply, (scope, viewer) => projectRoomView(scope, viewer, request.params.id)),
  );

  app.post<IdParams>('/api/projects/:id', action('project.update'), async (request, reply) => {
    const outcome = await runAction(catalog, request, reply, 'project.update', {
      ...body(request),
      projectId: request.params.id,
    });
    if (!outcome) return reply;
    return view(request, reply, (scope, viewer) =>
      projectRoomView(scope, viewer, request.params.id),
    );
  });

  for (const [path, name] of [
    ['participants', 'project.add_participant'],
    ['participants/remove', 'project.remove_participant'],
  ] as const) {
    app.post<IdParams>(`/api/projects/:id/${path}`, action(name), async (request, reply) => {
      const outcome = await runAction(catalog, request, reply, name, {
        ...body(request),
        projectId: request.params.id,
      });
      if (!outcome) return reply;
      return { projectId: request.params.id };
    });
  }

  app.get<IdParams>('/api/projects/:id/messages', anyone, async (request, reply) =>
    view(request, reply, (scope, viewer) => projectMessagesView(scope, viewer, request.params.id)),
  );

  app.post<IdParams>(
    '/api/projects/:id/messages',
    action('project.post'),
    async (request, reply) => {
      const outcome = await runAction<{ messageId: string }>(
        catalog,
        request,
        reply,
        'project.post',
        {
          ...body(request),
          projectId: request.params.id,
        },
      );
      if (!outcome) return reply;
      return reply.code(201).send({ id: outcome.messageId });
    },
  );

  app.get<IdParams>('/api/projects/:id/board', anyone, async (request, reply) =>
    view(request, reply, (scope, viewer) => projectBoardView(scope, viewer, request.params.id)),
  );

  app.get<IdParams>('/api/projects/:id/documents', anyone, async (request, reply) =>
    view(request, reply, (scope, viewer) =>
      projectDocumentsView(scope, viewer, request.params.id, typesDir),
    ),
  );

  app.post<IdParams>(
    '/api/projects/:id/documents',
    action('document.create'),
    async (request, reply) => {
      const outcome = await runAction<{ documentId: string; version: number }>(
        catalog,
        request,
        reply,
        'document.create',
        { ...body(request), projectId: request.params.id },
      );
      if (!outcome) return reply;
      return reply.code(201).send({ id: outcome.documentId, version: outcome.version });
    },
  );

  app.get('/api/document-types', anyone, async () => loadDocumentTypes(typesDir));

  app.get<IdParams>('/api/documents/:id', anyone, async (request, reply) =>
    view(request, reply, (scope, viewer) =>
      documentDetailView(scope, viewer, request.params.id, typesDir),
    ),
  );

  app.get<{ Params: { id: string; version: string } }>(
    '/api/documents/:id/versions/:version',
    anyone,
    async (request, reply) => {
      const number = Number(request.params.version);
      if (!Number.isSafeInteger(number) || number < 1) return notFound(reply);
      return view(request, reply, (scope, viewer) =>
        documentVersionView(scope, viewer, request.params.id, number),
      );
    },
  );

  app.post<IdParams>(
    '/api/documents/:id/versions',
    action('document.write_version'),
    async (request, reply) => {
      const outcome = await runAction<{ documentId: string; version: number }>(
        catalog,
        request,
        reply,
        'document.write_version',
        { ...body(request), documentId: request.params.id },
      );
      if (!outcome) return reply;
      return reply.code(201).send({ id: outcome.documentId, version: outcome.version });
    },
  );

  app.post<IdParams>(
    '/api/documents/:id/submit',
    action('document.submit'),
    async (request, reply) => {
      const outcome = await runAction<{ documentId: string; version: number }>(
        catalog,
        request,
        reply,
        'document.submit',
        { ...body(request), documentId: request.params.id },
      );
      if (!outcome) return reply;
      const detail = await inRequest(request, (scope) =>
        documentDetailView(scope, viewerOf(request), outcome.documentId, typesDir),
      );
      // Filed as a request (202), or approved at once when the top submits (200).
      if (detail?.pendingApprovalId) {
        return reply.code(202).send({ approvalId: detail.pendingApprovalId, document: detail });
      }
      return { document: detail };
    },
  );
}
