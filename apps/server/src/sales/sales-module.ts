import {
  fulfilmentKnobsOf,
  isPaymentDelayed,
  simulationDay,
  type JsonObject,
} from '@industryfour/core';
import type { ActionOutcome } from '../actions/catalog.ts';
import { factsBlock } from '../market/market-module.ts';
import type {
  SimulationModule,
  SimulationModuleContext,
} from '../simulation/simulation-service.ts';
import type { ComplaintDraft, DuePayment } from './actions/fulfilment-actions.ts';

/**
 * The order handling in the step of the simulation (Task_26, phase `market`,
 * after the market): done production orders go into the finished goods, open
 * orders get their production order, ready orders leave complete with their
 * invoice. A customer whose goods came with too much scrap or too late writes a
 * complaint (fixed text, no model); it comes in like every customer mail and is
 * classified by the inbox. In the first step of a day the customers whose pay
 * day has come pay through the simulated bank. Whether a customer pays late is
 * one draw of the stream `sales` of the step.
 */

const done = (outcome: ActionOutcome) => outcome.status === 'done';

/** The mail of a complaining customer (fixed text, no model). */
export function complaintText(draft: ComplaintDraft, productName: string): string {
  const why =
    draft.reason === 'scrap'
      ? `die Qualität der gelieferten ${productName} ist nicht in Ordnung: Wir finden ` +
        'auffällig viele fehlerhafte Teile.'
      : `die ${productName} kamen ${draft.lateDays} ${draft.lateDays === 1 ? 'Tag' : 'Tage'} ` +
        'nach dem zugesagten Liefertermin.';
  return (
    `Guten Tag, wir reklamieren Ihren Auftrag Nr. ${draft.orderNumber}: ${why} ` +
    'Bitte melden Sie sich mit einer Lösung.'
  );
}

async function complain(ctx: SimulationModuleContext, draft: ComplaintDraft, day: number) {
  const { scenario } = ctx;
  const customer = scenario.customers.find((row) => row.key === draft.customerKey);
  const kind = scenario.productKinds.find((row) => row.key === draft.productKind);
  if (!customer || !kind || !draft.salesAddress) return false;
  const request = {
    customerKey: customer.key,
    productKind: kind.key,
    type: 'complaint' as const,
    quantity: draft.quantity,
    priceMinor: draft.priceMinor,
  };
  const received = (await ctx.act('message.receive', {
    from: customer.email,
    to: draft.salesAddress,
    body: `${complaintText(draft, kind.name)}\n\n${factsBlock(request, customer, kind, draft.currency)}`,
  })) as ActionOutcome<{ messageId: string }>;
  if (received.status !== 'done') return false;
  return done(
    await ctx.act('customer_request.record', {
      messageId: received.result.messageId,
      customerKey: customer.key,
      productKind: kind.key,
      type: 'complaint',
      quantity: draft.quantity,
      priceMinor: draft.priceMinor,
      currency: draft.currency,
      day,
      patienceDays: customer.patienceDays,
      salesOrderId: draft.salesOrderId,
    }),
  );
}

export const salesModule: SimulationModule = {
  subsystem: 'sales',
  phase: 'market',
  async run(ctx) {
    const { scenario } = ctx;
    const summary: JsonObject = {};
    const sales = scenario.sales;
    if (scenario.productKinds.length === 0 || !sales) return summary;
    const start = new Date(scenario.start.at);
    const day = Math.max(0, simulationDay(start, ctx.now, scenario.start.timeZone));
    const hourBefore = new Date(ctx.now.getTime() - 3_600_000);
    const newDay =
      ctx.tick <= 1 || simulationDay(start, hourBefore, scenario.start.timeZone) !== day;
    const knobs = fulfilmentKnobsOf(scenario.market);

    const fulfilled = (await ctx.act('sales.fulfil', { day })) as ActionOutcome<{
      received: number;
      planned: number;
    }>;
    if (fulfilled.status === 'done') {
      if (fulfilled.result.received) summary.received = fulfilled.result.received;
      if (fulfilled.result.planned) summary.planned = fulfilled.result.planned;
    }

    const ready = (await ctx.act('sales.ready', {})) as ActionOutcome<{
      orders: { salesOrderId: string }[];
    }>;
    let shipped = 0;
    let complaints = 0;
    for (const order of ready.status === 'done' ? ready.result.orders : []) {
      const delivered = (await ctx.act('sales.deliver', {
        salesOrderId: order.salesOrderId,
        day,
        paymentDelayed: isPaymentDelayed(ctx.random.next(), knobs.paymentDelayPermille),
        salesLocalPart: sales.localPart,
      })) as ActionOutcome<{ complaint: ComplaintDraft | null }>;
      if (delivered.status !== 'done') continue;
      shipped += 1;
      if (delivered.result.complaint && (await complain(ctx, delivered.result.complaint, day))) {
        complaints += 1;
      }
    }
    if (shipped) summary.shipped = shipped;
    if (complaints) summary.complaints = complaints;

    if (newDay) {
      const due = (await ctx.act('sales.payments_due', { day })) as ActionOutcome<{
        payments: DuePayment[];
      }>;
      let paid = 0;
      for (const payment of due.status === 'done' ? due.result.payments : []) {
        const outcome = await ctx.act('payment.receive', {
          openItemId: payment.openItemId,
          amountMinor: payment.amountMinor,
          idempotencyKey: `sales_order:${payment.salesOrderId}`,
        });
        if (done(outcome)) paid += 1;
      }
      if (paid) summary.paid = paid;
    }
    return summary;
  },
};
