import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { TaskOfferView } from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import type { TenantScope } from '../db/database.ts';
import { salesOrderChain, salesOrderOfTask, taskOffer } from './sales-repository.ts';

/**
 * Routes of offers (Task_25). Reading needs `offer.read`; drafting, a lower
 * price and sending run one action of the catalog each (sending: an approval
 * for agents, a lower price: always an approval below the top).
 */
export interface SalesRouteContext {
  catalog: ActionCatalog;
  action(name: string): { config: { access: { action: string } } };
  inRequest<T>(request: FastifyRequest, fn: (scope: TenantScope) => Promise<T>): Promise<T>;
  identityOf(request: FastifyRequest): { tenantId: string; actorId: string };
  runAction<Result>(
    request: FastifyRequest,
    reply: FastifyReply,
    name: string,
    input: unknown,
  ): Promise<Result | null>;
  notFound(reply: FastifyReply): unknown;
}

function body(request: FastifyRequest): Record<string, unknown> {
  const value = request.body;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function registerSalesRoutes(app: FastifyInstance, ctx: SalesRouteContext): void {
  const { catalog, action, inRequest, identityOf, runAction } = ctx;

  app.get<{ Params: { id: string } }>(
    '/api/tasks/:id/offer',
    action('offer.view'),
    async (request, reply) => {
      const view = await inRequest(request, async (scope): Promise<TaskOfferView | null> => {
        const found = await taskOffer(scope, request.params.id).catch(() => null);
        if (!found) return null;
        const me = { actor: { kind: 'human' as const, id: identityOf(request).actorId } };
        const may = async (name: string) => (await catalog.check(scope, me, name)).allowed;
        return {
          ...found,
          may: {
            write: await may('offer.draft'),
            send: await may('offer.send'),
            discount: await may('offer.discount'),
            setPrice: await may('market_offer.set'),
          },
        };
      });
      if (!view) return ctx.notFound(reply);
      return view;
    },
  );

  // Task_26: an order with its chain, and the order a task belongs to.
  app.get<{ Params: { id: string } }>(
    '/api/sales-orders/:id',
    action('sales_order.view'),
    async (request, reply) => {
      const view = await inRequest(request, (scope) =>
        salesOrderChain(scope, request.params.id).catch(() => null),
      );
      if (!view) return ctx.notFound(reply);
      return view;
    },
  );
  app.get<{ Params: { id: string } }>(
    '/api/tasks/:id/sales-order',
    action('sales_order.view'),
    async (request, reply) => {
      const found = await inRequest(request, (scope) =>
        salesOrderOfTask(scope, request.params.id).catch(() => null),
      );
      if (!found) return ctx.notFound(reply);
      return found;
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/tasks/:id/offer',
    action('offer.draft'),
    async (request, reply) => {
      const input = body(request);
      const outcome = await runAction(request, reply, 'offer.draft', {
        taskId: request.params.id,
        ...(input.letter !== undefined ? { letter: input.letter } : {}),
      });
      if (!outcome) return reply;
      return reply.code(200).send({ offer: outcome });
    },
  );

  // The offer price of a product kind (Geschäftsführung), e.g. from the offer card
  // when none is set yet.
  app.post('/api/market-offers', action('market_offer.set'), async (request, reply) => {
    const input = body(request);
    const outcome = await runAction(request, reply, 'market_offer.set', {
      productKind: input.productKind,
      priceMinor: input.priceMinor,
    });
    if (!outcome) return reply;
    return reply.code(200).send({ offer: outcome });
  });

  app.post<{ Params: { id: string } }>(
    '/api/tasks/:id/offer/send',
    action('offer.send'),
    async (request, reply) => {
      const input = body(request);
      const outcome = await runAction(request, reply, 'offer.send', {
        taskId: request.params.id,
        revision: input.revision,
      });
      if (!outcome) return reply;
      return reply.code(200).send({ offer: outcome });
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/tasks/:id/offer/discount',
    action('offer.discount'),
    async (request, reply) => {
      const input = body(request);
      const outcome = await runAction(request, reply, 'offer.discount', {
        taskId: request.params.id,
        priceMinor: input.priceMinor,
      });
      if (!outcome) return reply;
      return reply.code(200).send({ offer: outcome });
    },
  );
}
