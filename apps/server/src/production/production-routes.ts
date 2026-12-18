import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { MachinesPageView, MachineView } from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import { tenantTimeZone } from '../costs/cost-repository.ts';
import type { TenantScope } from '../db/database.ts';
import { marketProductKinds } from '../db/schema.ts';
import { eq } from 'drizzle-orm';
import { machineTiles, machineView, orderViews, visibleMachines } from './production-repository.ts';

/**
 * Routes of production (Task_21). Reading shows only the machines the viewer
 * may read (`machine.read` on the machine or a unit above it); every write runs
 * one action of the catalog. There is no route that changes a machine or a
 * control directly: orders, fault reports and maintenance requests are tasks.
 */
export interface ProductionRouteContext {
  catalog: ActionCatalog;
  anyone: object;
  inRequest<T>(request: FastifyRequest, fn: (scope: TenantScope) => Promise<T>): Promise<T>;
  identityOf(request: FastifyRequest): { tenantId: string; actorId: string };
  /** The time of the company: its simulation time, otherwise the clock. */
  now(scope: TenantScope): Promise<Date>;
  runAction<Result>(
    request: FastifyRequest,
    reply: FastifyReply,
    name: string,
    input: unknown,
  ): Promise<Result | null>;
  notFound(reply: FastifyReply): FastifyReply;
}

function body(request: FastifyRequest): Record<string, unknown> {
  const value = request.body;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function registerProductionRoutes(app: FastifyInstance, ctx: ProductionRouteContext): void {
  const { catalog, anyone, inRequest, identityOf, runAction } = ctx;
  const actorOf = (request: FastifyRequest) => ({
    kind: 'human' as const,
    id: identityOf(request).actorId,
  });

  app.get('/api/machines', anyone, async (request): Promise<MachinesPageView> =>
    inRequest(request, async (scope) => {
      const actor = actorOf(request);
      const list = await visibleMachines(scope, actor);
      const zone = await tenantTimeZone(scope);
      const tiles = await machineTiles(scope, actor, await ctx.now(scope), zone);
      const may = async (name: string) =>
        list.length > 0 && (await catalog.check(scope, { actor }, name)).allowed;
      const kinds = await scope.tx
        .select({ key: marketProductKinds.key, name: marketProductKinds.name })
        .from(marketProductKinds)
        .where(eq(marketProductKinds.tenantId, scope.tenantId));
      return {
        machines: tiles.machines?.machines ?? [],
        productKinds: kinds,
        orders: await orderViews(
          scope,
          list.map((machine) => machine.id),
        ),
        oee: tiles.oee,
        may: {
          order: await may('production_order.create'),
          report: await may('machine_fault.report'),
          maintain: await may('machine_maintenance.request'),
        },
      };
    }),
  );

  app.get<{ Params: { id: string } }>('/api/machines/:id', anyone, async (request, reply) => {
    const view = await inRequest(request, async (scope): Promise<MachineView | null> => {
      const list = await visibleMachines(scope, actorOf(request));
      const machine = list.find((item) => item.id === request.params.id);
      if (!machine) return null;
      return machineView(scope, machine, await ctx.now(scope), await tenantTimeZone(scope));
    });
    return view ?? ctx.notFound(reply);
  });

  app.post('/api/production-orders', anyone, async (request, reply) => {
    const input = body(request);
    const outcome = await runAction(request, reply, 'production_order.create', {
      machineId: input.machineId,
      productKind: input.productKind,
      quantity: input.quantity,
    });
    if (!outcome) return reply;
    return reply.code(201).send({ order: outcome });
  });

  app.post('/api/machine-faults', anyone, async (request, reply) => {
    const input = body(request);
    const outcome = await runAction(request, reply, 'machine_fault.report', {
      machineId: input.machineId,
      description: input.description,
    });
    if (!outcome) return reply;
    return reply.code(201).send({ fault: outcome });
  });

  app.post('/api/machine-maintenances', anyone, async (request, reply) => {
    const input = body(request);
    const outcome = await runAction(request, reply, 'machine_maintenance.request', {
      machineId: input.machineId,
      ...(typeof input.note === 'string' && input.note.length > 0 ? { note: input.note } : {}),
    });
    if (!outcome) return reply;
    return reply.code(201).send({ maintenance: outcome });
  });
}
