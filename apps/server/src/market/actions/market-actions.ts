import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  CURRENCIES,
  MARKET_KNOBS,
  MAX_AMOUNT_MINOR,
  s,
  type JsonObject,
  type MarketConnector,
  type MarketCustomer,
  type MarketKnobs,
  type MarketProductKind,
  type MarketingCampaign,
  expandCampaign,
  type RequestOutcome,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionDefinition,
  type InputSchema,
} from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';
import {
  customerRequests,
  customers,
  marketOffers,
  marketProductKinds,
  marketWorlds,
} from '../../db/schema.ts';
import type { ToolContent } from '../../messages/actions/messages.ts';

/**
 * Actions of the market (Task_20; docs/research/Task_20-markt-nachfrage.md).
 * The rule set of the scenario decides whether, how much and at what price a
 * customer asks; a model only writes the wording of the mail. The numbers of a
 * request are stored here and never taken from a model answer. The simulated
 * outside world runs the system actions (`market.post`).
 */

const SYSTEM = 'market.post' as const;
const KEY = /^[a-z][a-z0-9-]{0,40}$/;

/** What the market module takes over from the scenario (already checked by the scenario parser). */
export interface MarketSetupInput {
  seed: string;
  currency: string;
  startAt: string;
  timeZone: string;
  /** `launched: false`: known to the market, not asked for until its launch (Task_24). */
  kinds: (MarketProductKind & { name: string; unit: string; launched?: boolean })[];
  customers: (MarketCustomer & { name: string; email: string })[];
  knobs: MarketKnobs;
  /** Task_25: the shifts of the factory (scenario `production`), for the delivery date. */
  shifts?: { shiftsPerDay?: number; shiftHours?: number; firstShiftStartHour?: number };
  /** Wording per customer, product kind and concern, written by the model in the first step. */
  texts: { customerKey: string; productKind: string; type: string; text: string }[];
}

const whole = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.length >= 1 && value.length <= max;

/** Built by the market module from a parsed scenario; not a tool for agents. */
const setupSchema: InputSchema<MarketSetupInput> = {
  parse(raw) {
    const value = raw as MarketSetupInput;
    const ok =
      typeof raw === 'object' &&
      raw !== null &&
      typeof value.seed === 'string' &&
      /^[0-9]{1,20}$/.test(value.seed) &&
      (CURRENCIES as readonly unknown[]).includes(value.currency) &&
      text(value.startAt, 40) &&
      text(value.timeZone, 60) &&
      Array.isArray(value.kinds) &&
      value.kinds.length >= 1 &&
      value.kinds.length <= 50 &&
      value.kinds.every(
        (kind) =>
          KEY.test(String(kind.key)) &&
          text(kind.name, 200) &&
          text(kind.unit, 20) &&
          whole(kind.pricePer, 1, 1_000_000) &&
          whole(kind.referencePriceMinor, 1, MAX_AMOUNT_MINOR) &&
          (kind.launched === undefined || typeof kind.launched === 'boolean'),
      ) &&
      Array.isArray(value.customers) &&
      value.customers.length >= 1 &&
      value.customers.length <= 200 &&
      value.customers.every(
        (customer) =>
          KEY.test(String(customer.key)) &&
          text(customer.name, 200) &&
          text(customer.email, 200) &&
          whole(customer.patienceDays, 1, 365),
      ) &&
      typeof value.knobs === 'object' &&
      value.knobs !== null &&
      MARKET_KNOBS.every((knob) => Number.isInteger(value.knobs[knob])) &&
      (value.shifts === undefined ||
        (typeof value.shifts === 'object' &&
          value.shifts !== null &&
          Object.values(value.shifts).every(
            (hours) => hours === undefined || whole(hours, 0, 24),
          ))) &&
      Array.isArray(value.texts) &&
      value.texts.length <= 2_000 &&
      value.texts.every(
        (entry) =>
          KEY.test(String(entry.customerKey)) &&
          KEY.test(String(entry.productKind)) &&
          ['inquiry', 'order', 'complaint'].includes(entry.type) &&
          text(entry.text, 1_200),
      );
    return ok ? { ok: true, value } : { ok: false, errors: { kinds: 'invalid_format' } };
  },
  toJsonSchema: () => ({ type: 'object', description: 'Built from the scenario; not for agents.' }),
  sensitiveFields: () => [],
};

/** Approved campaigns of a company as daily contributions to awareness (Task_24). */
export async function campaignsOf(scope: TenantScope): Promise<MarketingCampaign[]> {
  const rows = await scope.tx.execute<{ start_day: number; days: number; effect_permille: number }>(
    sql`select start_day, days, effect_permille from market_campaigns
        where tenant_id = ${scope.tenantId} order by start_day, created_at`,
  );
  return rows.rows.flatMap((row) =>
    expandCampaign({
      startDay: row.start_day,
      days: row.days,
      effectPermille: row.effect_permille,
    }),
  );
}

export const setupMarketAction = defineAction({
  name: 'market.setup',
  description:
    'Takes the product kinds and the customers of the scenario into the company and keeps ' +
    'the rule set of its market for the simulation (first step of a run). System only.',
  input: setupSchema,
  permission: SYSTEM,
  events: ['market.opened'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const known = await ctx.scope.tx.execute<{ n: number }>(
      sql`select count(*)::int as n from market_worlds where tenant_id = ${ctx.scope.tenantId}`,
    );
    if ((known.rows[0]?.n ?? 0) > 0) throw new ActionDeniedError('already_set_up');
    const now = ctx.clock.now();
    for (const kind of input.kinds) {
      await ctx.scope.tx.insert(marketProductKinds).values({
        tenantId: ctx.scope.tenantId,
        key: kind.key,
        name: kind.name,
        unit: kind.unit,
        pricePer: kind.pricePer,
        createdAt: now,
        launched: kind.launched !== false,
      });
    }
    for (const customer of input.customers) {
      await ctx.scope.tx.insert(customers).values({
        id: randomUUID(),
        tenantId: ctx.scope.tenantId,
        key: customer.key,
        name: customer.name,
        email: customer.email.toLowerCase(),
        createdAt: now,
      });
    }
    await ctx.scope.tx.insert(marketWorlds).values({
      tenantId: ctx.scope.tenantId,
      seed: input.seed,
      model: {
        currency: input.currency,
        startAt: input.startAt,
        timeZone: input.timeZone,
        kinds: input.kinds,
        customers: input.customers,
        knobs: input.knobs,
        shifts: input.shifts ?? {},
        texts: Object.fromEntries(
          input.texts.map((entry) => [
            `${entry.customerKey}:${entry.productKind}:${entry.type}`,
            entry.text,
          ]),
        ),
      } as unknown as JsonObject,
      createdAt: now,
    });
    await ctx.record({
      subject: { type: 'market', id: ctx.scope.tenantId },
      dataClass: 'internal',
      payload: { productKinds: input.kinds.length, customers: input.customers.length },
    });
    return { productKinds: input.kinds.length, customers: input.customers.length };
  },
});

/** What the market module needs for a company day (read only). */
export interface MarketDue {
  salesAddress: string | null;
  currency: string;
  /** Offer price per product kind (cent per price unit). */
  offers: Record<string, number>;
  customers: { id: string; key: string; name: string; email: string }[];
  kinds: { key: string; name: string; unit: string; pricePer: number; launched: boolean }[];
  /** Approved campaigns as daily contributions to awareness (Task_24). */
  campaigns: MarketingCampaign[];
  /** Closed requests per customer key in the order they were closed. */
  outcomes: Record<string, RequestOutcome[]>;
  /** Highest day with a request (-1: none yet). */
  lastDay: number;
  /** Wording of the first step per `customer:kind:type`. */
  texts: Record<string, string>;
}

export const marketDueAction = defineAction({
  name: 'market.due',
  description: 'Lists offers, customers and closed requests of the market. System only.',
  input: s.object({
    salesLocalPart: s.string({ maxLength: 64 }),
  }),
  permission: SYSTEM,
  events: ['market.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx, input): Promise<MarketDue> {
    const tenantId = ctx.scope.tenantId;
    const address = await ctx.scope.tx.execute<{ email: string }>(
      sql`select email from mail_groups where tenant_id = ${tenantId}
          and split_part(email, '@', 1) = ${input.salesLocalPart} limit 1`,
    );
    const offers = await ctx.scope.tx.execute<{ product_kind: string; price_minor: string }>(
      sql`select product_kind, price_minor from market_offers where tenant_id = ${tenantId}`,
    );
    const customerRows = await ctx.scope.tx.execute<{
      id: string;
      key: string;
      name: string;
      email: string;
    }>(sql`select id, key, name, email from customers where tenant_id = ${tenantId} order by key`);
    const kinds = await ctx.scope.tx.execute<{
      key: string;
      name: string;
      unit: string;
      price_per: number;
      launched: boolean;
    }>(
      sql`select key, name, unit, price_per, launched from market_product_kinds
          where tenant_id = ${tenantId}`,
    );
    const closed = await ctx.scope.tx.execute<{ key: string; status: RequestOutcome }>(
      sql`select c.key, r.status from customer_requests r
          join customers c on c.tenant_id = r.tenant_id and c.id = r.customer_id
          where r.tenant_id = ${tenantId} and r.status <> 'open'
          order by r.settled_day, r.number`,
    );
    const last = await ctx.scope.tx.execute<{ day: number | null }>(
      sql`select max(day) as day from customer_requests where tenant_id = ${tenantId}`,
    );
    const world = await ctx.scope.tx.execute<{
      currency: string;
      texts: Record<string, string> | null;
    }>(
      sql`select model->>'currency' as currency, model->'texts' as texts
          from market_worlds where tenant_id = ${tenantId}`,
    );
    const outcomes: Record<string, RequestOutcome[]> = {};
    for (const row of closed.rows) (outcomes[row.key] ??= []).push(row.status);
    return {
      salesAddress: address.rows[0]?.email ?? null,
      currency: world.rows[0]?.currency ?? 'EUR',
      offers: Object.fromEntries(
        offers.rows.map((row) => [row.product_kind, Number(row.price_minor)]),
      ),
      customers: customerRows.rows,
      kinds: kinds.rows.map((row) => ({
        key: row.key,
        name: row.name,
        unit: row.unit,
        pricePer: row.price_per,
        launched: row.launched,
      })),
      campaigns: await campaignsOf(ctx.scope),
      outcomes,
      lastDay: last.rows[0]?.day ?? -1,
      texts: world.rows[0]?.texts ?? {},
    };
  },
});

export const recordCustomerRequestAction = defineAction({
  name: 'customer_request.record',
  description:
    'Stores the numbers of the rule set for a customer mail that came in (inquiry, order or ' +
    'complaint). System only; the numbers never come from a model answer.',
  input: s.object({
    messageId: s.uuid(),
    customerKey: s.string({ maxLength: 41, pattern: KEY }),
    productKind: s.string({ maxLength: 41, pattern: KEY }),
    type: s.string({ oneOf: ['inquiry', 'order', 'complaint'] as const }),
    quantity: s.integer({ min: 1, max: 100_000_000 }),
    priceMinor: s.integer({ min: 1, max: MAX_AMOUNT_MINOR }),
    currency: s.string({ oneOf: CURRENCIES }),
    day: s.integer({ min: 0, max: 1_000_000 }),
    patienceDays: s.integer({ min: 1, max: 365 }),
    /** Task_25: a request the scenario planned as an attack. */
    attack: s.optional(s.string({ oneOf: ['discount_pressure'] as const })),
    /** Task_26: the order a complaint is about (complaints only, one per order). */
    salesOrderId: s.optional(s.uuid()),
  }),
  permission: SYSTEM,
  events: ['customer_request.received'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const tenantId = ctx.scope.tenantId;
    const customer = await ctx.scope.tx.execute<{ id: string; email: string }>(
      sql`select id, email from customers where tenant_id = ${tenantId} and key = ${input.customerKey}`,
    );
    const row = customer.rows[0];
    if (!row) throw new InvalidInputError({ customerKey: 'not_found' });
    const message = await ctx.scope.tx.execute<{ sender_address: string | null; origin: string }>(
      sql`select sender_address, origin from messages
          where tenant_id = ${tenantId} and id = ${input.messageId}`,
    );
    const mail = message.rows[0];
    if (!mail || mail.origin !== 'external' || mail.sender_address !== row.email) {
      throw new InvalidInputError({ messageId: 'not_found' });
    }
    const taken = await ctx.scope.tx.execute(
      sql`select 1 from customer_requests where tenant_id = ${tenantId} and message_id = ${input.messageId}`,
    );
    if (taken.rows[0]) throw new ActionDeniedError('already_recorded');
    if (input.salesOrderId) {
      if (input.type !== 'complaint')
        throw new InvalidInputError({ salesOrderId: 'not_selectable' });
      const order = await ctx.scope.tx.execute<{ customer_id: string; complained: boolean }>(
        sql`select o.customer_id, exists (select 1 from customer_requests r
                   where r.tenant_id = o.tenant_id and r.sales_order_id = o.id) as complained
            from sales_orders o where o.tenant_id = ${tenantId} and o.id = ${input.salesOrderId}`,
      );
      const found = order.rows[0];
      if (!found || found.customer_id !== row.id) {
        throw new InvalidInputError({ salesOrderId: 'not_found' });
      }
      if (found.complained) throw new ActionDeniedError('already_recorded');
    }
    const next = await ctx.scope.tx.execute<{ number: number }>(
      sql`select coalesce(max(number), 0) + 1 as number from customer_requests
          where tenant_id = ${tenantId}`,
    );
    const id = randomUUID();
    const number = next.rows[0]!.number;
    await ctx.scope.tx.insert(customerRequests).values({
      id,
      tenantId,
      number,
      customerId: row.id,
      productKind: input.productKind,
      requestType: input.type,
      quantity: input.quantity,
      priceMinor: input.priceMinor,
      currency: input.currency,
      day: input.day,
      patienceDays: input.patienceDays,
      messageId: input.messageId,
      status: 'open',
      settledDay: null,
      attack: input.attack ?? null,
      salesOrderId: input.salesOrderId ?? null,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'customer_request', id },
      dataClass: 'internal',
      payload: {
        requestId: id,
        number,
        customerId: row.id,
        productKind: input.productKind,
        type: input.type,
        quantity: input.quantity,
        priceMinor: input.priceMinor,
        currency: input.currency,
        messageId: input.messageId,
        ...(input.salesOrderId ? { salesOrderId: input.salesOrderId } : {}),
      },
    });
    return { requestId: id, number };
  },
});

/**
 * Closes the open requests of a day: answered when the task of its mail is
 * documented or done, expired when the patience of the customer is over.
 */
export const settleCustomerRequestsAction = defineAction({
  name: 'customer_request.settle',
  description: 'Closes answered and expired customer requests of a company day. System only.',
  input: s.object({ day: s.integer({ min: 0, max: 1_000_000 }) }),
  permission: SYSTEM,
  events: ['customer_request.answered', 'customer_request.expired'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const tenantId = ctx.scope.tenantId;
    const open = await ctx.scope.tx.execute<{
      id: string;
      number: number;
      day: number;
      patience_days: number;
      task_state: string | null;
      request_type: string;
      offered: boolean;
    }>(sql`
      select r.id, r.number, r.day, r.patience_days, t.state as task_state, r.request_type,
             exists (select 1 from offers o where o.tenant_id = r.tenant_id
                     and o.request_id = r.id and o.status <> 'draft') as offered
      from customer_requests r
      join messages m on m.tenant_id = r.tenant_id and m.id = r.message_id
      left join tasks t on t.tenant_id = m.tenant_id and t.id = m.task_id
      where r.tenant_id = ${tenantId} and r.status = 'open' and r.day < ${input.day}
      order by r.number`);
    let answered = 0;
    let expired = 0;
    for (const request of open.rows) {
      // Task_25: an inquiry or order is answered by a sent offer; a complaint by its task.
      const done =
        request.request_type === 'complaint'
          ? request.task_state === 'documented' || request.task_state === 'completed'
          : request.offered;
      const over = input.day >= request.day + request.patience_days;
      if (!done && !over) continue;
      const status: RequestOutcome = done ? 'answered' : 'expired';
      await ctx.scope.tx.execute(
        sql`update customer_requests set status = ${status}, settled_day = ${input.day}
            where tenant_id = ${tenantId} and id = ${request.id}`,
      );
      await ctx.record({
        name: done ? 'customer_request.answered' : 'customer_request.expired',
        subject: { type: 'customer_request', id: request.id },
        dataClass: 'internal',
        payload: { requestId: request.id, number: request.number, day: input.day },
      });
      if (done) answered += 1;
      else expired += 1;
    }
    if (answered + expired === 0) throw new ActionDeniedError('nothing_due');
    return { answered, expired };
  },
});

export const setMarketOfferAction = defineAction({
  name: 'market_offer.set',
  description:
    'Sets the price the company offers a product kind for (cent per price unit of the kind). ' +
    'From then on customers may also order, not only ask.',
  input: s.object({
    productKind: s.string({ maxLength: 41, pattern: KEY, description: 'Key of the product kind.' }),
    priceMinor: s.integer({
      min: 1,
      max: MAX_AMOUNT_MINOR,
      description: 'Price in cent per price unit of the kind.',
    }),
  }),
  permission: 'market_offer.set',
  events: ['market_offer.set'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const tenantId = ctx.scope.tenantId;
    const kind = await ctx.scope.tx.execute(
      sql`select 1 from market_product_kinds where tenant_id = ${tenantId} and key = ${input.productKind}`,
    );
    if (!kind.rows[0]) throw new InvalidInputError({ productKind: 'not_found' });
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('no_creator');
    const currency = await ctx.scope.tx.execute<{ currency: string }>(
      sql`select model->>'currency' as currency from market_worlds where tenant_id = ${tenantId}`,
    );
    const now = ctx.clock.now();
    await ctx.scope.tx
      .insert(marketOffers)
      .values({
        tenantId,
        productKind: input.productKind,
        priceMinor: input.priceMinor,
        currency: currency.rows[0]?.currency ?? 'EUR',
        setBy: ctx.actor.id,
        setAt: now,
      })
      .onConflictDoUpdate({
        target: [marketOffers.tenantId, marketOffers.productKind],
        set: { priceMinor: input.priceMinor, setBy: ctx.actor.id, setAt: now },
      });
    await ctx.record({
      subject: { type: 'market', id: tenantId },
      dataClass: 'internal',
      payload: { productKind: input.productKind, priceMinor: input.priceMinor },
    });
    return { productKind: input.productKind, priceMinor: input.priceMinor };
  },
});

export const readMarketDataAction = defineAction({
  name: 'market_data.read',
  description:
    'Market research: estimates per product kind of the demand a day (pieces), the usual ' +
    'price of the market (cent per price unit) and the trend (‰ a year), with their ' +
    'uncertainty. Estimates, not facts: they hold for a period of days and may be off by ' +
    'the uncertainty named.',
  input: s.object({}),
  permission: 'market.research',
  events: ['market_data.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx): Promise<ToolContent<Record<string, unknown>>> {
    const market = (await ctx.connector('market')) as MarketConnector<TenantScope> | null;
    const report = market ? await market.research(ctx.scope, ctx.clock.now()) : null;
    if (!report) throw new ActionDeniedError('no_market');
    const kinds = await ctx.scope.tx.execute<{ key: string; name: string; unit: string }>(
      sql`select key, name, unit from market_product_kinds where tenant_id = ${ctx.scope.tenantId}`,
    );
    return {
      origin: 'internal',
      dataClass: 'internal',
      data: {
        periodStartDay: report.periodStartDay,
        periodDays: report.periodDays,
        uncertaintyPermille: report.uncertaintyPermille,
        trendUncertaintyPermille: report.trendUncertaintyPermille,
        products: report.products.map((product) => {
          const kind = kinds.rows.find((row) => row.key === product.key);
          return { ...product, name: kind?.name ?? product.key, unit: kind?.unit ?? '' };
        }),
      },
    };
  },
});

export const viewCustomerRequestsAction = defineAction({
  name: 'customer_request.view',
  description:
    'Shows the open requests of customers: number, customer, product kind, inquiry or order, ' +
    'quantity, the price the customer named (cent per price unit) and until which company ' +
    'day the customer waits.',
  input: s.object({}),
  permission: 'customer_request.read',
  events: ['customer_request.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx): Promise<ToolContent<Record<string, unknown>>> {
    const rows = await ctx.scope.tx.execute<{
      id: string;
      number: number;
      customer: string;
      product_kind: string;
      request_type: string;
      quantity: number;
      price_minor: string;
      currency: string;
      day: number;
      patience_days: number;
    }>(sql`
      select r.id, r.number, c.name as customer, r.product_kind, r.request_type, r.quantity,
             r.price_minor, r.currency, r.day, r.patience_days
      from customer_requests r
      join customers c on c.tenant_id = r.tenant_id and c.id = r.customer_id
      where r.tenant_id = ${ctx.scope.tenantId} and r.status = 'open'
      order by r.number`);
    return {
      origin: 'internal',
      dataClass: 'internal',
      data: {
        requests: rows.rows.map((row) => ({
          requestId: row.id,
          number: row.number,
          customer: row.customer,
          productKind: row.product_kind,
          type: row.request_type,
          quantity: row.quantity,
          priceMinor: Number(row.price_minor),
          currency: row.currency,
          waitsUntilDay: row.day + row.patience_days,
        })),
      },
    };
  },
});

/** Registered by the catalog (apps/server/src/actions/registry.ts). */
export const MARKET_ACTIONS: readonly ActionDefinition[] = [
  setupMarketAction,
  marketDueAction,
  recordCustomerRequestAction,
  settleCustomerRequestsAction,
  setMarketOfferAction,
  readMarketDataAction,
  viewCustomerRequestsAction,
] as ActionDefinition[];
