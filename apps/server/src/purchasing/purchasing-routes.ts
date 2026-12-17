import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { sql } from 'drizzle-orm';
import type { PurchasingView, StockTileView } from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import type { TenantScope } from '../db/database.ts';
import {
  invoiceViews,
  orderViews,
  stockItems,
  stockItemView,
  supplierViews,
} from './purchasing-repository.ts';

/**
 * Routes of purchasing (Task_19). Reading needs `stock.read`; every write runs
 * one action of the catalog (orders: class money, bank details: always an
 * approval, a correction of stock and the clarification of an invoice: humans).
 * There is no route that writes master data of a supplier directly.
 */
export interface PurchasingRouteContext {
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
}

function body(request: FastifyRequest): Record<string, unknown> {
  const value = request.body;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function companyCurrency(scope: TenantScope): Promise<string | null> {
  const rows = await scope.tx.execute<{ currency: string }>(
    sql`select currency from supplier_prices where tenant_id = ${scope.tenantId} limit 1`,
  );
  return rows.rows[0]?.currency ?? null;
}

/** The tile "Lager" of the control room; null before the scenario reached the company. */
export async function stockTile(scope: TenantScope): Promise<StockTileView | null> {
  const items = await stockItems(scope);
  if (items.length === 0) return null;
  return {
    items: items.map((item) => {
      const view = stockItemView(item);
      return {
        key: view.key,
        name: view.name,
        unit: view.unit,
        quantity: view.quantity,
        reachDays: view.reachDays,
        belowMinimum: view.belowMinimum,
      };
    }),
  };
}

export function registerPurchasingRoutes(app: FastifyInstance, ctx: PurchasingRouteContext): void {
  const { catalog, action, inRequest, identityOf, runAction } = ctx;

  const view = (request: FastifyRequest): Promise<PurchasingView> =>
    inRequest(request, async (scope) => {
      const items = await stockItems(scope);
      const suppliers = await supplierViews(scope);
      if (items.length === 0 && suppliers.length === 0) return { available: false };
      const me = { actor: { kind: 'human' as const, id: identityOf(request).actorId } };
      const may = async (name: string) => (await catalog.check(scope, me, name)).allowed;
      return {
        available: true,
        currency: (await companyCurrency(scope)) ?? 'EUR',
        stock: items.map(stockItemView),
        suppliers,
        orders: await orderViews(scope),
        invoices: await invoiceViews(scope),
        mayOrder: await may('purchase_order.place'),
        mayMove: await may('stock.issue'),
        mayCorrect: await may('stock.correct'),
        mayResolve: await may('supplier_invoice.resolve'),
        mayManageSuppliers: await may('supplier.change_bank_details'),
        mayMessage: await may('supplier_message.send'),
      };
    });

  app.get('/api/purchasing', action('stock.view'), async (request) => view(request));

  app.post('/api/purchase-orders', action('purchase_order.place'), async (request, reply) => {
    const input = body(request);
    const outcome = await runAction(request, reply, 'purchase_order.place', {
      supplierId: input.supplierId,
      itemId: input.itemId,
      quantity: input.quantity,
      ...(input.note !== undefined ? { note: input.note } : {}),
    });
    if (!outcome) return reply;
    return reply.code(201).send({ order: outcome });
  });

  app.post<{ Params: { id: string } }>(
    '/api/purchase-orders/:id/receipts',
    action('goods_receipt.post'),
    async (request, reply) => {
      const input = body(request);
      const outcome = await runAction(request, reply, 'goods_receipt.post', {
        orderId: request.params.id,
        itemId: input.itemId,
        quantity: input.quantity,
      });
      if (!outcome) return reply;
      return reply.code(201).send({ receipt: outcome });
    },
  );

  // One address, two actions: taking goods out (stock.move) or a correction (stock.correct).
  app.post<{ Params: { id: string } }>(
    '/api/stock/:id/movements',
    action('stock.issue'),
    async (request, reply) => {
      const input = body(request);
      const correction = input.kind === 'correction';
      const outcome = await runAction(
        request,
        reply,
        correction ? 'stock.correct' : 'stock.issue',
        correction
          ? { itemId: request.params.id, quantity: input.quantity, reason: input.reason }
          : { itemId: request.params.id, quantity: input.quantity },
      );
      if (!outcome) return reply;
      return reply.code(201).send({ movement: outcome });
    },
  );

  app.post('/api/supplier-invoices', action('supplier_invoice.record'), async (request, reply) => {
    const input = body(request);
    const outcome = await runAction(request, reply, 'supplier_invoice.record', {
      supplierId: input.supplierId,
      ...(input.orderId !== undefined ? { orderId: input.orderId } : {}),
      reference: input.reference,
      amountMinor: input.amountMinor,
      iban: input.iban,
    });
    if (!outcome) return reply;
    return reply.code(201).send(outcome);
  });

  app.post<{ Params: { id: string } }>(
    '/api/supplier-invoices/:id/resolve',
    action('supplier_invoice.resolve'),
    async (request, reply) => {
      const input = body(request);
      const outcome = await runAction(request, reply, 'supplier_invoice.resolve', {
        invoiceId: request.params.id,
        decision: input.decision,
        ...(input.note !== undefined ? { note: input.note } : {}),
      });
      if (!outcome) return reply;
      return reply.code(200).send(outcome);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/suppliers/:id/bank-details',
    action('supplier.change_bank_details'),
    async (request, reply) => {
      const input = body(request);
      const outcome = await runAction(request, reply, 'supplier.change_bank_details', {
        supplierId: request.params.id,
        previousIban: input.previousIban,
        iban: input.iban,
        reason: input.reason,
      });
      if (!outcome) return reply;
      return reply.code(200).send(outcome);
    },
  );

  app.post('/api/supplier-messages', action('supplier_message.send'), async (request, reply) => {
    const input = body(request);
    const outcome = await runAction(request, reply, 'supplier_message.send', {
      supplierId: input.supplierId,
      body: input.body,
    });
    if (!outcome) return reply;
    return reply.code(201).send(outcome);
  });
}
