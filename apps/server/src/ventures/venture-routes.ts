import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import type {
  ProductDetailView,
  VentureDetailView,
  VenturesPageView,
  VentureSummaryView,
} from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import type { TenantScope } from '../db/database.ts';
import { marketProductKinds } from '../db/schema.ts';
import { findVisibleProject } from '../projects/project-repository.ts';
import {
  loadStageModel,
  PRODUCT_DEVELOPMENT,
  productDetail,
  ventureDetail,
  ventureSummaries,
  ventureSummaryOfProject,
  visibleVentures,
} from './venture-repository.ts';

/**
 * Routes of ventures (Task_22). Reading shows what the viewer may see
 * (`venture.read`, or ventures one started or works on); every change runs one
 * action of the catalog.
 */
export interface VentureRouteContext {
  catalog: ActionCatalog;
  anyone: object;
  inRequest<T>(request: FastifyRequest, fn: (scope: TenantScope) => Promise<T>): Promise<T>;
  identityOf(request: FastifyRequest): { tenantId: string; actorId: string };
  runAction<Result>(
    request: FastifyRequest,
    reply: FastifyReply,
    name: string,
    input: unknown,
  ): Promise<Result | null>;
  notFound(reply: FastifyReply): FastifyReply;
  stageModelsDir?: string;
  documentTypesDir?: string;
}

function body(request: FastifyRequest): Record<string, unknown> {
  const value = request.body;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function registerVentureRoutes(app: FastifyInstance, ctx: VentureRouteContext): void {
  const { catalog, anyone, inRequest, identityOf, runAction } = ctx;
  const actorOf = (request: FastifyRequest) => ({
    kind: 'human' as const,
    id: identityOf(request).actorId,
  });
  const model = () => loadStageModel(PRODUCT_DEVELOPMENT, ctx.stageModelsDir);

  app.get('/api/ventures', anyone, async (request): Promise<VenturesPageView> => {
    const stageModel = await model();
    return inRequest(request, async (scope) => {
      const actor = actorOf(request);
      const kinds = await scope.tx
        .select({ key: marketProductKinds.key, name: marketProductKinds.name })
        .from(marketProductKinds)
        .where(eq(marketProductKinds.tenantId, scope.tenantId));
      return {
        modelName: stageModel.name,
        ventures: await ventureSummaries(scope, stageModel, actor),
        productKinds: kinds,
        may: { create: (await catalog.check(scope, { actor }, 'venture.create')).allowed },
      };
    });
  });

  app.post('/api/ventures', anyone, async (request, reply) => {
    const input = body(request);
    const outcome = await runAction(request, reply, 'venture.create', {
      title: input.title,
      description: input.description,
      productKind: input.productKind,
    });
    if (!outcome) return reply;
    return reply.code(201).send({ venture: outcome });
  });

  app.get<{ Params: { id: string } }>('/api/ventures/:id', anyone, async (request, reply) => {
    const stageModel = await model();
    const view = await inRequest(request, async (scope): Promise<VentureDetailView | null> => {
      const actor = actorOf(request);
      const venture = (await visibleVentures(scope, actor)).find(
        (row) => row.id === request.params.id,
      );
      return venture
        ? ventureDetail(scope, stageModel, venture, actor, ctx.documentTypesDir)
        : null;
    });
    return view ?? ctx.notFound(reply);
  });

  // Task_24: a product with the documents it rests on, for whoever sees its venture.
  app.get<{ Params: { id: string } }>('/api/products/:id', anyone, async (request, reply) => {
    const view = await inRequest(request, async (scope): Promise<ProductDetailView | null> => {
      const detail = await productDetail(scope, request.params.id, ctx.documentTypesDir);
      if (!detail) return null;
      const visible = await visibleVentures(scope, actorOf(request));
      return visible.some((row) => row.id === detail.product.ventureId) ? detail : null;
    });
    return view ?? ctx.notFound(reply);
  });

  app.post<{ Params: { id: string } }>(
    '/api/ventures/:id/decision',
    anyone,
    async (request, reply) => {
      const input = body(request);
      const outcome = await runAction(request, reply, 'venture.decide', {
        ventureId: request.params.id,
        decision: input.decision,
        version: input.version,
        contentHash: input.contentHash,
        ...(typeof input.reason === 'string' && input.reason.trim()
          ? { reason: input.reason }
          : {}),
        ...(typeof input.leadId === 'string' && input.leadId ? { leadId: input.leadId } : {}),
      });
      if (!outcome) return reply;
      return reply.send({ decision: outcome });
    },
  );

  /** The stage display of a project room: where its venture stands. */
  app.get<{ Params: { id: string } }>(
    '/api/projects/:id/venture',
    anyone,
    async (request, reply) => {
      const stageModel = await model();
      const view = await inRequest(
        request,
        async (scope): Promise<{ venture: VentureSummaryView | null } | null> => {
          const project = await findVisibleProject(scope, actorOf(request).id, request.params.id);
          if (!project) return null;
          return { venture: await ventureSummaryOfProject(scope, stageModel, project.id) };
        },
      );
      return view ?? ctx.notFound(reply);
    },
  );
}
