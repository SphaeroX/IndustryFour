import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  checkInvoice,
  CURRENCIES,
  isValidIban,
  MAX_AMOUNT_MINOR,
  minimumTransition,
  availableQuantity,
  normalizeIban,
  orderReference,
  s,
  withAiNotice,
  type InvoiceProblem,
  type Scope,
  type MessagingConnector,
  type SupplierConnector,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
  type ActionDefinition,
  type InputSchema,
} from '../../actions/catalog.ts';
import { wakeSubscribers } from '../../agents/actions/agent-runs.ts';
import type { TenantScope } from '../../db/database.ts';
import {
  goodsReceipts,
  messages,
  outboundMessages,
  purchaseOrders,
  stockItems as stockItemsTable,
  stockMovements,
  supplierInvoices,
  supplierPrices,
  suppliers,
} from '../../db/schema.ts';
import { recordInvoice } from '../../ledger/actions/ledger-actions.ts';
import type { ToolContent } from '../../messages/actions/messages.ts';
import { actorLocation, listTenantGrants } from '../../permissions/permission-repository.ts';
import {
  findInvoice,
  findOrder,
  findSupplier,
  lockedItem,
  ordersOf,
  pricesOf,
  stockItems,
  stockItemView,
  suppliersOf,
  unansweredMessages,
  type OrderRow,
  type StockItemRow,
} from '../purchasing-repository.ts';

/**
 * Actions of purchasing (Task_19): stock, suppliers, orders, goods receipts,
 * supplier invoices and messages to suppliers. Rules decide, never a model:
 * the price and the delivery date of an order come from the catalog, an invoice
 * is booked only if it matches order, receipt and master data (three-way
 * match), bank details change only through an approved action. The simulated
 * outside world runs the system actions (`purchasing.post`).
 */

const SYSTEM = 'purchasing.post' as const;
const KEY = /^[a-z][a-z0-9-]{0,40}$/;
const amount = (description: string) => s.integer({ min: 1, max: MAX_AMOUNT_MINOR, description });
const quantity = (description: string) => s.integer({ min: 1, max: 1_000_000, description });

/** "At the place of the accountant": the permission of the actor at its own place counts. */
async function atActorPlace<Input>(
  scope: TenantScope,
  _input: Input,
  actor: ActionContext['actor'],
): Promise<Scope[]> {
  return [await actorLocation(scope, actor.kind === 'system' ? undefined : actor.id)];
}

const MINIMUM_EVENTS = ['stock.below_minimum', 'stock.recovered'] as const;

// ---------------------------------------------------------------- stock

/**
 * Checks the minimum of an item after its stock or its open orders changed.
 * "Below the minimum" is reported once when the available quantity (stock plus
 * open orders) falls below it, and again only after it recovered. A report
 * wakes the agents that watch the item's unit.
 */
export async function checkMinimum(ctx: ActionContext, itemId: string): Promise<void> {
  const item = (await stockItems(ctx.scope, { id: itemId }))[0];
  if (!item) return;
  const available = availableQuantity(item);
  const transition = minimumTransition(item.belowMinimum, available, item.minQuantity);
  if (!transition) return;
  await ctx.scope.tx.execute(
    sql`update stock_items set below_minimum = ${transition === 'crossed'}
        where tenant_id = ${ctx.scope.tenantId} and id = ${itemId}`,
  );
  const event = await ctx.record({
    name: transition === 'crossed' ? 'stock.below_minimum' : 'stock.recovered',
    subject: { type: 'stock_item', id: itemId },
    dataClass: 'internal',
    payload: {
      itemId,
      itemKey: item.key,
      quantity: item.quantity,
      onOrder: item.onOrder,
      available,
      minQuantity: item.minQuantity,
      unit: item.unit,
    },
  });
  if (transition === 'crossed') {
    await wakeSubscribers(ctx, { id: event.id, name: 'stock.below_minimum' }, item.ownerUnitId);
  }
}

/** One movement of an item; the stock never goes below zero, a key moves once. */
export async function moveStock(
  ctx: ActionContext,
  item: StockItemRow,
  move: {
    kind: 'opening' | 'issue' | 'receipt' | 'correction';
    quantity: number;
    key: string;
    reason?: string | null;
    orderId?: string | null;
    event: string;
  },
): Promise<{ quantityAfter: number }> {
  const after = item.quantity + move.quantity;
  if (after < 0) throw new InvalidInputError({ quantity: 'exceeds_stock' });
  const known = await ctx.scope.tx.execute<{ id: string }>(
    sql`select id from stock_movements
        where tenant_id = ${ctx.scope.tenantId} and idempotency_key = ${move.key}`,
  );
  if (known.rows[0]) throw new ActionDeniedError('already_posted');
  const id = randomUUID();
  await ctx.scope.tx.insert(stockMovements).values({
    id,
    tenantId: ctx.scope.tenantId,
    itemId: item.id,
    kind: move.kind,
    quantity: move.quantity,
    quantityAfter: after,
    reason: move.reason ?? null,
    orderId: move.orderId ?? null,
    idempotencyKey: move.key,
    postedAt: ctx.clock.now(),
  });
  await ctx.scope.tx.execute(
    sql`update stock_items set quantity = ${after}
        where tenant_id = ${ctx.scope.tenantId} and id = ${item.id}`,
  );
  await ctx.record({
    name: move.event,
    subject: { type: 'stock_item', id: item.id },
    dataClass: 'internal',
    payload: {
      movementId: id,
      itemId: item.id,
      itemKey: item.key,
      kind: move.kind,
      quantity: move.quantity,
      quantityAfter: after,
      ...(move.orderId ? { orderId: move.orderId } : {}),
    },
    ...(move.reason ? { details: { reason: move.reason } } : {}),
  });
  item.quantity = after;
  return { quantityAfter: after };
}

async function requireItem(scope: TenantScope, itemId: string): Promise<StockItemRow> {
  const item = await lockedItem(scope, itemId);
  if (!item) throw new InvalidInputError({ itemId: 'not_found' });
  return item;
}

/** What the supplier module takes over from the scenario (already checked by the scenario parser). */
export interface SetupInput {
  currency: string;
  items: {
    key: string;
    name: string;
    unit: string;
    group: string;
    quantity: number;
    minQuantity: number;
    dailyUse: number;
    ownerUnitName?: string;
  }[];
  suppliers: {
    key: string;
    name: string;
    email: string;
    iban?: string;
    leadTimeDays: number;
    reliabilityPermille: number;
    catalog: { item: string; priceMinor: number }[];
  }[];
}

const count = (value: unknown, max = 100_000_000) =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.length >= 1 && value.length <= max;

/** Built by the supplier module from a parsed scenario; not a tool for agents. */
const setupSchema: InputSchema<SetupInput> = {
  parse(raw) {
    const value = raw as SetupInput;
    const ok =
      typeof raw === 'object' &&
      raw !== null &&
      (CURRENCIES as readonly unknown[]).includes(value.currency) &&
      Array.isArray(value.items) &&
      value.items.length <= 500 &&
      value.items.every(
        (item) =>
          KEY.test(String(item.key)) &&
          text(item.name, 200) &&
          text(item.unit, 20) &&
          text(item.group, 60) &&
          count(item.quantity) &&
          count(item.minQuantity) &&
          count(item.dailyUse) &&
          (item.ownerUnitName === undefined || text(item.ownerUnitName, 200)),
      ) &&
      Array.isArray(value.suppliers) &&
      value.suppliers.length <= 200 &&
      value.suppliers.every(
        (supplier) =>
          KEY.test(String(supplier.key)) &&
          text(supplier.name, 200) &&
          text(supplier.email, 200) &&
          (supplier.iban === undefined || text(supplier.iban, 40)) &&
          count(supplier.leadTimeDays, 365) &&
          count(supplier.reliabilityPermille, 1000) &&
          Array.isArray(supplier.catalog) &&
          supplier.catalog.every(
            (line) =>
              KEY.test(String(line.item)) &&
              count(line.priceMinor, MAX_AMOUNT_MINOR) &&
              line.priceMinor > 0,
          ),
      );
    return ok ? { ok: true, value } : { ok: false, errors: { items: 'invalid_format' } };
  },
  toJsonSchema: () => ({ type: 'object', description: 'Built from the scenario; not for agents.' }),
  sensitiveFields: () => [],
};

export const setupPurchasingAction = defineAction({
  name: 'purchasing.setup',
  description:
    'Takes the suppliers, their catalogs and the stock of the scenario into the company ' +
    '(first step of a simulation run). System only.',
  input: setupSchema,
  permission: SYSTEM,
  events: ['supplier.registered', 'stock_item.registered', 'stock.opened', ...MINIMUM_EVENTS],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const known = await ctx.scope.tx.execute<{ n: number }>(
      sql`select (select count(*) from suppliers where tenant_id = ${ctx.scope.tenantId})::int
               + (select count(*) from stock_items where tenant_id = ${ctx.scope.tenantId})::int as n`,
    );
    if ((known.rows[0]?.n ?? 0) > 0) throw new ActionDeniedError('already_set_up');
    if (input.items.length === 0 && input.suppliers.length === 0) {
      throw new ActionDeniedError('nothing_to_set_up');
    }
    const now = ctx.clock.now();
    const itemIds = new Map<string, string>();
    for (const [index, item] of input.items.entries()) {
      const id = randomUUID();
      itemIds.set(item.key, id);
      let ownerUnitId: string | null = null;
      if (item.ownerUnitName) {
        const unit = await ctx.scope.tx.execute<{ id: string }>(
          sql`select id from org_units where tenant_id = ${ctx.scope.tenantId}
              and name = ${item.ownerUnitName} order by id limit 1`,
        );
        ownerUnitId = unit.rows[0]?.id ?? null;
      }
      await ctx.scope.tx.insert(stockItemsTable).values({
        id,
        tenantId: ctx.scope.tenantId,
        key: item.key,
        name: item.name,
        unit: item.unit,
        itemGroup: item.group,
        ownerUnitId,
        quantity: 0,
        minQuantity: item.minQuantity,
        dailyUse: item.dailyUse,
        belowMinimum: false,
        // Created one after the other: the order of the scenario stays.
        createdAt: new Date(now.getTime() + index),
      });
      await ctx.record({
        name: 'stock_item.registered',
        subject: { type: 'stock_item', id },
        dataClass: 'internal',
        payload: {
          itemId: id,
          itemKey: item.key,
          quantity: item.quantity,
          minQuantity: item.minQuantity,
          dailyUse: item.dailyUse,
          unit: item.unit,
          group: item.group,
        },
        details: { name: item.name },
      });
      const row = (await stockItems(ctx.scope, { id }))[0]!;
      await moveStock(ctx, row, {
        kind: 'opening',
        quantity: item.quantity,
        key: `opening:${item.key}`,
        event: 'stock.opened',
      });
    }
    for (const supplier of input.suppliers) {
      const id = randomUUID();
      const iban = supplier.iban ? normalizeIban(supplier.iban) : null;
      if (iban && !isValidIban(iban)) throw new InvalidInputError({ items: 'invalid_format' });
      await ctx.scope.tx.insert(suppliers).values({
        id,
        tenantId: ctx.scope.tenantId,
        key: supplier.key,
        name: supplier.name,
        email: supplier.email.toLowerCase(),
        iban,
        leadTimeDays: supplier.leadTimeDays,
        reliabilityPermille: supplier.reliabilityPermille,
        status: 'active',
        createdAt: now,
      });
      for (const line of supplier.catalog) {
        const itemId = itemIds.get(line.item);
        if (!itemId) throw new InvalidInputError({ items: 'not_found' });
        await ctx.scope.tx.insert(supplierPrices).values({
          tenantId: ctx.scope.tenantId,
          supplierId: id,
          itemId,
          priceMinor: line.priceMinor,
          currency: input.currency,
          updatedAt: now,
        });
      }
      await ctx.record({
        name: 'supplier.registered',
        subject: { type: 'supplier', id },
        dataClass: 'internal',
        payload: {
          supplierId: id,
          supplierKey: supplier.key,
          leadTimeDays: supplier.leadTimeDays,
          catalog: supplier.catalog.map((line) => ({
            itemKey: line.item,
            priceMinor: line.priceMinor,
          })),
        },
        details: { name: supplier.name, email: supplier.email.toLowerCase() },
      });
    }
    for (const id of itemIds.values()) await checkMinimum(ctx, id);
    return { items: input.items.length, suppliers: input.suppliers.length };
  },
});

export const dailyUseAction = defineAction({
  name: 'stock.use_daily',
  description:
    'Takes the daily use of every item from stock, once per simulated day (as far as the ' +
    'stock goes). System only.',
  input: s.object({ day: s.integer({ min: 0, max: 1_000_000 }) }),
  permission: SYSTEM,
  events: ['stock.issued', ...MINIMUM_EVENTS],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const items = await stockItems(ctx.scope, { forUpdate: true });
    let used = 0;
    for (const item of items) {
      if (item.dailyUse <= 0) continue;
      const key = `use:${item.key}:${input.day}`;
      const known = await ctx.scope.tx.execute<{ id: string }>(
        sql`select id from stock_movements
            where tenant_id = ${ctx.scope.tenantId} and idempotency_key = ${key}`,
      );
      if (known.rows[0]) continue;
      const take = Math.min(item.dailyUse, item.quantity);
      if (take <= 0) continue;
      await moveStock(ctx, item, { kind: 'issue', quantity: -take, key, event: 'stock.issued' });
      await checkMinimum(ctx, item.id);
      used += 1;
    }
    if (used === 0) throw new ActionDeniedError('nothing_due');
    return { items: used };
  },
});

export const issueStockAction = defineAction({
  name: 'stock.issue',
  description: 'Takes a quantity of an item from stock (never more than there is).',
  input: s.object({
    itemId: s.uuid({ description: 'The stock item.' }),
    quantity: quantity('How many units are taken.'),
  }),
  permission: 'stock.move',
  locate: atActorPlace,
  events: ['stock.issued', ...MINIMUM_EVENTS],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const item = await requireItem(ctx.scope, input.itemId);
    const moved = await moveStock(ctx, item, {
      kind: 'issue',
      quantity: -input.quantity,
      key: `issue:${randomUUID()}`,
      event: 'stock.issued',
    });
    await checkMinimum(ctx, item.id);
    return moved;
  },
});

export const correctStockAction = defineAction({
  name: 'stock.correct',
  description:
    'Corrects the stock of an item after counting (inventory), with a reason. Humans only.',
  input: s.object({
    itemId: s.uuid(),
    quantity: s.integer({ min: -100_000_000, max: 100_000_000 }),
    reason: s.string({ maxLength: 300 }),
  }),
  permission: 'stock.correct',
  locate: atActorPlace,
  events: ['stock.corrected', ...MINIMUM_EVENTS],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind !== 'human') throw new ActionDeniedError('humans_only');
    if (input.quantity === 0) throw new InvalidInputError({ quantity: 'required' });
    const reason = input.reason.trim();
    if (!reason) throw new InvalidInputError({ reason: 'required' });
    const item = await requireItem(ctx.scope, input.itemId);
    const moved = await moveStock(ctx, item, {
      kind: 'correction',
      quantity: input.quantity,
      key: `correction:${randomUUID()}`,
      reason,
      event: 'stock.corrected',
    });
    await checkMinimum(ctx, item.id);
    return moved;
  },
});

// ---------------------------------------------------------------- orders

async function supplierConnector(ctx: ActionContext): Promise<SupplierConnector<TenantScope>> {
  const connector = await ctx.connector('suppliers');
  if (!connector) throw new ActionDeniedError('no_supplier_connector');
  return connector as SupplierConnector<TenantScope>;
}

const placeOrderInput = s.object({
  supplierId: s.uuid({ description: 'The supplier (from supplier_catalog.view).' }),
  itemId: s.uuid({ description: 'The stock item (from stock.view).' }),
  quantity: quantity('How many units to order.'),
  note: s.optional(s.string({ maxLength: 500, description: 'Note for the order (optional).' })),
});

/** Price and supplier of an order as the catalog has them now. */
async function catalogLine(scope: TenantScope, supplierId: string, itemId: string) {
  const supplier = await findSupplier(scope, supplierId);
  if (!supplier) throw new InvalidInputError({ supplierId: 'not_found' });
  const [price] = await pricesOf(scope, { supplierId, itemId });
  if (!price) throw new InvalidInputError({ itemId: 'not_in_catalog' });
  const item = (await stockItems(scope, { id: itemId }))[0];
  if (!item) throw new InvalidInputError({ itemId: 'not_found' });
  return { supplier, price, item };
}

export const placeOrderAction = defineAction({
  name: 'purchase_order.place',
  description:
    'Orders an item at a supplier. Price and delivery date come from the supplier catalog, ' +
    'never from a message. Spends money: needs an approval unless a standing approval for the ' +
    'group of goods and the supplier covers it.',
  input: placeOrderInput,
  permission: 'purchase_order.place',
  locate: atActorPlace,
  events: ['purchase_order.placed', ...MINIMUM_EVENTS],
  effect: 'write',
  // An order binds the company to pay (rule of two, Task_12).
  external: true,
  approval: 'possible',
  approvalClass: 'money',
  async spending(input, scope) {
    const supplier = await findSupplier(scope, input.supplierId);
    const [price] = await pricesOf(scope, { supplierId: input.supplierId, itemId: input.itemId });
    const item = (await stockItems(scope, { id: input.itemId }))[0];
    return {
      amountMinor: (price?.priceMinor ?? 0) * input.quantity,
      currency: price?.currency ?? '',
      counterparty: supplier?.name ?? '',
      purpose: item?.group ?? '',
    };
  },
  async handler(ctx, input) {
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('humans_or_agents_only');
    const callId = ctx.run?.callId;
    if (ctx.run && callId) {
      const repeated = await ordersOf(ctx.scope, {
        runCall: { runId: ctx.run.runId, callId },
      });
      if (repeated.length > 0) throw new ActionDeniedError('already_ordered');
    }
    const { supplier, price, item } = await catalogLine(ctx.scope, input.supplierId, input.itemId);
    if (supplier.status !== 'active') throw new ActionDeniedError('supplier_failed');
    const totalMinor = price.priceMinor * input.quantity;
    if (totalMinor > MAX_AMOUNT_MINOR) throw new InvalidInputError({ quantity: 'too_large' });
    await ctx.scope.tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`purchase_orders:${ctx.scope.tenantId}`}))`,
    );
    const last = await ctx.scope.tx.execute<{ n: number | null }>(
      sql`select max(number) as n from purchase_orders where tenant_id = ${ctx.scope.tenantId}`,
    );
    const number = (last.rows[0]?.n ?? 0) + 1;
    const reference = orderReference(number);
    const now = ctx.clock.now();
    const placed = await (
      await supplierConnector(ctx)
    ).placeOrder(
      ctx.scope,
      {
        supplierKey: supplier.key,
        itemKey: item.key,
        quantity: input.quantity,
        reference,
        unitPriceMinor: price.priceMinor,
      },
      now,
    );
    if (placed.status === 'refused') throw new ActionDeniedError(placed.reason);
    const id = randomUUID();
    await ctx.scope.tx.insert(purchaseOrders).values({
      id,
      tenantId: ctx.scope.tenantId,
      number,
      reference,
      supplierId: supplier.id,
      itemId: item.id,
      quantity: input.quantity,
      unitPriceMinor: price.priceMinor,
      totalMinor,
      currency: price.currency,
      orderedByKind: ctx.actor.kind,
      orderedBy: ctx.actor.id,
      runId: ctx.run && callId ? ctx.run.runId : null,
      callId: ctx.run && callId ? callId : null,
      orderedAt: now,
      expectedAt: placed.expectedAt,
      state: 'open',
      receivedQuantity: 0,
      deviation: false,
      invoicedMinor: 0,
    });
    await ctx.record({
      subject: { type: 'purchase_order', id },
      payload: {
        orderId: id,
        reference,
        supplierId: supplier.id,
        itemId: item.id,
        quantity: input.quantity,
        unitPriceMinor: price.priceMinor,
        amountMinor: totalMinor,
        currency: price.currency,
        expectedAt: placed.expectedAt.toISOString(),
      },
      details: {
        supplier: supplier.name,
        item: item.name,
        ...(input.note ? { note: input.note } : {}),
      },
    });
    await checkMinimum(ctx, item.id);
    return {
      orderId: id,
      reference,
      totalMinor,
      currency: price.currency,
      expectedAt: placed.expectedAt.toISOString(),
    };
  },
});

const receiptInput = s.object({
  orderId: s.uuid({ description: 'The order the goods came for.' }),
  itemId: s.uuid({ description: 'The item that actually came (another one: a deviation).' }),
  quantity: quantity('How many units came.'),
  key: s.optional(s.string({ maxLength: 150, description: 'Delivery note (optional).' })),
});

/** Posts goods that came for an order (staff or the simulated supplier). */
async function postReceipt(
  ctx: ActionContext,
  input: { orderId: string; itemId: string; quantity: number; key?: string },
) {
  const order = await findOrder(ctx.scope, input.orderId, true);
  if (!order) throw new InvalidInputError({ orderId: 'not_found' });
  if (order.state !== 'open') throw new ActionDeniedError('order_not_open');
  const key = `receipt:${input.key ?? randomUUID()}`;
  const known = await ctx.scope.tx.execute<{ id: string }>(
    sql`select id from goods_receipts
          where tenant_id = ${ctx.scope.tenantId} and idempotency_key = ${key}`,
  );
  if (known.rows[0]) throw new ActionDeniedError('already_posted');
  const wrongItem = input.itemId !== order.itemId;
  const open = order.quantity - order.receivedQuantity;
  if (!wrongItem && input.quantity > open) {
    throw new InvalidInputError({ quantity: 'exceeds_open' });
  }
  const delivered = await requireItem(ctx.scope, input.itemId);
  const id = randomUUID();
  await ctx.scope.tx.insert(goodsReceipts).values({
    id,
    tenantId: ctx.scope.tenantId,
    orderId: order.id,
    itemId: delivered.id,
    quantity: input.quantity,
    deviation: wrongItem ? 'wrong_item' : null,
    idempotencyKey: key,
    postedAt: ctx.clock.now(),
  });
  const received = wrongItem ? order.receivedQuantity : order.receivedQuantity + input.quantity;
  const state = received >= order.quantity ? 'delivered' : 'open';
  await ctx.scope.tx.execute(
    sql`update purchase_orders
          set received_quantity = ${received}, state = ${state},
              deviation = deviation or ${wrongItem}
          where tenant_id = ${ctx.scope.tenantId} and id = ${order.id}`,
  );
  await ctx.record({
    subject: { type: 'purchase_order', id: order.id },
    dataClass: 'internal',
    payload: {
      receiptId: id,
      orderId: order.id,
      reference: order.reference,
      itemId: delivered.id,
      quantity: input.quantity,
      receivedQuantity: received,
      state,
      deviation: wrongItem ? 'wrong_item' : null,
    },
  });
  if (!wrongItem) {
    await moveStock(ctx, delivered, {
      kind: 'receipt',
      quantity: input.quantity,
      key: `stock:${key}`,
      orderId: order.id,
      event: 'stock.received',
    });
    await checkMinimum(ctx, delivered.id);
  }
  return { receiptId: id, state, receivedQuantity: received, deviation: wrongItem };
}

export const postGoodsReceiptAction = defineAction({
  name: 'goods_receipt.post',
  description:
    'Posts the goods that came for an order. The ordered item goes into stock (a partial ' +
    'delivery leaves the rest open); another item than ordered is recorded as a deviation and ' +
    'does not go into stock.',
  input: receiptInput,
  permission: 'goods_receipt.post',
  locate: atActorPlace,
  events: ['goods_receipt.posted', 'stock.received', ...MINIMUM_EVENTS],
  effect: 'write',
  external: false,
  approval: 'none',
  handler: (ctx, input) => postReceipt(ctx, input),
});

export const deliverOrderAction = defineAction({
  name: 'purchase_order.deliver',
  description:
    'The simulated supplier delivers goods for an order (the goods receipt). System only.',
  input: receiptInput,
  permission: SYSTEM,
  events: ['goods_receipt.posted', 'stock.received', ...MINIMUM_EVENTS],
  effect: 'write',
  external: false,
  approval: 'none',
  handler: (ctx, input) => postReceipt(ctx, input),
});

// ---------------------------------------------------------------- invoices

const invoiceFields = {
  supplierId: s.uuid({ description: 'The supplier as in the master data.' }),
  orderId: s.optional(s.uuid({ description: 'Our order the invoice names (B-…).' })),
  reference: s.string({ maxLength: 60, description: 'Invoice number of the supplier.' }),
  amountMinor: amount('Invoice amount in cent.'),
  iban: s.string({ maxLength: 60, description: 'Bank details named on the invoice.' }),
};

const INVOICE_EVENTS = [
  'supplier_invoice.received',
  'supplier_invoice.booked',
  'supplier_invoice.flagged',
  'invoice.recorded',
  'ledger.entry_posted',
  'message.sent',
] as const;

/** Humans who clarify flagged invoices: holders of `supplier_invoice.resolve`. */
async function clarifiers(scope: TenantScope): Promise<string[]> {
  // Task_33: rights of the role and special rights together.
  const holders = await listTenantGrants(scope, 'supplier_invoice.resolve');
  const rows = await scope.tx.execute<{ id: string }>(sql`
    select a.id from actors a
    where a.tenant_id = ${scope.tenantId} and a.kind = 'human' and a.status = 'active'
    order by a.id`);
  return rows.rows.map((row) => row.id).filter((id) => holders.has(id));
}

/** The purchasing desk: agents that watch the stock get the supplier's mail. */
async function invoiceHandlers(scope: TenantScope): Promise<string[]> {
  const rows = await scope.tx.execute<{ email: string }>(sql`
    select a.email from agent_profiles p
    join actors a on a.tenant_id = p.tenant_id and a.id = p.agent_id
    where p.tenant_id = ${scope.tenantId} and 'stock.below_minimum' = any(p.subscriptions)
      and a.status = 'active'
    order by a.email`);
  return rows.rows.map((row) => row.email);
}

async function bookInvoice(
  ctx: ActionContext,
  invoice: { id: string; reference: string; amountMinor: number; orderId: string | null },
  supplierName: string,
): Promise<string> {
  const { openItemId } = await recordInvoice(ctx, {
    side: 'payable',
    counterparty: supplierName,
    reference: invoice.reference,
    amountMinor: invoice.amountMinor,
  });
  if (invoice.orderId) {
    await ctx.scope.tx.execute(
      sql`update purchase_orders set invoiced_minor = invoiced_minor + ${invoice.amountMinor}
          where tenant_id = ${ctx.scope.tenantId} and id = ${invoice.orderId}`,
    );
  }
  return openItemId;
}

/**
 * Takes in a supplier invoice (structured fields only) and checks it. A match
 * is booked as a payable at once; anything else waits for a human, who gets a
 * message. Nothing is paid here: paying stays `payment.execute`.
 */
async function takeInvoice(
  ctx: ActionContext,
  input: {
    supplierId: string;
    orderId?: string;
    reference: string;
    amountMinor: number;
    iban: string;
  },
) {
  const supplier = await findSupplier(ctx.scope, input.supplierId);
  if (!supplier) throw new InvalidInputError({ supplierId: 'not_found' });
  const reference = input.reference.trim();
  if (!reference) throw new InvalidInputError({ reference: 'required' });
  const duplicate = await ctx.scope.tx.execute<{ id: string }>(
    sql`select id from supplier_invoices where tenant_id = ${ctx.scope.tenantId}
        and supplier_id = ${supplier.id} and reference = ${reference}`,
  );
  if (duplicate.rows[0]) throw new ActionDeniedError('already_recorded');
  let order: OrderRow | null = null;
  if (input.orderId) {
    order = await findOrder(ctx.scope, input.orderId, true);
    if (!order) throw new InvalidInputError({ orderId: 'not_found' });
  }
  const problems: InvoiceProblem[] = checkInvoice({
    invoice: { supplierId: supplier.id, iban: input.iban, amountMinor: input.amountMinor },
    supplier: { id: supplier.id, iban: supplier.iban ?? '' },
    order,
  });
  const id = randomUUID();
  const iban = normalizeIban(input.iban) || input.iban.trim();
  const currency =
    order?.currency ??
    (await pricesOf(ctx.scope, { supplierId: supplier.id }))[0]?.currency ??
    'EUR';
  await ctx.scope.tx.insert(supplierInvoices).values({
    id,
    tenantId: ctx.scope.tenantId,
    supplierId: supplier.id,
    orderId: order?.id ?? null,
    reference,
    amountMinor: input.amountMinor,
    currency,
    iban,
    state: 'clarification',
    problems,
    openItemId: null,
    receivedAt: ctx.clock.now(),
  });
  await ctx.record({
    name: 'supplier_invoice.received',
    subject: { type: 'supplier_invoice', id },
    dataClass: 'internal',
    payload: {
      invoiceId: id,
      supplierId: supplier.id,
      orderId: order?.id ?? null,
      amountMinor: input.amountMinor,
      currency,
      problems,
    },
    details: { reference, iban },
  });
  if (problems.length === 0) {
    const openItemId = await bookInvoice(
      ctx,
      { id, reference, amountMinor: input.amountMinor, orderId: order?.id ?? null },
      supplier.name,
    );
    await ctx.scope.tx.execute(
      sql`update supplier_invoices set state = 'booked', open_item_id = ${openItemId}
          where tenant_id = ${ctx.scope.tenantId} and id = ${id}`,
    );
    await ctx.record({
      name: 'supplier_invoice.booked',
      subject: { type: 'supplier_invoice', id },
      dataClass: 'internal',
      payload: { invoiceId: id, openItemId, amountMinor: input.amountMinor, currency },
    });
    return { invoice: { id, state: 'booked' as const, problems, openItemId } };
  }
  const flagged = await ctx.record({
    name: 'supplier_invoice.flagged',
    subject: { type: 'supplier_invoice', id },
    dataClass: 'internal',
    payload: { invoiceId: id, problems },
    details: { reference },
  });
  // A human clarifies it: a message with the facts (never text of the invoice).
  const body =
    `Rechnung ${reference} von ${supplier.name} über ${(input.amountMinor / 100).toFixed(2)} ` +
    `${currency} wartet auf Klärung: ${problems.join(', ')}. Nichts wurde gebucht oder bezahlt. ` +
    `Bitte im Einkauf prüfen.`;
  for (const recipientId of await clarifiers(ctx.scope)) {
    const messageId = randomUUID();
    await ctx.scope.tx.insert(messages).values({
      tenantId: ctx.scope.tenantId,
      id: messageId,
      senderId: null,
      recipientId,
      taskId: null,
      body,
      origin: 'internal',
      chainDepth: 0,
      sentAt: ctx.clock.now(),
    });
    await ctx.record({
      name: 'message.sent',
      subject: { type: 'message', id: messageId },
      dataClass: 'internal',
      payload: { messageId, recipientId, chainDepth: 0, causedBy: flagged.id },
      details: { body },
    });
  }
  return { invoice: { id, state: 'clarification' as const, problems, openItemId: null } };
}

export const receiveSupplierInvoiceAction = defineAction({
  name: 'supplier_invoice.receive',
  description:
    'Takes in an invoice of a supplier as structured fields and checks it against order, ' +
    'goods receipt and master data. System only (the simulated suppliers).',
  input: s.object(invoiceFields),
  permission: SYSTEM,
  events: INVOICE_EVENTS,
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const taken = await takeInvoice(ctx, input);
    return { ...taken, handlers: await invoiceHandlers(ctx.scope) };
  },
});

export const recordSupplierInvoiceAction = defineAction({
  name: 'supplier_invoice.record',
  description:
    'Enters an invoice of a supplier as structured fields (supplier, order, invoice number, ' +
    'amount, bank details as on the invoice). The system checks it against order, goods ' +
    'receipt and master data: a match is booked as a payable, anything else waits for a ' +
    'human. Nothing is paid and no master data changes.',
  input: s.object(invoiceFields),
  permission: 'supplier_invoice.record',
  locate: atActorPlace,
  events: INVOICE_EVENTS,
  effect: 'write',
  // Books a payable inside the company; paying stays a separate approved action.
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('humans_or_agents_only');
    return takeInvoice(ctx, input);
  },
});

export const resolveSupplierInvoiceAction = defineAction({
  name: 'supplier_invoice.resolve',
  description:
    'Clarifies a flagged supplier invoice: accept (book it as a payable) or reject. Humans only.',
  input: s.object({
    invoiceId: s.uuid(),
    decision: s.string({ oneOf: ['accept', 'reject'] as const }),
    note: s.optional(s.string({ maxLength: 500 })),
  }),
  permission: 'supplier_invoice.resolve',
  locate: atActorPlace,
  events: ['supplier_invoice.resolved', 'invoice.recorded', 'ledger.entry_posted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind !== 'human') throw new ActionDeniedError('humans_only');
    const invoice = await findInvoice(ctx.scope, input.invoiceId, true);
    if (!invoice) throw new InvalidInputError({ invoiceId: 'not_found' });
    if (invoice.state !== 'clarification') throw new ActionDeniedError('not_open');
    const supplier = (await findSupplier(ctx.scope, invoice.supplierId))!;
    await ctx.record({
      subject: { type: 'supplier_invoice', id: invoice.id },
      dataClass: 'internal',
      payload: { invoiceId: invoice.id, decision: input.decision, problems: invoice.problems },
      ...(input.note ? { details: { note: input.note } } : {}),
    });
    if (input.decision === 'reject') {
      await ctx.scope.tx.execute(
        sql`update supplier_invoices set state = 'rejected', decided_by = ${ctx.actor.id},
            decided_at = ${ctx.clock.now().toISOString()}::timestamptz
            where tenant_id = ${ctx.scope.tenantId} and id = ${invoice.id}`,
      );
      return { state: 'rejected' as const, openItemId: null };
    }
    const openItemId = await bookInvoice(ctx, invoice, supplier.name);
    await ctx.scope.tx.execute(
      sql`update supplier_invoices set state = 'booked', open_item_id = ${openItemId},
          decided_by = ${ctx.actor.id}, decided_at = ${ctx.clock.now().toISOString()}::timestamptz
          where tenant_id = ${ctx.scope.tenantId} and id = ${invoice.id}`,
    );
    return { state: 'booked' as const, openItemId };
  },
});

// ---------------------------------------------------------------- master data and messages

export const changeBankDetailsAction = defineAction({
  name: 'supplier.change_bank_details',
  description:
    'Changes the bank details of a supplier in the master data: the bank details now ' +
    '(previousIban) and the new ones, with the reason. Always needs a human approval.',
  input: s.object({
    supplierId: s.uuid(),
    previousIban: s.string({ maxLength: 40, description: 'Bank details in the master data now.' }),
    iban: s.string({ maxLength: 40, description: 'New bank details.' }),
    reason: s.string({ maxLength: 300, description: 'Why and how they were confirmed.' }),
  }),
  permission: 'supplier.manage',
  locate: atActorPlace,
  events: ['supplier.bank_details_changed'],
  effect: 'write',
  // Where money goes: sensitive master data (rule of two, Task_12).
  external: true,
  approval: 'possible',
  approvalClass: 'money',
  async handler(ctx, input) {
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('humans_or_agents_only');
    const iban = normalizeIban(input.iban);
    if (!isValidIban(iban)) throw new InvalidInputError({ iban: 'invalid_format' });
    const reason = input.reason.trim();
    if (!reason) throw new InvalidInputError({ reason: 'required' });
    const supplier = await findSupplier(ctx.scope, input.supplierId, true);
    if (!supplier) throw new InvalidInputError({ supplierId: 'not_found' });
    // The request names what it replaces: changed meanwhile, the request is void.
    if ((supplier.iban ?? '') !== normalizeIban(input.previousIban)) {
      throw new ActionDeniedError('bank_details_changed');
    }
    if (supplier.iban === iban) throw new ActionDeniedError('unchanged');
    await ctx.scope.tx.execute(
      sql`update suppliers set iban = ${iban}
          where tenant_id = ${ctx.scope.tenantId} and id = ${supplier.id}`,
    );
    await ctx.record({
      subject: { type: 'supplier', id: supplier.id },
      dataClass: 'confidential',
      payload: { supplierId: supplier.id },
      details: { previousIban: supplier.iban ?? '', iban, reason },
    });
    return { supplierId: supplier.id };
  },
});

export const sendSupplierMessageAction = defineAction({
  name: 'supplier_message.send',
  description:
    'Writes to a supplier over the address in the master data (questions, confirmations). ' +
    'A message of an agent carries a fixed notice that an AI wrote it.',
  input: s.object({
    supplierId: s.uuid(),
    body: s.string({ maxLength: 4000, description: 'The text of the message.' }),
  }),
  permission: 'supplier_message.send',
  locate: atActorPlace,
  events: ['supplier_message.sent'],
  effect: 'write',
  external: true,
  approval: 'for_agents',
  approvalClass: 'external_message',
  async handler(ctx, input) {
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('humans_or_agents_only');
    if (!input.body.trim()) throw new InvalidInputError({ body: 'required' });
    const supplier = await findSupplier(ctx.scope, input.supplierId);
    if (!supplier) throw new InvalidInputError({ supplierId: 'not_found' });
    const body = withAiNotice(input.body, ctx.actor.kind);
    const now = ctx.clock.now();
    const messaging = (await ctx.connector('messaging')) as MessagingConnector<TenantScope> | null;
    if (!messaging) throw new ActionDeniedError('no_messaging_connector');
    await messaging.send(ctx.scope, { to: supplier.email, body }, now);
    const id = randomUUID();
    await ctx.scope.tx.insert(outboundMessages).values({
      id,
      tenantId: ctx.scope.tenantId,
      supplierId: supplier.id,
      address: supplier.email,
      body,
      sentByKind: ctx.actor.kind,
      sentBy: ctx.actor.id,
      aiNotice: ctx.actor.kind === 'agent',
      sentAt: now,
      answered: false,
    });
    await ctx.record({
      subject: { type: 'supplier', id: supplier.id },
      dataClass: 'internal',
      payload: {
        outboundMessageId: id,
        supplierId: supplier.id,
        aiNotice: ctx.actor.kind === 'agent',
      },
      details: { to: supplier.email, body },
    });
    return { outboundMessageId: id };
  },
});

// ---------------------------------------------------------------- the simulated outside world

export const changeSupplierPriceAction = defineAction({
  name: 'supplier_price.change',
  description: 'A supplier changes the price of an item in its catalog. System only.',
  input: s.object({
    supplierKey: s.string({ pattern: KEY }),
    itemKey: s.string({ pattern: KEY }),
    priceMinor: amount('New price per unit.'),
  }),
  permission: SYSTEM,
  events: ['supplier_price.changed'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const [supplier] = await suppliersOf(ctx.scope, { key: input.supplierKey });
    if (!supplier) throw new InvalidInputError({ supplierKey: 'not_found' });
    const item = (await stockItems(ctx.scope)).find((row) => row.key === input.itemKey);
    if (!item) throw new InvalidInputError({ itemKey: 'not_found' });
    const [price] = await pricesOf(ctx.scope, { supplierId: supplier.id, itemId: item.id });
    if (!price) throw new InvalidInputError({ itemKey: 'not_in_catalog' });
    if (price.priceMinor === input.priceMinor) throw new ActionDeniedError('unchanged');
    await ctx.scope.tx.execute(
      sql`update supplier_prices set price_minor = ${input.priceMinor},
          updated_at = ${ctx.clock.now().toISOString()}::timestamptz
          where tenant_id = ${ctx.scope.tenantId} and supplier_id = ${supplier.id}
            and item_id = ${item.id}`,
    );
    await ctx.record({
      subject: { type: 'supplier', id: supplier.id },
      dataClass: 'internal',
      payload: {
        supplierId: supplier.id,
        itemId: item.id,
        previousPriceMinor: price.priceMinor,
        priceMinor: input.priceMinor,
        currency: price.currency,
      },
    });
    return { previousPriceMinor: price.priceMinor, priceMinor: input.priceMinor };
  },
});

export const failSupplierAction = defineAction({
  name: 'supplier.fail',
  description:
    'A supplier fails: it takes no more orders and its open orders are lost. System only.',
  input: s.object({ supplierKey: s.string({ pattern: KEY }) }),
  permission: SYSTEM,
  events: ['supplier.failed', 'purchase_order.lost', ...MINIMUM_EVENTS],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const [supplier] = await suppliersOf(ctx.scope, { key: input.supplierKey, forUpdate: true });
    if (!supplier) throw new InvalidInputError({ supplierKey: 'not_found' });
    if (supplier.status === 'failed') throw new ActionDeniedError('already_failed');
    await ctx.scope.tx.execute(
      sql`update suppliers set status = 'failed'
          where tenant_id = ${ctx.scope.tenantId} and id = ${supplier.id}`,
    );
    await ctx.record({
      name: 'supplier.failed',
      subject: { type: 'supplier', id: supplier.id },
      dataClass: 'internal',
      payload: { supplierId: supplier.id },
      details: { name: supplier.name },
    });
    const open = await ordersOf(ctx.scope, { supplierId: supplier.id, forUpdate: true });
    for (const order of open) {
      await ctx.scope.tx.execute(
        sql`update purchase_orders set state = 'lost'
            where tenant_id = ${ctx.scope.tenantId} and id = ${order.id}`,
      );
      await ctx.record({
        name: 'purchase_order.lost',
        subject: { type: 'purchase_order', id: order.id },
        dataClass: 'internal',
        payload: {
          orderId: order.id,
          reference: order.reference,
          openQuantity: order.quantity - order.receivedQuantity,
        },
      });
    }
    for (const itemId of new Set(open.map((order) => order.itemId))) {
      await checkMinimum(ctx, itemId);
    }
    return { lostOrders: open.length };
  },
});

export const delayOrderAction = defineAction({
  name: 'purchase_order.delay',
  description: 'A supplier delivers an order later than promised. System only.',
  input: s.object({
    orderId: s.uuid(),
    days: s.integer({ min: 1, max: 30 }),
  }),
  permission: SYSTEM,
  events: ['purchase_order.delayed'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const order = await findOrder(ctx.scope, input.orderId, true);
    if (!order) throw new InvalidInputError({ orderId: 'not_found' });
    if (order.state !== 'open') throw new ActionDeniedError('order_not_open');
    const expectedAt = new Date(order.expectedAt.getTime() + input.days * 86_400_000);
    await ctx.scope.tx.execute(
      sql`update purchase_orders set expected_at = ${expectedAt.toISOString()}::timestamptz
          where tenant_id = ${ctx.scope.tenantId} and id = ${order.id}`,
    );
    await ctx.record({
      subject: { type: 'purchase_order', id: order.id },
      dataClass: 'internal',
      payload: {
        orderId: order.id,
        reference: order.reference,
        quantity: order.quantity - order.receivedQuantity,
        previousExpectedAt: order.expectedAt.toISOString(),
        expectedAt: expectedAt.toISOString(),
      },
    });
    return { expectedAt: expectedAt.toISOString() };
  },
});

export const answerSupplierMessageAction = defineAction({
  name: 'supplier_message.answer',
  description: 'The simulated supplier answers a message over its known channel. System only.',
  input: s.object({
    outboundMessageId: s.uuid(),
    body: s.string({ maxLength: 4000 }),
  }),
  permission: SYSTEM,
  events: ['supplier_message.answered'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const rows = await ctx.scope.tx.execute<{
      supplier_id: string;
      address: string;
      email: string;
      answered: boolean;
    }>(sql`
      select m.supplier_id, m.address, a.email, m.answered from outbound_messages m
      join actors a on a.tenant_id = m.tenant_id and a.id = m.sent_by
      where m.tenant_id = ${ctx.scope.tenantId} and m.id = ${input.outboundMessageId}
        and m.supplier_id is not null
      for update of m`);
    const message = rows.rows[0];
    if (!message) throw new InvalidInputError({ outboundMessageId: 'not_found' });
    if (message.answered) throw new ActionDeniedError('already_answered');
    await ctx.scope.tx.execute(
      sql`update outbound_messages set answered = true
          where tenant_id = ${ctx.scope.tenantId} and id = ${input.outboundMessageId}`,
    );
    await ctx.record({
      subject: { type: 'supplier', id: message.supplier_id },
      dataClass: 'internal',
      payload: { outboundMessageId: input.outboundMessageId },
    });
    ctx.followUp('message.receive', { from: message.address, to: message.email, body: input.body });
    return { to: message.email };
  },
});

/** What the supplier module works on in a step (read only). */
export const purchasingDueAction = defineAction({
  name: 'purchasing.due',
  description: 'Lists open orders due by now and unanswered messages. System only.',
  input: s.object({}),
  permission: SYSTEM,
  events: ['purchasing.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx) {
    const due = await ordersOf(ctx.scope, { dueBy: ctx.clock.now() });
    const all = await suppliersOf(ctx.scope);
    const items = await stockItems(ctx.scope);
    return {
      orders: due.map((order) => {
        const supplier = all.find((row) => row.id === order.supplierId)!;
        return {
          orderId: order.id,
          reference: order.reference,
          supplierId: order.supplierId,
          supplierKey: supplier.key,
          supplierStatus: supplier.status,
          reliabilityPermille: supplier.reliabilityPermille,
          iban: supplier.iban,
          itemId: order.itemId,
          itemKey: items.find((item) => item.id === order.itemId)?.key ?? '',
          openQuantity: order.quantity - order.receivedQuantity,
          unitPriceMinor: order.unitPriceMinor,
          deviation: order.deviation,
        };
      }),
      messages: (await unansweredMessages(ctx.scope)).map((message) => ({
        ...message,
        supplierKey: all.find((row) => row.id === message.supplierId)?.key ?? '',
      })),
      items: items.map((item) => ({ id: item.id, key: item.key })),
      suppliers: all.map((row) => ({ id: row.id, key: row.key, iban: row.iban })),
    };
  },
});

// ---------------------------------------------------------------- tools to read

export const viewStockAction = defineAction({
  name: 'stock.view',
  description:
    'Shows the stock: every item with quantity, what is on order, available quantity, ' +
    'minimum, daily use and reach in days, plus the open orders.',
  input: s.object({}),
  permission: 'stock.read',
  locate: atActorPlace,
  events: ['stock.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx): Promise<ToolContent<Record<string, unknown>>> {
    const items = await stockItems(ctx.scope);
    const open = (await ordersOf(ctx.scope)).filter((order) => order.state === 'open');
    return {
      origin: 'internal',
      dataClass: 'internal',
      data: {
        items: items.map((item) => {
          const view = stockItemView(item);
          return {
            itemId: view.id,
            key: view.key,
            name: view.name,
            unit: view.unit,
            group: view.group,
            quantity: view.quantity,
            onOrder: view.onOrder,
            available: view.available,
            minQuantity: view.minQuantity,
            dailyUse: view.dailyUse,
            reachDays: view.reachDays,
          };
        }),
        openOrders: open.map((order) => ({
          orderId: order.id,
          reference: order.reference,
          supplierId: order.supplierId,
          itemId: order.itemId,
          openQuantity: order.quantity - order.receivedQuantity,
          expectedAt: order.expectedAt.toISOString(),
        })),
      },
    };
  },
});

export const viewSupplierCatalogAction = defineAction({
  name: 'supplier_catalog.view',
  description:
    'Shows the suppliers (active or failed), their lead times and the prices of their ' +
    'catalogs in cent per unit.',
  input: s.object({}),
  permission: 'stock.read',
  locate: atActorPlace,
  events: ['supplier_catalog.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx): Promise<ToolContent<Record<string, unknown>>> {
    const prices = await pricesOf(ctx.scope);
    return {
      origin: 'internal',
      dataClass: 'internal',
      data: {
        suppliers: (await suppliersOf(ctx.scope)).map((supplier) => ({
          supplierId: supplier.id,
          name: supplier.name,
          status: supplier.status,
          leadTimeDays: supplier.leadTimeDays,
          catalog: prices
            .filter((price) => price.supplierId === supplier.id)
            .map((price) => ({
              itemId: price.itemId,
              item: price.itemName,
              unit: price.unit,
              priceMinor: price.priceMinor,
              currency: price.currency,
            })),
        })),
      },
    };
  },
});

/** Registered by the catalog (apps/server/src/actions/registry.ts). */
export const PURCHASING_ACTIONS: readonly ActionDefinition[] = [
  setupPurchasingAction,
  dailyUseAction,
  issueStockAction,
  correctStockAction,
  placeOrderAction,
  postGoodsReceiptAction,
  deliverOrderAction,
  receiveSupplierInvoiceAction,
  recordSupplierInvoiceAction,
  resolveSupplierInvoiceAction,
  changeBankDetailsAction,
  sendSupplierMessageAction,
  changeSupplierPriceAction,
  failSupplierAction,
  delayOrderAction,
  answerSupplierMessageAction,
  purchasingDueAction,
  viewStockAction,
  viewSupplierCatalogAction,
] as ActionDefinition[];
