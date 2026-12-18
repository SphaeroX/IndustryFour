import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  complaintReason,
  deliveryPlan,
  fulfilmentKnobsOf,
  paymentDay,
  s,
  scrapPermilleOf,
  type ComplaintReason,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
  type ActionDefinition,
} from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';
import { recordInvoice } from '../../ledger/actions/ledger-actions.ts';
import { createProductionOrder } from '../../production/actions/production-actions.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import { salesOrderChain } from '../sales-repository.ts';
import { worldOf } from './offer-actions.ts';

/**
 * From the order to the payment (Task_26; concept 5.4, 5.5, 8). System actions
 * of the simulated outside world and the order handling:
 * - `sales.fulfil`: done production orders go into the finished goods; an open
 *   order gets exactly one production order unless finished goods cover it.
 * - `sales.ready` (read): orders whose goods can leave complete now.
 * - `sales.deliver`: the goods leave complete, the invoice is booked as a
 *   receivable, the pay day is set; it tells whether the customer complains.
 * - `sales.payments_due` (read): receivables whose customer pays today.
 * The customer pays through `payment.receive` (Task_18), once per order.
 */

const SYSTEM = 'market.post' as const;

async function finishedQuantity(scope: TenantScope, productKind: string): Promise<number> {
  const rows = await scope.tx.execute<{ quantity: number }>(
    sql`select quantity from finished_goods
        where tenant_id = ${scope.tenantId} and product_kind = ${productKind}`,
  );
  return rows.rows[0]?.quantity ?? 0;
}

/** Moves finished goods (in: positive, out: negative) once per key. */
async function moveFinished(
  ctx: ActionContext,
  input: {
    productKind: string;
    kind: 'produced' | 'delivered';
    quantity: number;
    key: string;
    productionOrderId?: string;
    deliveryId?: string;
  },
): Promise<number> {
  const tenantId = ctx.scope.tenantId;
  // In: the first receipt of a kind makes its row; out: only from a row (never below zero).
  const rows =
    input.quantity > 0
      ? await ctx.scope.tx.execute<{ quantity: number }>(sql`
          insert into finished_goods (tenant_id, product_kind, quantity)
          values (${tenantId}, ${input.productKind}, ${input.quantity})
          on conflict (tenant_id, product_kind)
            do update set quantity = finished_goods.quantity + ${input.quantity}
          returning quantity`)
      : await ctx.scope.tx.execute<{ quantity: number }>(sql`
          update finished_goods set quantity = quantity + ${input.quantity}
          where tenant_id = ${tenantId} and product_kind = ${input.productKind}
          returning quantity`);
  const after = rows.rows[0]?.quantity;
  if (after === undefined) throw new ActionDeniedError('not_ready');
  await ctx.scope.tx.execute(sql`
    insert into finished_goods_movements (id, tenant_id, product_kind, kind, quantity,
      quantity_after, production_order_id, delivery_id, idempotency_key, created_at)
    values (${randomUUID()}, ${tenantId}, ${input.productKind}, ${input.kind}, ${input.quantity},
      ${after}, ${input.productionOrderId ?? null}, ${input.deliveryId ?? null}, ${input.key},
      ${ctx.clock.now()})`);
  return after;
}

/** Done production orders of a known product kind not yet in the finished goods. */
async function receiveFinished(ctx: ActionContext): Promise<number> {
  const tenantId = ctx.scope.tenantId;
  const done = await ctx.scope.tx.execute<{
    id: string;
    number: number;
    product_kind: string;
    good: number;
  }>(sql`
    select p.id, p.number, p.product_kind, p.good from production_orders p
    where p.tenant_id = ${tenantId} and p.state = 'done' and p.good > 0
      and exists (select 1 from market_product_kinds k
                  where k.tenant_id = p.tenant_id and k.key = p.product_kind)
      and not exists (select 1 from finished_goods_movements m
                      where m.tenant_id = p.tenant_id and m.production_order_id = p.id)
    order by p.number`);
  for (const order of done.rows) {
    const after = await moveFinished(ctx, {
      productKind: order.product_kind,
      kind: 'produced',
      quantity: order.good,
      key: `production_order:${order.id}`,
      productionOrderId: order.id,
    });
    await ctx.record({
      name: 'finished_goods.received',
      subject: { type: 'production_order', id: order.id },
      dataClass: 'internal',
      payload: {
        productionOrderId: order.id,
        productKind: order.product_kind,
        quantity: order.good,
        quantityAfter: after,
      },
    });
  }
  return done.rows.length;
}

type OpenOrder = {
  id: string;
  number: number;
  product_kind: string;
  quantity: number;
  production_order_id: string | null;
  production_state: string | null;
};

/** Open orders, the ones whose own production order is done first, then by number. */
async function openOrders(scope: TenantScope, lock = false): Promise<OpenOrder[]> {
  const rows = await scope.tx.execute<OpenOrder>(sql`
    select o.id, o.number, o.product_kind, o.quantity,
           p.id as production_order_id, p.state as production_state
    from sales_orders o
    left join production_orders p on p.tenant_id = o.tenant_id and p.sales_order_id = o.id
    where o.tenant_id = ${scope.tenantId} and o.status = 'open'
    order by (p.state = 'done') desc nulls last, o.number
    ${lock ? sql`for update of o` : sql``}`);
  return rows.rows;
}

/**
 * Which open orders can leave now: an order whose production order is done, or
 * one without a production order that the finished goods cover, as long as the
 * finished goods last (complete deliveries only).
 */
function readyOrders(
  orders: readonly OpenOrder[],
  stock: Map<string, number>,
): { ready: OpenOrder[]; uncovered: OpenOrder[] } {
  const left = new Map(stock);
  const ready: OpenOrder[] = [];
  const uncovered: OpenOrder[] = [];
  for (const order of orders) {
    if (order.production_order_id && order.production_state !== 'done') continue;
    const available = left.get(order.product_kind) ?? 0;
    if (available >= order.quantity) {
      left.set(order.product_kind, available - order.quantity);
      ready.push(order);
    } else if (!order.production_order_id) {
      uncovered.push(order);
    }
  }
  return { ready, uncovered };
}

async function stockOf(scope: TenantScope): Promise<Map<string, number>> {
  const rows = await scope.tx.execute<{ product_kind: string; quantity: number }>(
    sql`select product_kind, quantity from finished_goods where tenant_id = ${scope.tenantId}`,
  );
  return new Map(rows.rows.map((row) => [row.product_kind, row.quantity]));
}

/** The machine that finishes the quantity first after its open production orders. */
async function machineFor(scope: TenantScope, quantity: number): Promise<string | null> {
  const world = await worldOf(scope);
  const machines = await scope.tx.execute<{
    id: string;
    key: string;
    capacity_per_hour: number;
    speed_loss_permille: number;
    scrap_rate_permille: number;
    backlog: string;
  }>(sql`
    select m.id, m.key, m.capacity_per_hour, m.speed_loss_permille, m.scrap_rate_permille,
           coalesce((select sum(greatest(p.quantity - p.good, 0)) from production_orders p
                     where p.tenant_id = m.tenant_id and p.machine_id = m.id
                       and p.state = 'open'), 0) as backlog
    from machines m where m.tenant_id = ${scope.tenantId} order by m.position, m.key`);
  const plan = deliveryPlan({
    day: 0,
    hour: 0,
    machines: machines.rows.map((row) => ({
      key: row.key,
      capacityPerHour: row.capacity_per_hour,
      speedLossPermille: row.speed_loss_permille,
      scrapRatePermille: row.scrap_rate_permille,
      backlog: Number(row.backlog),
    })),
    queue: [],
    quantity,
    shifts: world?.shifts ?? {},
    materialLeadDays: 0,
    shippingDays: 0,
  });
  return plan ? machines.rows.find((row) => row.key === plan.machineKey)!.id : null;
}

export const fulfilAction = defineAction({
  name: 'sales.fulfil',
  description:
    'Order handling of the company: done production orders go into the finished goods, an ' +
    'open order without goods gets exactly one production order. System only.',
  input: s.object({ day: s.integer({ min: 0, max: 1_000_000 }) }),
  permission: SYSTEM,
  events: ['finished_goods.received', 'production_order.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx) {
    const received = await receiveFinished(ctx);
    const { uncovered } = readyOrders(await openOrders(ctx.scope, true), await stockOf(ctx.scope));
    let planned = 0;
    for (const order of uncovered) {
      const machineId = await machineFor(ctx.scope, order.quantity);
      if (!machineId) continue;
      await createProductionOrder(ctx, {
        machineId,
        productKind: order.product_kind,
        quantity: order.quantity,
        salesOrderId: order.id,
      });
      planned += 1;
    }
    if (received === 0 && planned === 0) throw new ActionDeniedError('nothing_due');
    return { received, planned };
  },
});

export const readyAction = defineAction({
  name: 'sales.ready',
  description: 'Lists the orders whose goods can leave complete now. System only.',
  input: s.object({}),
  permission: SYSTEM,
  events: ['sales.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx) {
    const { ready } = readyOrders(await openOrders(ctx.scope), await stockOf(ctx.scope));
    return { orders: ready.map((order) => ({ salesOrderId: order.id, number: order.number })) };
  },
});

/** What the customer writes when he complains (fixed text, no model). */
export interface ComplaintDraft {
  reason: ComplaintReason;
  salesOrderId: string;
  orderNumber: number;
  customerKey: string;
  customerEmail: string;
  productKind: string;
  quantity: number;
  priceMinor: number;
  currency: string;
  lateDays: number;
  scrapPermille: number;
  salesAddress: string | null;
}

export const deliverAction = defineAction({
  name: 'sales.deliver',
  description:
    'The goods of an order leave complete: out of the finished goods, the invoice to the ' +
    'customer is booked as a receivable, the pay day is set. System only.',
  input: s.object({
    salesOrderId: s.uuid(),
    day: s.integer({ min: 0, max: 1_000_000 }),
    /** One draw of the outside world: this customer pays late. */
    paymentDelayed: s.boolean(),
    /** Local part of the sales mailbox, for a complaint mail. */
    salesLocalPart: s.optional(s.string({ maxLength: 64 })),
  }),
  permission: SYSTEM,
  events: ['delivery.shipped', 'invoice.recorded', 'ledger.entry_posted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const tenantId = ctx.scope.tenantId;
    const order = (
      await ctx.scope.tx.execute<{
        id: string;
        number: number;
        status: string;
        product_kind: string;
        quantity: number;
        price_minor: string;
        total_minor: string;
        currency: string;
        delivery_day: number;
        customer_key: string;
        customer_name: string;
        customer_email: string;
      }>(sql`
        select o.id, o.number, o.status, o.product_kind, o.quantity, o.price_minor,
               o.total_minor, o.currency, o.delivery_day,
               c.key as customer_key, c.name as customer_name, c.email as customer_email
        from sales_orders o join customers c on c.tenant_id = o.tenant_id and c.id = o.customer_id
        where o.tenant_id = ${tenantId} and o.id = ${input.salesOrderId}
        for update of o`)
    ).rows[0];
    if (!order) throw new InvalidInputError({ salesOrderId: 'not_found' });
    if (order.status !== 'open') throw new ActionDeniedError('already_delivered');
    const production = (
      await ctx.scope.tx.execute<{ id: string; state: string; produced: number; scrap: number }>(
        sql`select id, state, produced, scrap from production_orders
            where tenant_id = ${tenantId} and sales_order_id = ${order.id}`,
      )
    ).rows[0];
    if (production && production.state !== 'done') throw new ActionDeniedError('not_ready');
    if ((await finishedQuantity(ctx.scope, order.product_kind)) < order.quantity) {
      throw new ActionDeniedError('not_ready');
    }
    const world = await worldOf(ctx.scope);
    const knobs = world?.knobs ?? {};
    const fulfilment = fulfilmentKnobsOf(knobs);
    const arrivalDay = input.day + Number(knobs.offerShippingDays ?? 0);
    const lateDays = Math.max(0, arrivalDay - order.delivery_day);
    const scrapPermille = production ? scrapPermilleOf(production.produced, production.scrap) : 0;
    const payDay = paymentDay({
      arrivalDay,
      termDays: fulfilment.paymentTermDays,
      delayed: input.paymentDelayed,
      delayDays: fulfilment.paymentDelayDays,
    });
    const reason = complaintReason({ lateDays, scrapPermille, knobs: fulfilment });
    const next = await ctx.scope.tx.execute<{ n: number }>(
      sql`select coalesce(max(number), 0)::int + 1 as n from deliveries where tenant_id = ${tenantId}`,
    );
    const number = next.rows[0]?.n ?? 1;
    const deliveryId = randomUUID();
    await ctx.record({
      name: 'delivery.shipped',
      subject: { type: 'sales_order', id: order.id },
      dataClass: 'internal',
      payload: {
        deliveryId,
        salesOrderId: order.id,
        number,
        quantity: order.quantity,
        fromStock: !production,
        shippedDay: input.day,
        arrivalDay,
        lateDays,
        payDay,
      },
    });
    const invoice = await recordInvoice(ctx, {
      side: 'receivable',
      counterparty: order.customer_name,
      reference: `RE-${order.number}`,
      amountMinor: Number(order.total_minor),
    });
    await ctx.scope.tx.execute(sql`
      insert into deliveries (id, tenant_id, number, sales_order_id, quantity, from_stock,
        shipped_day, arrival_day, late_days, scrap_permille, open_item_id, pay_day,
        payment_delayed, complaint, shipped_at)
      values (${deliveryId}, ${tenantId}, ${number}, ${order.id}, ${order.quantity},
        ${!production}, ${input.day}, ${arrivalDay}, ${lateDays}, ${scrapPermille},
        ${invoice.openItemId}, ${payDay}, ${input.paymentDelayed}, ${reason},
        ${ctx.clock.now()})`);
    await moveFinished(ctx, {
      productKind: order.product_kind,
      kind: 'delivered',
      quantity: -order.quantity,
      key: `delivery:${deliveryId}`,
      deliveryId,
    });
    await ctx.scope.tx.execute(
      sql`update sales_orders set status = 'delivered'
          where tenant_id = ${tenantId} and id = ${order.id}`,
    );
    let complaint: ComplaintDraft | null = null;
    if (reason) {
      const address = input.salesLocalPart
        ? await ctx.scope.tx.execute<{ email: string }>(
            sql`select email from mail_groups where tenant_id = ${tenantId}
                and split_part(email, '@', 1) = ${input.salesLocalPart} limit 1`,
          )
        : null;
      complaint = {
        reason,
        salesOrderId: order.id,
        orderNumber: order.number,
        customerKey: order.customer_key,
        customerEmail: order.customer_email,
        productKind: order.product_kind,
        quantity: order.quantity,
        priceMinor: Number(order.price_minor),
        currency: order.currency,
        lateDays,
        scrapPermille,
        salesAddress: address?.rows[0]?.email ?? null,
      };
    }
    return { deliveryId, openItemId: invoice.openItemId, payDay, complaint };
  },
});

export interface DuePayment {
  salesOrderId: string;
  openItemId: string;
  amountMinor: number;
}

export const duePaymentsAction = defineAction({
  name: 'sales.payments_due',
  description:
    'Lists the receivables of delivered orders whose customer pays on or before the day and ' +
    'has not paid yet. System only.',
  input: s.object({ day: s.integer({ min: 0, max: 1_000_000 }) }),
  permission: SYSTEM,
  events: ['sales.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx, input): Promise<{ payments: DuePayment[] }> {
    const tenantId = ctx.scope.tenantId;
    const rows = await ctx.scope.tx.execute<{
      sales_order_id: string;
      open_item_id: string;
      remainder: string;
    }>(sql`
      select d.sales_order_id, d.open_item_id,
             (select sum(l.debit_minor - l.credit_minor) from journal_lines l
              where l.tenant_id = d.tenant_id and l.open_item_id = d.open_item_id) as remainder
      from deliveries d
      where d.tenant_id = ${tenantId} and d.pay_day <= ${input.day}
        and not exists (select 1 from journal_entries e where e.tenant_id = d.tenant_id
                        and e.idempotency_key = 'receipt:sales_order:' || d.sales_order_id::text)
      order by d.number`);
    return {
      payments: rows.rows
        .filter((row) => Number(row.remainder) > 0)
        .map((row) => ({
          salesOrderId: row.sales_order_id,
          openItemId: row.open_item_id,
          amountMinor: Number(row.remainder),
        })),
    };
  },
});

export const viewSalesOrderAction = defineAction({
  name: 'sales_order.view',
  description:
    'Shows an order of a customer with its chain: request, offer, production order, delivery, ' +
    'invoice, payments, a complaint and the suppliers of the material.',
  input: s.object({ salesOrderId: s.uuid({ description: 'The order.' }) }),
  permission: 'offer.read',
  async locate(scope, _input, actor) {
    return [await actorLocation(scope, actor.kind === 'system' ? undefined : actor.id)];
  },
  events: ['sales_order.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const view = await salesOrderChain(ctx.scope, input.salesOrderId);
    if (!view) throw new InvalidInputError({ salesOrderId: 'not_found' });
    return view;
  },
});

export const FULFILMENT_ACTIONS: readonly ActionDefinition[] = [
  viewSalesOrderAction,
  fulfilAction,
  readyAction,
  deliverAction,
  duePaymentsAction,
] as ActionDefinition[];
