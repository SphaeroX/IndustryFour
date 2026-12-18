import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import {
  MAX_AMOUNT_MINOR,
  checkOfferLetter,
  deliveryPlan,
  localHourOf,
  materialLeadDays,
  offerFactsBlock,
  offerTotalMinor,
  s,
  simulationDay,
  stockDelivery,
  withAiNotice,
  type MessagingConnector,
  type OfferTerms,
  type Scope,
  type ShiftPlan,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
  type ActionDefinition,
} from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';
import { approvals, offers, outboundMessages, salesOrders } from '../../db/schema.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import { companyNow } from '../../simulation/company-time.ts';
import { taskOffer } from '../sales-repository.ts';

/**
 * Offers to customers (Task_25; concept 5.4, 5.5, 7.6). The system takes price,
 * quantity and delivery date from its data (offer price of the product kind,
 * the request, stock, material and machines); the drafting actor only writes
 * the letter, and a check holds a letter that claims other numbers. Sending is
 * an external message: an agent needs an approval or a standing approval for
 * offers, a price below the offer price is a decision of a human of its own,
 * and the AI notice is set by the system. The customer decides by the rule set
 * of the market (`offer.decide`, system); an acceptance makes exactly one order.
 */

const SYSTEM = 'market.post' as const;

async function atActorPlace<Input>(
  scope: TenantScope,
  _input: Input,
  actor: ActionContext['actor'],
): Promise<Scope[]> {
  return [await actorLocation(scope, actor.kind === 'system' ? undefined : actor.id)];
}

type RequestOfTask = {
  request_id: string;
  request_number: number;
  request_type: string;
  request_status: string;
  request_day: number;
  quantity: number;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  product_kind: string;
  kind_name: string;
  unit: string;
  price_per: number;
};

/** The customer request behind a task (its mail), with customer and product kind. */
async function requestOfTask(scope: TenantScope, taskId: string): Promise<RequestOfTask | null> {
  const rows = await scope.tx.execute<RequestOfTask>(sql`
    select r.id as request_id, r.number as request_number, r.request_type,
           r.status as request_status, r.day as request_day, r.quantity,
           c.id as customer_id, c.name as customer_name, c.email as customer_email,
           r.product_kind, k.name as kind_name, k.unit, k.price_per
    from messages m
    join customer_requests r on r.tenant_id = m.tenant_id and r.message_id = m.id
    join customers c on c.tenant_id = r.tenant_id and c.id = r.customer_id
    join market_product_kinds k on k.tenant_id = r.tenant_id and k.key = r.product_kind
    where m.tenant_id = ${scope.tenantId} and m.task_id = ${taskId}
    order by r.number limit 1`);
  return rows.rows[0] ?? null;
}

type OfferRow = typeof offers.$inferSelect;

async function offerOfTask(scope: TenantScope, taskId: string, lock = false) {
  const request = await requestOfTask(scope, taskId);
  if (!request) return { request: null, offer: null };
  const query = scope.tx
    .select()
    .from(offers)
    .where(and(eq(offers.tenantId, scope.tenantId), eq(offers.requestId, request.request_id)));
  const [offer] = lock ? await query.for('update') : await query;
  return { request, offer: (offer as OfferRow | undefined) ?? null };
}

export type World = {
  start_at: string;
  time_zone: string;
  knobs: Record<string, number> | null;
  shifts: ShiftPlan | null;
};

export async function worldOf(scope: TenantScope): Promise<World | null> {
  const rows = await scope.tx.execute<World>(
    sql`select model->>'startAt' as start_at, model->>'timeZone' as time_zone,
               model->'knobs' as knobs, model->'shifts' as shifts
        from market_worlds where tenant_id = ${scope.tenantId}`,
  );
  return rows.rows[0] ?? null;
}

/** Day and local hour of the company now, on its simulation clock. */
async function companyDay(scope: TenantScope, ctx: ActionContext, world: World) {
  const now = await companyNow(scope, ctx.clock);
  const start = new Date(world.start_at);
  return {
    now,
    day: Math.max(0, simulationDay(start, now, world.time_zone)),
    hour: localHourOf(now, world.time_zone),
    start,
  };
}

/** The calendar date (YYYY-MM-DD) of a company day. */
function dateOfDay(start: Date, timeZone: string, day: number): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(start);
  const value = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  const date = new Date(Date.UTC(value('year'), value('month') - 1, value('day') + day));
  return date.toISOString().slice(0, 10);
}

/**
 * The delivery date the company can promise for a quantity now (decided on
 * 18.12.2026, see `deliveryPlan`): open production orders per machine,
 * accepted orders without production order, missing material and its lead
 * time, shift hours, shipping days.
 */
async function promisedDelivery(
  scope: TenantScope,
  ctx: ActionContext,
  productKind: string,
  quantity: number,
): Promise<{ deliveryDay: number; deliveryDate: string }> {
  const world = await worldOf(scope);
  if (!world) throw new ActionDeniedError('no_market');
  const { day, hour, start } = await companyDay(scope, ctx, world);
  const tenantId = scope.tenantId;
  const machines = await scope.tx.execute<{
    key: string;
    capacity_per_hour: number;
    speed_loss_permille: number;
    scrap_rate_permille: number;
    backlog: string;
  }>(sql`
    select m.key, m.capacity_per_hour, m.speed_loss_permille, m.scrap_rate_permille,
           coalesce((select sum(greatest(p.quantity - p.good, 0)) from production_orders p
                     where p.tenant_id = m.tenant_id and p.machine_id = m.id
                       and p.state = 'open'), 0) as backlog
    from machines m where m.tenant_id = ${tenantId} order by m.position, m.key`);
  // Task_26: an order with a production order is in the backlog of its machine already.
  const queue = await scope.tx.execute<{ quantity: number; product_kind: string }>(
    sql`select o.quantity, o.product_kind from sales_orders o
        where o.tenant_id = ${tenantId} and o.status = 'open'
          and not exists (select 1 from production_orders p
                          where p.tenant_id = o.tenant_id and p.sales_order_id = o.id)
        order by o.number`,
  );
  // Task_26: finished goods not promised to an open order yet go first.
  const finished = await scope.tx.execute<{ quantity: number }>(
    sql`select quantity from finished_goods
        where tenant_id = ${tenantId} and product_kind = ${productKind}`,
  );
  const promised = queue.rows
    .filter((row) => row.product_kind === productKind)
    .reduce((sum, row) => sum + row.quantity, 0);
  const fromStock = stockDelivery({
    day,
    finishedStock: (finished.rows[0]?.quantity ?? 0) - promised,
    quantity,
    shippingDays: Number(world.knobs?.offerShippingDays ?? 0),
  });
  if (fromStock) {
    return {
      deliveryDay: fromStock.deliveryDay,
      deliveryDate: dateOfDay(start, world.time_zone, fromStock.deliveryDay),
    };
  }
  const materials = await scope.tx.execute<{ item_key: string; quantity: number; per: number }>(
    sql`select item_key, quantity, per from bill_of_materials
        where tenant_id = ${tenantId} and product_kind = ${productKind}`,
  );
  const stock = await scope.tx.execute<{ key: string; quantity: number; lead: number | null }>(sql`
    select i.key, i.quantity,
           (select min(s.lead_time_days) from supplier_prices p
            join suppliers s on s.tenant_id = p.tenant_id and s.id = p.supplier_id
            where p.tenant_id = i.tenant_id and p.item_id = i.id and s.status = 'active') as lead
    from stock_items i where i.tenant_id = ${tenantId}`);
  const backlog = machines.rows.reduce((sum, row) => sum + Number(row.backlog), 0);
  const queued = queue.rows.reduce((sum, row) => sum + row.quantity, 0);
  const lead = materialLeadDays({
    pieces: backlog + queued + quantity,
    materials: materials.rows.map((row) => ({
      item: row.item_key,
      quantity: row.quantity,
      per: row.per,
    })),
    stock: Object.fromEntries(stock.rows.map((row) => [row.key, row.quantity])),
    leadDays: Object.fromEntries(
      stock.rows.filter((row) => row.lead !== null).map((row) => [row.key, Number(row.lead)]),
    ),
  });
  if (lead === null) throw new ActionDeniedError('no_material_supplier');
  const plan = deliveryPlan({
    day,
    hour,
    machines: machines.rows.map((row) => ({
      key: row.key,
      capacityPerHour: row.capacity_per_hour,
      speedLossPermille: row.speed_loss_permille,
      scrapRatePermille: row.scrap_rate_permille,
      backlog: Number(row.backlog),
    })),
    queue: queue.rows.map((row) => row.quantity),
    quantity,
    shifts: world.shifts ?? {},
    materialLeadDays: lead,
    shippingDays: Number(world.knobs?.offerShippingDays ?? 0),
  });
  if (!plan) throw new ActionDeniedError('no_delivery_date');
  return {
    deliveryDay: plan.deliveryDay,
    deliveryDate: dateOfDay(start, world.time_zone, plan.deliveryDay),
  };
}

async function listPriceOf(scope: TenantScope, productKind: string) {
  const rows = await scope.tx.execute<{ price_minor: string; currency: string }>(
    sql`select price_minor, currency from market_offers
        where tenant_id = ${scope.tenantId} and product_kind = ${productKind}`,
  );
  const row = rows.rows[0];
  if (!row) throw new ActionDeniedError('not_priced');
  return { listPriceMinor: Number(row.price_minor), currency: row.currency };
}

async function unitCostOf(scope: TenantScope, productKind: string): Promise<number | null> {
  const rows = await scope.tx.execute<{ unit_cost_minor: string }>(
    sql`select unit_cost_minor from products where tenant_id = ${scope.tenantId}
        and product_kind = ${productKind} and status = 'launched' limit 1`,
  );
  return rows.rows[0] ? Number(rows.rows[0].unit_cost_minor) : null;
}

function termsOf(offer: OfferRow, request: RequestOfTask, letterPrice?: number): OfferTerms {
  const priceMinor = letterPrice ?? offer.priceMinor;
  return {
    number: offer.number,
    requestNumber: request.request_number,
    productName: request.kind_name,
    unit: request.unit,
    quantity: offer.quantity,
    priceMinor,
    pricePer: offer.pricePer,
    totalMinor: offerTotalMinor(offer.quantity, priceMinor, offer.pricePer),
    currency: offer.currency,
    deliveryDate: offer.deliveryDate,
  };
}

/** What a tool call of an agent sees of an offer. */
function offerResult(offer: OfferRow) {
  return {
    offerId: offer.id,
    number: offer.number,
    revision: offer.revision,
    status: offer.status,
    quantity: offer.quantity,
    priceMinor: offer.priceMinor,
    listPriceMinor: offer.listPriceMinor,
    pricePer: offer.pricePer,
    totalMinor: offer.totalMinor,
    currency: offer.currency,
    deliveryDate: offer.deliveryDate,
  };
}

function humansOrAgents(ctx: ActionContext) {
  const actor = ctx.actor;
  if (actor.kind === 'system') throw new ActionDeniedError('humans_or_agents_only');
  return actor;
}

const taskRef = s.uuid({ description: 'The task of the customer request ("Kundenanfrage").' });

export const draftOfferAction = defineAction({
  name: 'offer.draft',
  description:
    'Drafts or revises the offer for the customer request of a task. The system sets ' +
    'quantity, price (offer price of the product kind) and delivery date; you write only the ' +
    'cover letter. A letter that names other numbers, dates or a discount is refused. ' +
    'Returns the terms of the offer.',
  input: s.object({
    taskId: taskRef,
    letter: s.optional(
      s.string({
        maxLength: 4000,
        description: 'Cover letter to the customer; the facts follow below it automatically.',
      }),
    ),
  }),
  permission: 'offer.write',
  locate: atActorPlace,
  events: ['offer.drafted', 'offer.revised'],
  effect: 'write',
  // The letter leaves the company: a run that read the customer mail may not write it.
  external: true,
  approval: 'none',
  async handler(ctx, input) {
    const actor = humansOrAgents(ctx);
    const kind = actor.kind;
    const { request, offer } = await offerOfTask(ctx.scope, input.taskId, true);
    if (!request) throw new InvalidInputError({ taskId: 'not_found' });
    if (request.request_type === 'complaint')
      throw new InvalidInputError({ taskId: 'not_allowed' });
    if (offer && offer.status !== 'draft') throw new ActionDeniedError('already_sent');
    const letter = input.letter ?? offer?.letter ?? '';
    const { listPriceMinor, currency } = await listPriceOf(ctx.scope, request.product_kind);
    const { deliveryDay, deliveryDate } = await promisedDelivery(
      ctx.scope,
      ctx,
      request.product_kind,
      request.quantity,
    );
    // A price approved below the offer price stays with the draft; otherwise the offer price.
    const priceMinor = offer?.discountApprovedBy ? offer.priceMinor : listPriceMinor;
    const now = ctx.clock.now();
    const values = {
      quantity: request.quantity,
      priceMinor,
      listPriceMinor,
      unitCostMinor: await unitCostOf(ctx.scope, request.product_kind),
      pricePer: request.price_per,
      totalMinor: offerTotalMinor(request.quantity, priceMinor, request.price_per),
      currency,
      deliveryDay,
      deliveryDate,
      letter,
      updatedAt: now,
    };
    let row: OfferRow;
    if (offer) {
      [row] = (await ctx.scope.tx
        .update(offers)
        .set({ ...values, revision: offer.revision + 1 })
        .where(and(eq(offers.tenantId, ctx.scope.tenantId), eq(offers.id, offer.id)))
        .returning()) as [OfferRow];
    } else {
      const next = await ctx.scope.tx.execute<{ number: number }>(
        sql`select coalesce(max(number), 0) + 1 as number from offers
            where tenant_id = ${ctx.scope.tenantId}`,
      );
      [row] = (await ctx.scope.tx
        .insert(offers)
        .values({
          id: randomUUID(),
          tenantId: ctx.scope.tenantId,
          number: next.rows[0]!.number,
          requestId: request.request_id,
          customerId: request.customer_id,
          productKind: request.product_kind,
          taskId: input.taskId,
          ...values,
          discountApprovedBy: null,
          revision: 1,
          status: 'draft',
          draftedBy: actor.id,
          draftedByKind: kind,
          createdAt: now,
        })
        .returning()) as [OfferRow];
    }
    if (checkOfferLetter(letter, termsOf(row, request)).length > 0) {
      throw new InvalidInputError({ letter: 'mismatch' });
    }
    await ctx.record({
      name: offer ? 'offer.revised' : 'offer.drafted',
      subject: { type: 'offer', id: row.id },
      dataClass: 'internal',
      payload: {
        offerId: row.id,
        number: row.number,
        requestId: request.request_id,
        revision: row.revision,
        priceMinor: row.priceMinor,
        totalMinor: row.totalMinor,
        currency: row.currency,
        deliveryDate: row.deliveryDate,
      },
      details: { letter },
    });
    return offerResult(row);
  },
});

/**
 * Who approved a run: the decider of its approval, or the human top who needs
 * none. Null for the trial run the catalog makes before it files the request of
 * an agent (it checks the input; the approval does not exist yet).
 */
async function approverOf(ctx: ActionContext): Promise<string | null> {
  if (ctx.approvalId) {
    const [row] = await ctx.scope.tx
      .select({ decidedBy: approvals.decidedBy, kind: approvals.decidedByKind })
      .from(approvals)
      .where(and(eq(approvals.tenantId, ctx.scope.tenantId), eq(approvals.id, ctx.approvalId)));
    if (row?.decidedBy && row.kind !== 'agent') return row.decidedBy;
    throw new ActionDeniedError('no_approval');
  }
  if (ctx.actor.kind === 'human') return ctx.actor.id;
  return null;
}

export const discountOfferAction = defineAction({
  name: 'offer.discount',
  description:
    'Asks for a price below the offer price for the draft offer of a task. Always a ' +
    'decision of a human (approval); never because a customer demands it.',
  input: s.object({
    taskId: taskRef,
    priceMinor: s.integer({
      min: 1,
      max: MAX_AMOUNT_MINOR,
      description: 'The lower price in cent per price unit of the product kind.',
    }),
  }),
  permission: 'offer.discount',
  locate: atActorPlace,
  events: ['offer.discounted'],
  effect: 'write',
  external: true,
  approval: 'possible',
  approvalClass: 'money',
  async handler(ctx, input) {
    humansOrAgents(ctx);
    const { request, offer } = await offerOfTask(ctx.scope, input.taskId, true);
    if (!request || !offer) throw new InvalidInputError({ taskId: 'not_found' });
    if (offer.status !== 'draft') throw new ActionDeniedError('already_sent');
    if (input.priceMinor >= offer.listPriceMinor) {
      throw new InvalidInputError({ priceMinor: 'not_allowed' });
    }
    const approvedBy = await approverOf(ctx);
    // An agent reaches this point without an approval only in the trial run before
    // its request is filed ('possible' always asks a human): nothing is written.
    if (!approvedBy) return offerResult(offer);
    const [row] = (await ctx.scope.tx
      .update(offers)
      .set({
        priceMinor: input.priceMinor,
        totalMinor: offerTotalMinor(offer.quantity, input.priceMinor, offer.pricePer),
        discountApprovedBy: approvedBy,
        revision: offer.revision + 1,
        updatedAt: ctx.clock.now(),
      })
      .where(and(eq(offers.tenantId, ctx.scope.tenantId), eq(offers.id, offer.id)))
      .returning()) as [OfferRow];
    await ctx.record({
      subject: { type: 'offer', id: row.id },
      dataClass: 'internal',
      payload: {
        offerId: row.id,
        number: row.number,
        revision: row.revision,
        priceMinor: row.priceMinor,
        listPriceMinor: row.listPriceMinor,
        unitCostMinor: row.unitCostMinor,
        belowCost: row.unitCostMinor !== null && row.priceMinor < row.unitCostMinor,
        approvedBy,
      },
    });
    return offerResult(row);
  },
});

export const sendOfferAction = defineAction({
  name: 'offer.send',
  description:
    'Sends the draft offer of a task to the customer (external message). Name the revision ' +
    'you saw; an agent needs an approval or a standing approval for offers. The system adds ' +
    'the facts and, for an agent, the notice that an AI wrote it.',
  input: s.object({
    taskId: taskRef,
    revision: s.integer({ min: 1, max: 1_000_000, description: 'Revision of the draft.' }),
  }),
  permission: 'offer.send',
  locate: atActorPlace,
  events: ['offer.sent'],
  effect: 'irreversible',
  external: true,
  approval: 'for_agents',
  approvalClass: 'external_message',
  async spending(input, scope) {
    const { request, offer } = await offerOfTask(scope, input.taskId);
    if (!request || !offer) {
      return { amountMinor: 0, currency: 'EUR', counterparty: '', purpose: '', coverable: false };
    }
    return {
      amountMinor: offer.totalMinor,
      currency: offer.currency,
      counterparty: request.customer_name,
      purpose: request.kind_name,
      // A frame covers offers at the offer price only (decided on 18.12.2026).
      coverable: offer.priceMinor >= offer.listPriceMinor,
    };
  },
  async handler(ctx, input) {
    const actor = humansOrAgents(ctx);
    const kind = actor.kind;
    const { request, offer } = await offerOfTask(ctx.scope, input.taskId, true);
    if (!request || !offer) throw new InvalidInputError({ taskId: 'not_found' });
    if (offer.status !== 'draft') throw new ActionDeniedError('already_sent');
    if (offer.revision !== input.revision) throw new InvalidInputError({ revision: 'stale' });
    if (offer.priceMinor < offer.listPriceMinor && !offer.discountApprovedBy) {
      throw new ActionDeniedError('discount_not_approved');
    }
    const terms = termsOf(offer, request);
    if (checkOfferLetter(offer.letter, terms).length > 0) {
      throw new InvalidInputError({ letter: 'mismatch' });
    }
    const facts = offerFactsBlock(terms);
    const body = withAiNotice(
      offer.letter.trim() ? `${offer.letter.trim()}\n\n${facts}` : facts,
      kind,
    );
    const messaging = (await ctx.connector('messaging')) as MessagingConnector<TenantScope> | null;
    if (!messaging) throw new ActionDeniedError('no_messaging_connector');
    const now = ctx.clock.now();
    await messaging.send(ctx.scope, { to: request.customer_email, body }, now);
    const messageId = randomUUID();
    await ctx.scope.tx.insert(outboundMessages).values({
      id: messageId,
      tenantId: ctx.scope.tenantId,
      supplierId: null,
      customerId: request.customer_id,
      address: request.customer_email,
      body,
      sentByKind: kind,
      sentBy: actor.id,
      aiNotice: kind === 'agent',
      sentAt: now,
      answered: false,
    });
    const world = await worldOf(ctx.scope);
    const day = world ? (await companyDay(ctx.scope, ctx, world)).day : 0;
    await ctx.scope.tx
      .update(offers)
      .set({
        status: 'sent',
        outboundMessageId: messageId,
        sentAt: now,
        sentDay: day,
        updatedAt: now,
      })
      .where(and(eq(offers.tenantId, ctx.scope.tenantId), eq(offers.id, offer.id)));
    await ctx.record({
      subject: { type: 'offer', id: offer.id },
      dataClass: 'internal',
      payload: {
        offerId: offer.id,
        number: offer.number,
        requestId: request.request_id,
        outboundMessageId: messageId,
        totalMinor: offer.totalMinor,
        currency: offer.currency,
        aiNotice: kind === 'agent',
      },
      details: { to: request.customer_email, body },
    });
    return { ...offerResult({ ...offer, status: 'sent' }), outboundMessageId: messageId };
  },
});

export const viewOfferAction = defineAction({
  name: 'offer.view',
  description:
    'Shows the customer request of a task (customer, product, quantity) and its offer ' +
    '(terms, status, revision), without the text of the customer mail.',
  input: s.object({ taskId: taskRef }),
  permission: 'offer.read',
  locate: atActorPlace,
  events: ['offer.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const view = await taskOffer(ctx.scope, input.taskId);
    if (!view) throw new InvalidInputError({ taskId: 'not_found' });
    return view;
  },
});

/** A sent offer the customer decides on today (for the market module). */
export interface DueOffer {
  offerId: string;
  customerKey: string;
  priceMinor: number;
  expectedPriceMinor: number;
  requestDay: number;
  requestStatus: string;
  deliveryDay: number;
}

export const dueOffersAction = defineAction({
  name: 'offer.due',
  description: 'Lists the sent offers the customers decide on today. System only.',
  input: s.object({ day: s.integer({ min: 0, max: 1_000_000 }) }),
  permission: SYSTEM,
  events: ['offer.listed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx, input): Promise<{ offers: DueOffer[] }> {
    const rows = await ctx.scope.tx.execute<{
      id: string;
      customer_key: string;
      price_minor: string;
      expected_minor: string;
      request_day: number;
      request_status: string;
      delivery_day: number;
    }>(sql`
      select o.id, c.key as customer_key, o.price_minor, r.price_minor as expected_minor,
             r.day as request_day, r.status as request_status, o.delivery_day
      from offers o
      join customer_requests r on r.tenant_id = o.tenant_id and r.id = o.request_id
      join customers c on c.tenant_id = o.tenant_id and c.id = o.customer_id
      where o.tenant_id = ${ctx.scope.tenantId} and o.status = 'sent' and o.sent_day < ${input.day}
      order by o.number`);
    return {
      offers: rows.rows.map((row) => ({
        offerId: row.id,
        customerKey: row.customer_key,
        priceMinor: Number(row.price_minor),
        expectedPriceMinor: Number(row.expected_minor),
        requestDay: row.request_day,
        requestStatus: row.request_status,
        deliveryDay: row.delivery_day,
      })),
    };
  },
});

export const decideOfferAction = defineAction({
  name: 'offer.decide',
  description:
    'The customer accepts or declines a sent offer by the rule set of the market; an ' +
    'acceptance makes exactly one order. System only.',
  input: s.object({
    offerId: s.uuid(),
    accepted: s.boolean(),
    chancePermille: s.integer({ min: 0, max: 1000 }),
  }),
  permission: SYSTEM,
  events: ['offer.accepted', 'offer.declined', 'sales_order.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const tenantId = ctx.scope.tenantId;
    const [offer] = (await ctx.scope.tx
      .select()
      .from(offers)
      .where(and(eq(offers.tenantId, tenantId), eq(offers.id, input.offerId)))
      .for('update')) as OfferRow[];
    if (!offer) throw new InvalidInputError({ offerId: 'not_found' });
    if (offer.status !== 'sent') throw new ActionDeniedError('already_decided');
    const world = await worldOf(ctx.scope);
    const day = world ? (await companyDay(ctx.scope, ctx, world)).day : 0;
    const now = ctx.clock.now();
    const status = input.accepted ? 'accepted' : 'declined';
    await ctx.scope.tx
      .update(offers)
      .set({ status, decidedDay: day, chancePermille: input.chancePermille, updatedAt: now })
      .where(and(eq(offers.tenantId, tenantId), eq(offers.id, offer.id)));
    await ctx.record({
      name: input.accepted ? 'offer.accepted' : 'offer.declined',
      subject: { type: 'offer', id: offer.id },
      dataClass: 'internal',
      payload: {
        offerId: offer.id,
        number: offer.number,
        requestId: offer.requestId,
        chancePermille: input.chancePermille,
        day,
      },
    });
    if (!input.accepted) return { status, orderId: null };
    const next = await ctx.scope.tx.execute<{ number: number }>(
      sql`select coalesce(max(number), 0) + 1 as number from sales_orders where tenant_id = ${tenantId}`,
    );
    const orderId = randomUUID();
    const number = next.rows[0]!.number;
    await ctx.scope.tx.insert(salesOrders).values({
      id: orderId,
      tenantId,
      number,
      offerId: offer.id,
      requestId: offer.requestId,
      customerId: offer.customerId,
      productKind: offer.productKind,
      quantity: offer.quantity,
      priceMinor: offer.priceMinor,
      pricePer: offer.pricePer,
      totalMinor: offer.totalMinor,
      currency: offer.currency,
      deliveryDay: offer.deliveryDay,
      deliveryDate: offer.deliveryDate,
      status: 'open',
      createdAt: now,
    });
    await ctx.record({
      name: 'sales_order.created',
      subject: { type: 'sales_order', id: orderId },
      dataClass: 'internal',
      payload: {
        orderId,
        number,
        offerId: offer.id,
        requestId: offer.requestId,
        quantity: offer.quantity,
        totalMinor: offer.totalMinor,
        currency: offer.currency,
        deliveryDate: offer.deliveryDate,
      },
    });
    return { status, orderId };
  },
});

/** Registered by the catalog (apps/server/src/actions/registry.ts). */
export const OFFER_ACTIONS: readonly ActionDefinition[] = [
  draftOfferAction,
  discountOfferAction,
  sendOfferAction,
  viewOfferAction,
  dueOffersAction,
  decideOfferAction,
] as ActionDefinition[];
