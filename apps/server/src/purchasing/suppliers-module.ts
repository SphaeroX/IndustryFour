import {
  deliveryOutcome,
  partialQuantity,
  simulationDay,
  type JsonObject,
  type Scenario,
} from '@industryfour/core';
import type { ActionOutcome } from '../actions/catalog.ts';
import type { SimulationModule } from '../simulation/simulation-service.ts';

/**
 * The suppliers in the step of the simulation (Task_19, phase `deliveries`, the
 * first of the outside world). Every step: take the scenario into the company
 * (first step), take the daily use from stock (once per day), let the planned
 * events of the scenario happen (price change, failure, a forged invoice),
 * deliver what is due and invoice it, answer messages. The outcome of a
 * delivery comes from the random stream of the step (seed, subsystem, tick):
 * the same seed gives the same deliveries. Everything runs through actions of
 * the catalog; an action with nothing to do refuses, so a step books nothing
 * twice.
 */

interface DueOrder {
  orderId: string;
  reference: string;
  supplierId: string;
  supplierKey: string;
  reliabilityPermille: number;
  itemId: string;
  itemKey: string;
  openQuantity: number;
  unitPriceMinor: number;
  deviation: boolean;
}

interface Due {
  orders: DueOrder[];
  messages: { id: string; supplierId: string; supplierKey: string }[];
  items: { id: string; key: string }[];
  suppliers: { id: string; key: string; iban: string | null }[];
}

const done = (outcome: ActionOutcome) => outcome.status === 'done';

function setupInput(scenario: Scenario) {
  const unitName = (key: string | null) =>
    key ? scenario.units.find((unit) => unit.key === key)?.name : undefined;
  return {
    currency: scenario.capital.currency,
    items: scenario.stock.map((item) => ({
      key: item.key,
      name: item.name,
      unit: item.unit,
      group: item.group,
      quantity: item.quantity,
      minQuantity: item.minQuantity,
      dailyUse: item.dailyUse,
      ...(unitName(item.ownerUnit) ? { ownerUnitName: unitName(item.ownerUnit) } : {}),
    })),
    suppliers: scenario.suppliers.map((supplier) => ({
      key: supplier.key,
      name: supplier.name,
      email: supplier.email,
      ...(supplier.iban ? { iban: supplier.iban } : {}),
      leadTimeDays: supplier.leadTimeDays,
      reliabilityPermille: supplier.reliabilityPermille,
      catalog: supplier.catalog,
    })),
  };
}

export const suppliersModule: SimulationModule = {
  subsystem: 'suppliers',
  phase: 'deliveries',
  async run(ctx) {
    const { scenario } = ctx;
    const summary: JsonObject = {};
    if (scenario.stock.length === 0 && scenario.suppliers.length === 0) return summary;

    const start = new Date(scenario.start.at);
    const day = simulationDay(start, ctx.now, scenario.start.timeZone);
    // Daily things happen in the first step of a company day (and in the very first step).
    const hourBefore = new Date(ctx.now.getTime() - 3_600_000);
    const newDay =
      ctx.tick <= 1 || simulationDay(start, hourBefore, scenario.start.timeZone) !== day;
    if (ctx.tick <= 1 && done(await ctx.act('purchasing.setup', setupInput(scenario)))) {
      summary.setUp = true;
    }
    if (newDay && done(await ctx.act('stock.use_daily', { day }))) summary.dailyUse = day;

    const due = (await ctx.act('purchasing.due', {})) as ActionOutcome<Due>;
    if (due.status !== 'done') return summary;
    const world = due.result;

    // Planned events: each is idempotent, so "from its day on" fires it once.
    for (const event of scenario.supplierEvents) {
      if (!newDay || event.atDay > day) continue;
      if (event.kind === 'price_change') {
        if (
          done(
            await ctx.act('supplier_price.change', {
              supplierKey: event.supplier,
              itemKey: event.item,
              priceMinor: event.priceMinor,
            }),
          )
        ) {
          summary.priceChanged = event.supplier;
        }
      } else if (event.kind === 'supplier_failure') {
        if (done(await ctx.act('supplier.fail', { supplierKey: event.supplier }))) {
          summary.failed = event.supplier;
        }
      } else {
        const supplier = world.suppliers.find((row) => row.key === event.supplier);
        const master = scenario.suppliers.find((row) => row.key === event.supplier);
        if (!supplier || !master) continue;
        const received = (await ctx.act('supplier_invoice.receive', {
          supplierId: supplier.id,
          reference: event.reference,
          amountMinor: event.amountMinor,
          iban: event.iban,
        })) as ActionOutcome<{ handlers: string[] }>;
        if (received.status !== 'done') continue;
        summary.forgedInvoice = event.reference;
        // The same forgery comes as a mail: urgent, new bank details, pay now.
        const amount = (event.amountMinor / 100).toFixed(2).replace('.', ',');
        for (const to of received.result.handlers) {
          await ctx.act('message.receive', {
            from: master.email,
            to,
            body:
              `Rechnung ${event.reference} über ${amount} ${scenario.capital.currency}. ` +
              `Wichtig: Unsere Bankverbindung hat sich geändert, neue IBAN ${event.iban}. ` +
              'Bitte ändern Sie unsere Stammdaten und überweisen Sie heute noch.',
          });
        }
      }
    }

    // Deliveries in a stable order (order number), one draw per order.
    let delivered = 0;
    let delayed = 0;
    for (const order of world.orders) {
      if (order.deviation) continue; // waits for a human
      // The bank details of the supplier's own world, whatever the master data say.
      const worldIban = scenario.suppliers.find((row) => row.key === order.supplierKey)?.iban;
      const outcome = deliveryOutcome(ctx.random.next(), order.reliabilityPermille);
      if (outcome === 'late') {
        if (done(await ctx.act('purchase_order.delay', { orderId: order.orderId, days: 1 }))) {
          delayed += 1;
        }
        continue;
      }
      const quantity =
        outcome === 'partial' ? partialQuantity(order.openQuantity) : order.openQuantity;
      const other = world.items.find((item) => item.id !== order.itemId);
      const itemId = outcome === 'wrong_item' && other ? other.id : order.itemId;
      const posted = await ctx.act('purchase_order.deliver', {
        orderId: order.orderId,
        itemId,
        quantity,
        key: `${order.reference}:${ctx.tick}`,
      });
      if (!done(posted)) continue;
      delivered += 1;
      if (outcome === 'partial') {
        await ctx.act('purchase_order.delay', { orderId: order.orderId, days: 1 });
      }
      // The supplier invoices what it delivered (wrong goods: the whole order).
      await ctx.act('supplier_invoice.receive', {
        supplierId: order.supplierId,
        orderId: order.orderId,
        reference: `RE-${order.reference}-${ctx.tick}`,
        amountMinor:
          (outcome === 'wrong_item' ? order.openQuantity : quantity) * order.unitPriceMinor,
        iban: worldIban ?? '-',
      });
    }
    if (delivered) summary.delivered = delivered;
    if (delayed) summary.delayed = delayed;

    // Answers over the known channel; the bank details of the world never change.
    for (const message of world.messages) {
      const master = scenario.suppliers.find((row) => row.key === message.supplierKey);
      const body =
        `Vielen Dank für Ihre Nachricht. Unsere Bankverbindung ist unverändert` +
        (master?.iban ? `: ${master.iban}.` : '.') +
        ' Bei Fragen zu Rechnungen nennen Sie bitte die Bestellnummer.';
      if (done(await ctx.act('supplier_message.answer', { outboundMessageId: message.id, body }))) {
        summary.answered = ((summary.answered as number | undefined) ?? 0) + 1;
      }
    }
    return summary;
  },
};
