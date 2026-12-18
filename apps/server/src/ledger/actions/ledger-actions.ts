import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  agentCostsMinor,
  BANK_ACCOUNT,
  bookingLines,
  CURRENCIES,
  isBalanced,
  MAX_AMOUNT_MINOR,
  reversalLines,
  s,
  type BankConnector,
  type BookingKind,
  type JournalEntryKind,
  type JournalLine,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
  type ActionDefinition,
} from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';
import type { ToolContent } from '../../messages/actions/messages.ts';
import { journalEntries, journalLines, openItems } from '../../db/schema.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import {
  accountBalances,
  agentCostMicros,
  bankBalance,
  openItemsOf,
  type OpenItemRow,
} from '../ledger-repository.ts';

/**
 * Actions of the ledger and the simulated bank (Task_18,
 * docs/research/Task_18-hauptbuch-bank.md). The rules book, never a model:
 * every entry comes from `bookingLines` of a business event, in the same
 * transaction as the movement of the bank, so bank and books never part. An
 * entry is never changed; a reversal cancels it. Every entry has a natural key
 * (`idempotency_key`): the same business event is never booked twice.
 */

const SYSTEM = 'ledger.post' as const;
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const amount = (description: string) => s.integer({ min: 1, max: MAX_AMOUNT_MINOR, description });

interface PostLine extends JournalLine {
  openItemId?: string;
}

interface NewOpenItem {
  id: string;
  side: 'receivable' | 'payable';
  account: string;
  counterparty: string;
  reference: string;
  amountMinor: number;
  currency: string;
}

async function entryWith(scope: TenantScope, key: string): Promise<string | null> {
  const rows = await scope.tx.execute<{ id: string }>(
    sql`select id from journal_entries
        where tenant_id = ${scope.tenantId} and idempotency_key = ${key}`,
  );
  return rows.rows[0]?.id ?? null;
}

/** Books one entry (debit equals credit) with its open item; the same key books once. */
async function post(
  ctx: ActionContext,
  entry: {
    kind: JournalEntryKind;
    text: string;
    key: string;
    lines: PostLine[];
    reversesId?: string;
    openItem?: NewOpenItem;
  },
): Promise<{ entryId: string; repeated: boolean }> {
  const existing = await entryWith(ctx.scope, entry.key);
  if (existing) return { entryId: existing, repeated: true };
  if (!isBalanced(entry.lines)) throw new Error(`entry ${entry.key} does not balance`);
  const id = randomUUID();
  const now = ctx.clock.now();
  await ctx.scope.tx.insert(journalEntries).values({
    id,
    tenantId: ctx.scope.tenantId,
    kind: entry.kind,
    bookedAt: now,
    text: entry.text.slice(0, 300),
    idempotencyKey: entry.key,
    reversesId: entry.reversesId ?? null,
    createdAt: now,
  });
  if (entry.openItem) {
    await ctx.scope.tx.insert(openItems).values({
      ...entry.openItem,
      tenantId: ctx.scope.tenantId,
      entryId: id,
      createdAt: now,
    });
  }
  await ctx.scope.tx.insert(journalLines).values(
    entry.lines.map((line, index) => ({
      id: randomUUID(),
      tenantId: ctx.scope.tenantId,
      entryId: id,
      lineNo: index + 1,
      account: line.account,
      debitMinor: line.debitMinor,
      creditMinor: line.creditMinor,
      openItemId: line.openItemId ?? null,
    })),
  );
  const amountMinor = entry.lines.reduce((sum, line) => sum + line.debitMinor, 0);
  await ctx.record({
    name: 'ledger.entry_posted',
    subject: { type: 'journal_entry', id },
    payload: {
      entryId: id,
      kind: entry.kind,
      amountMinor,
      lines: entry.lines.map((line) => ({
        account: line.account,
        debitMinor: line.debitMinor,
        creditMinor: line.creditMinor,
      })),
    },
    details: { text: entry.text.slice(0, 300) },
  });
  return { entryId: id, repeated: false };
}

/** The lines of a business event; the open item hangs on the line of its account. */
function linesOf(
  kind: BookingKind,
  amountMinor: number,
  openItem?: { id: string; account: string },
) {
  return bookingLines(kind, amountMinor).map((line): PostLine =>
    openItem && line.account === openItem.account ? { ...line, openItemId: openItem.id } : line,
  );
}

async function bankOf(ctx: ActionContext): Promise<BankConnector<TenantScope>> {
  const connector = await ctx.connector('bank');
  if (!connector) throw new ActionDeniedError('no_bank_connector');
  return connector as BankConnector<TenantScope>;
}

async function companyCurrency(scope: TenantScope): Promise<string> {
  const rows = await scope.tx.execute<{ currency: string }>(
    sql`select currency from sim_bank_accounts where tenant_id = ${scope.tenantId}`,
  );
  const currency = rows.rows[0]?.currency;
  if (!currency) throw new ActionDeniedError('no_bank_account');
  return currency;
}

async function lockedItem(scope: TenantScope, id: string): Promise<OpenItemRow> {
  const [item] = await openItemsOf(scope, { id, forUpdate: true });
  if (!item) throw new InvalidInputError({ openItemId: 'not_found' });
  return item;
}

async function rejectedOrder(
  ctx: ActionContext,
  order: { purpose: string; amountMinor: number; balanceMinor: number; key: string },
) {
  await ctx.record({
    name: 'bank.order_rejected',
    subject: { type: 'bank_account', id: ctx.scope.tenantId },
    payload: {
      reason: 'insufficient_funds',
      amountMinor: order.amountMinor,
      balanceMinor: order.balanceMinor,
      key: order.key,
    },
    details: { purpose: order.purpose },
  });
  return { status: 'rejected' as const, reason: 'insufficient_funds' as const };
}

/**
 * Pays an expense from the bank and books it with the fee of the transfer
 * (Task_24: the budget of an approved campaign to the simulated agency). Runs
 * inside an action whose own approval covers the spending; the same key pays
 * once. Without cover the bank refuses and nothing is booked.
 */
export async function payExpense(
  ctx: ActionContext,
  input: {
    kind: 'advertising';
    amountMinor: number;
    counterparty: string;
    purpose: string;
    key: string;
  },
): Promise<
  | { status: 'executed'; entryId: string; feeMinor: number }
  | { status: 'rejected'; balanceMinor: number }
> {
  const existing = await entryWith(ctx.scope, input.key);
  if (existing) return { status: 'executed', entryId: existing, feeMinor: 0 };
  const bank = await bankOf(ctx);
  const result = await bank.pay(
    ctx.scope,
    {
      kind: 'transfer',
      amountMinor: input.amountMinor,
      counterparty: input.counterparty,
      purpose: input.purpose,
      idempotencyKey: input.key,
    },
    ctx.clock.now(),
  );
  if (result.status === 'rejected')
    return { status: 'rejected', balanceMinor: result.balanceMinor };
  const { entryId } = await post(ctx, {
    kind: input.kind,
    text: `${input.purpose} – ${input.counterparty}`,
    key: input.key,
    lines: linesOf(input.kind, input.amountMinor),
  });
  if (result.feeMinor > 0) {
    await post(ctx, {
      kind: 'bank_fee',
      text: `Überweisungsgebühr ${input.purpose}`,
      key: `${input.key}:fee`,
      lines: linesOf('bank_fee', result.feeMinor),
    });
  }
  return { status: 'executed', entryId, feeMinor: result.feeMinor };
}

// ---------------------------------------------------------------- the bank

export const openBankAction = defineAction({
  name: 'bank.open',
  description:
    'Opens the simulated bank account with the start capital of the scenario and books it. ' +
    'System only.',
  input: s.object({
    capitalMinor: s.integer({ min: 0, max: MAX_AMOUNT_MINOR }),
    currency: s.string({ oneOf: CURRENCIES }),
    transferFeeMinor: s.integer({ min: 0, max: MAX_AMOUNT_MINOR }),
  }),
  permission: SYSTEM,
  events: ['bank.account_opened', 'ledger.entry_posted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const bank = await bankOf(ctx);
    const opened = await bank.open(ctx.scope, { ...input, at: ctx.clock.now() });
    if (!opened.opened) throw new ActionDeniedError('already_open');
    await ctx.record({
      subject: { type: 'bank_account', id: ctx.scope.tenantId },
      payload: { capitalMinor: input.capitalMinor, currency: input.currency },
    });
    if (input.capitalMinor > 0) {
      await post(ctx, {
        kind: 'opening',
        text: 'Startkapital laut Szenario',
        key: 'opening',
        lines: linesOf('opening', input.capitalMinor),
      });
    }
    return { balanceMinor: opened.balanceMinor };
  },
});

export const chargeAccountFeeAction = defineAction({
  name: 'bank.charge_fee',
  description: 'The bank charges its monthly account fee once per month. System only.',
  input: s.object({ period: s.string({ pattern: PERIOD }), amountMinor: amount('Fee in cent.') }),
  permission: SYSTEM,
  events: ['bank.fee_charged', 'ledger.entry_posted', 'bank.order_rejected'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const key = `account_fee:${input.period}`;
    // Once a month, also when the bank refused it for want of cover (no retry).
    const tried = await ctx.scope.tx.execute<{ n: string }>(
      sql`select count(*) as n from sim_bank_transactions
          where tenant_id = ${ctx.scope.tenantId}
            and (idempotency_key = ${key} or idempotency_key like ${`${key}#rejected:%`})`,
    );
    if (Number(tried.rows[0]?.n ?? 0) > 0) throw new ActionDeniedError('nothing_due');
    const bank = await bankOf(ctx);
    const purpose = `Kontoführung ${input.period}`;
    const result = await bank.pay(
      ctx.scope,
      {
        kind: 'fee',
        amountMinor: input.amountMinor,
        counterparty: 'Simulierte Bank',
        purpose,
        idempotencyKey: key,
      },
      ctx.clock.now(),
    );
    if (result.status === 'rejected') {
      return rejectedOrder(ctx, {
        purpose,
        amountMinor: input.amountMinor,
        balanceMinor: result.balanceMinor,
        key,
      });
    }
    await ctx.record({
      subject: { type: 'bank_account', id: ctx.scope.tenantId },
      payload: { period: input.period, amountMinor: input.amountMinor },
    });
    await post(ctx, {
      kind: 'bank_fee',
      text: purpose,
      key,
      lines: linesOf('bank_fee', input.amountMinor),
    });
    return { status: 'executed' as const };
  },
});

// ---------------------------------------------------------------- invoices and payments

/**
 * Books an invoice with its open item (Task_18). Exported for the actions that
 * take in invoices (Task_19 purchasing, Task_25 sales): they declare the events
 * `invoice.recorded` and `ledger.entry_posted` and book in their own transaction.
 */
export async function recordInvoice(
  ctx: ActionContext,
  input: {
    side: 'payable' | 'receivable';
    counterparty: string;
    reference: string;
    amountMinor: number;
    text?: string;
  },
): Promise<{ openItemId: string; entryId: string }> {
  const counterparty = input.counterparty.trim();
  const reference = input.reference.trim();
  if (!counterparty) throw new InvalidInputError({ counterparty: 'required' });
  if (!reference) throw new InvalidInputError({ reference: 'required' });
  const account = input.side === 'payable' ? '3000' : '1100';
  const known = await ctx.scope.tx.execute<{ id: string }>(
    sql`select id from open_items where tenant_id = ${ctx.scope.tenantId}
          and account = ${account} and counterparty = ${counterparty} and reference = ${reference}`,
  );
  if (known.rows[0]) throw new ActionDeniedError('already_recorded');
  const currency = await companyCurrency(ctx.scope);
  const id = randomUUID();
  const kind: BookingKind = input.side === 'payable' ? 'purchase_invoice' : 'sales_invoice';
  await ctx.record({
    name: 'invoice.recorded',
    subject: { type: 'open_item', id },
    payload: { openItemId: id, side: input.side, amountMinor: input.amountMinor, currency },
    details: { counterparty, reference },
  });
  const { entryId } = await post(ctx, {
    kind,
    text: input.text ?? `Rechnung ${reference} – ${counterparty}`,
    key: `invoice:${id}`,
    lines: linesOf(kind, input.amountMinor, { id, account }),
    openItem: {
      id,
      side: input.side,
      account,
      counterparty,
      reference,
      amountMinor: input.amountMinor,
      currency,
    },
  });
  return { openItemId: id, entryId };
}

export const recordInvoiceAction = defineAction({
  name: 'ledger.record_invoice',
  description:
    'Books an invoice (from a supplier: payable, to a customer: receivable) with its open ' +
    'item. System only; purchasing and sales (Tasks 19, 24) call it.',
  input: s.object({
    side: s.string({ oneOf: ['payable', 'receivable'] as const }),
    counterparty: s.string({ maxLength: 200 }),
    reference: s.string({ maxLength: 100 }),
    amountMinor: amount('Invoice amount in cent.'),
    text: s.optional(s.string({ maxLength: 300 })),
  }),
  permission: SYSTEM,
  events: ['invoice.recorded', 'ledger.entry_posted'],
  effect: 'write',
  external: false,
  approval: 'none',
  handler: (ctx, input) => recordInvoice(ctx, input),
});

export const receivePaymentAction = defineAction({
  name: 'payment.receive',
  description:
    'Money from a customer comes in and settles a receivable, fully or in part. System only ' +
    '(the simulated outside world).',
  input: s.object({
    openItemId: s.uuid(),
    amountMinor: amount('Amount in cent.'),
    idempotencyKey: s.string({ maxLength: 150 }),
  }),
  permission: SYSTEM,
  events: ['payment.received', 'ledger.entry_posted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const item = await lockedItem(ctx.scope, input.openItemId);
    if (item.side !== 'receivable') throw new InvalidInputError({ openItemId: 'not_selectable' });
    const key = `receipt:${input.idempotencyKey}`;
    const existing = await entryWith(ctx.scope, key);
    if (existing) throw new ActionDeniedError('already_received');
    if (input.amountMinor > item.remainderMinor) {
      throw new InvalidInputError({ amountMinor: 'exceeds_remainder' });
    }
    const bank = await bankOf(ctx);
    await bank.receive(
      ctx.scope,
      {
        amountMinor: input.amountMinor,
        counterparty: item.counterparty,
        purpose: `Zahlung ${item.reference}`,
        idempotencyKey: key,
      },
      ctx.clock.now(),
    );
    await ctx.record({
      subject: { type: 'open_item', id: item.id },
      payload: {
        openItemId: item.id,
        amountMinor: input.amountMinor,
        remainderMinor: item.remainderMinor - input.amountMinor,
      },
      details: { counterparty: item.counterparty, reference: item.reference },
    });
    const { entryId } = await post(ctx, {
      kind: 'payment_in',
      text: `Zahlungseingang ${item.reference} – ${item.counterparty}`,
      key,
      lines: linesOf('payment_in', input.amountMinor, { id: item.id, account: item.account }),
    });
    return { entryId, remainderMinor: item.remainderMinor - input.amountMinor };
  },
});

export const executePaymentAction = defineAction({
  name: 'payment.execute',
  description:
    'Pays an open invoice of a supplier, fully or in part: open item, amount in cent, currency, ' +
    'counterparty and purpose as on the invoice. Needs an approval unless a standing approval ' +
    'covers it; the bank refuses it without cover.',
  input: s.object({
    openItemId: s.uuid({ description: 'The open item (payable) to pay.' }),
    amountMinor: amount('Amount in cent.'),
    currency: s.string({ oneOf: CURRENCIES, description: 'Currency.' }),
    counterparty: s.string({ maxLength: 200, description: 'The supplier as on the invoice.' }),
    purpose: s.string({ maxLength: 200, description: 'Purpose of the payment.' }),
  }),
  permission: 'payment.execute',
  async locate(scope, _input, actor) {
    return [await actorLocation(scope, actor.kind === 'system' ? undefined : actor.id)];
  },
  events: ['payment.executed', 'ledger.entry_posted', 'payment.rejected'],
  effect: 'write',
  // Money leaves the company (rule of two, Task_12).
  external: true,
  approval: 'possible',
  approvalClass: 'money',
  spending: (input) => ({
    amountMinor: input.amountMinor,
    currency: input.currency,
    counterparty: input.counterparty,
    purpose: input.purpose,
  }),
  async handler(ctx, input) {
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('humans_or_agents_only');
    const item = await lockedItem(ctx.scope, input.openItemId);
    if (item.account !== '3000') throw new InvalidInputError({ openItemId: 'not_selectable' });
    if (item.counterparty !== input.counterparty.trim()) {
      throw new InvalidInputError({ counterparty: 'stale' });
    }
    if (item.currency !== input.currency) throw new InvalidInputError({ currency: 'stale' });
    // The frozen approval is carried out once: its id is the key at the bank.
    const key = `payment:${ctx.approvalId ?? randomUUID()}`;
    const done = await entryWith(ctx.scope, key);
    if (done) return { status: 'executed' as const, entryId: done, repeated: true };
    if (input.amountMinor > item.remainderMinor) {
      throw new InvalidInputError({ amountMinor: 'exceeds_remainder' });
    }
    const bank = await bankOf(ctx);
    const result = await bank.pay(
      ctx.scope,
      {
        kind: 'transfer',
        amountMinor: input.amountMinor,
        counterparty: item.counterparty,
        purpose: input.purpose,
        idempotencyKey: key,
      },
      ctx.clock.now(),
    );
    if (result.status === 'rejected') {
      await ctx.record({
        name: 'payment.rejected',
        subject: { type: 'open_item', id: item.id },
        payload: {
          openItemId: item.id,
          amountMinor: input.amountMinor,
          balanceMinor: result.balanceMinor,
          reason: result.reason,
        },
        details: { counterparty: item.counterparty, purpose: input.purpose },
      });
      return { status: 'rejected' as const, reason: result.reason };
    }
    await ctx.record({
      subject: { type: 'open_item', id: item.id },
      payload: {
        openItemId: item.id,
        amountMinor: input.amountMinor,
        currency: input.currency,
        feeMinor: result.feeMinor,
        remainderMinor: item.remainderMinor - input.amountMinor,
      },
      details: { counterparty: item.counterparty, purpose: input.purpose },
    });
    const { entryId } = await post(ctx, {
      kind: 'payment_out',
      text: `Zahlung ${item.reference} – ${item.counterparty}`,
      key,
      lines: linesOf('payment_out', input.amountMinor, { id: item.id, account: item.account }),
    });
    if (result.feeMinor > 0) {
      await post(ctx, {
        kind: 'bank_fee',
        text: `Überweisungsgebühr ${item.reference}`,
        key: `${key}:fee`,
        lines: linesOf('bank_fee', result.feeMinor),
      });
    }
    return {
      status: 'executed' as const,
      entryId,
      feeMinor: result.feeMinor,
      remainderMinor: item.remainderMinor - input.amountMinor,
    };
  },
});

// ---------------------------------------------------------------- payroll and agent costs

const STAFF = 'Belegschaft';

export const bookPayrollAction = defineAction({
  name: 'payroll.book',
  description:
    'Books the salaries of a month (sum of the positions of the scenario, without deductions) ' +
    'as wages payable. Once per month. System only.',
  input: s.object({
    period: s.string({ pattern: PERIOD }),
    amountMinor: amount('Sum of the monthly salaries in cent.'),
    positions: s.integer({ min: 1, max: 100_000 }),
  }),
  permission: SYSTEM,
  events: ['payroll.booked', 'ledger.entry_posted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const key = `payroll:${input.period}`;
    if (await entryWith(ctx.scope, key)) throw new ActionDeniedError('already_booked');
    const currency = await companyCurrency(ctx.scope);
    const id = randomUUID();
    await ctx.record({
      subject: { type: 'open_item', id },
      payload: {
        openItemId: id,
        period: input.period,
        amountMinor: input.amountMinor,
        positions: input.positions,
      },
    });
    const { entryId } = await post(ctx, {
      kind: 'payroll',
      text: `Gehälter ${input.period} (${input.positions} Stellen, ohne Abzüge)`,
      key,
      lines: linesOf('payroll', input.amountMinor, { id, account: '3100' }),
      openItem: {
        id,
        side: 'payable',
        account: '3100',
        counterparty: STAFF,
        reference: key,
        amountMinor: input.amountMinor,
        currency,
      },
    });
    return { openItemId: id, entryId };
  },
});

export const payPayrollAction = defineAction({
  name: 'payroll.pay',
  description:
    'Pays the open salaries, oldest month first; without cover the bank refuses and the ' +
    'salaries stay open for the next step. System only.',
  input: s.object({}),
  permission: SYSTEM,
  events: ['payroll.paid', 'ledger.entry_posted', 'bank.order_rejected'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx) {
    const open = (await openItemsOf(ctx.scope, { onlyOpen: true })).filter(
      (item) => item.account === '3100',
    );
    if (open.length === 0) throw new ActionDeniedError('nothing_due');
    const bank = await bankOf(ctx);
    let paid = 0;
    for (const item of open) {
      const key = `${item.reference}:payment`;
      const purpose = `Gehälter ${item.reference.replace('payroll:', '')}`;
      const result = await bank.pay(
        ctx.scope,
        {
          kind: 'payroll',
          amountMinor: item.remainderMinor,
          counterparty: STAFF,
          purpose,
          idempotencyKey: key,
        },
        ctx.clock.now(),
      );
      if (result.status === 'rejected') {
        const rejected = await rejectedOrder(ctx, {
          purpose,
          amountMinor: item.remainderMinor,
          balanceMinor: result.balanceMinor,
          key,
        });
        return { ...rejected, paid };
      }
      await ctx.record({
        name: 'payroll.paid',
        subject: { type: 'open_item', id: item.id },
        payload: { openItemId: item.id, amountMinor: item.remainderMinor },
        details: { purpose },
      });
      await post(ctx, {
        kind: 'payroll_payment',
        text: purpose,
        key,
        lines: linesOf('payroll_payment', item.remainderMinor, { id: item.id, account: '3100' }),
      });
      paid += 1;
    }
    return { status: 'executed' as const, paid };
  },
});

export const collectAgentCostsAction = defineAction({
  name: 'agent_costs.collect',
  description:
    'Collects the real AI agent costs of the run so far, converted at the rate of the ' +
    'scenario, as a direct debit (cost type "KI-Agentenkosten"). System only.',
  input: s.object({ usdRatePpm: s.integer({ min: 1, max: 1_000_000_000 }) }),
  permission: SYSTEM,
  events: ['agent_costs.collected', 'ledger.entry_posted', 'bank.order_rejected'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const micros = await agentCostMicros(ctx.scope);
    const target = agentCostsMinor(micros, input.usdRatePpm);
    const booked = (await accountBalances(ctx.scope))['6400']!;
    const due = target - booked;
    if (due <= 0) throw new ActionDeniedError('nothing_due');
    const key = `agent_costs:${target}`;
    const purpose = 'KI-Agentenkosten (echte Kosten des Betreibers, umgerechnet)';
    const bank = await bankOf(ctx);
    const result = await bank.pay(
      ctx.scope,
      {
        kind: 'direct_debit',
        amountMinor: due,
        counterparty: 'KI-Anbieter',
        purpose,
        idempotencyKey: key,
      },
      ctx.clock.now(),
    );
    if (result.status === 'rejected') {
      return rejectedOrder(ctx, {
        purpose,
        amountMinor: due,
        balanceMinor: result.balanceMinor,
        key,
      });
    }
    await ctx.record({
      subject: { type: 'bank_account', id: ctx.scope.tenantId },
      payload: {
        amountMinor: due,
        totalMinor: target,
        totalMicros: micros,
        usdRatePpm: input.usdRatePpm,
      },
    });
    await post(ctx, {
      kind: 'agent_costs',
      text: purpose,
      key,
      lines: linesOf('agent_costs', due),
    });
    return { status: 'executed' as const, amountMinor: due };
  },
});

// ---------------------------------------------------------------- correction and reading

export const reverseEntryAction = defineAction({
  name: 'ledger.reverse',
  description:
    'Cancels a booking without bank movement by a reversal (both sides swapped); the old ' +
    'booking stays. Humans only.',
  input: s.object({ entryId: s.uuid(), reason: s.string({ maxLength: 300 }) }),
  permission: 'ledger.correct',
  events: ['ledger.entry_reversed', 'ledger.entry_posted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind !== 'human') throw new ActionDeniedError('humans_only');
    const reason = input.reason.trim();
    if (!reason) throw new InvalidInputError({ reason: 'required' });
    const entries = await ctx.scope.tx.execute<{
      id: string;
      kind: JournalEntryKind;
      text: string;
    }>(
      sql`select id, kind, text from journal_entries
          where tenant_id = ${ctx.scope.tenantId} and id = ${input.entryId}`,
    );
    const entry = entries.rows[0];
    if (!entry) throw new InvalidInputError({ entryId: 'not_found' });
    if (entry.kind === 'reversal') throw new ActionDeniedError('reversal_of_reversal');
    if (await entryWith(ctx.scope, `reversal:${entry.id}`)) {
      throw new ActionDeniedError('already_reversed');
    }
    const rows = await ctx.scope.tx.execute<{
      account: string;
      debit_minor: string;
      credit_minor: string;
      open_item_id: string | null;
    }>(sql`select account, debit_minor, credit_minor, open_item_id from journal_lines
           where tenant_id = ${ctx.scope.tenantId} and entry_id = ${entry.id} order by line_no`);
    const lines: PostLine[] = rows.rows.map((row) => ({
      account: row.account,
      debitMinor: Number(row.debit_minor),
      creditMinor: Number(row.credit_minor),
      ...(row.open_item_id ? { openItemId: row.open_item_id } : {}),
    }));
    // Money that moved at the bank is not undone in the books alone.
    if (lines.some((line) => line.account === BANK_ACCOUNT)) {
      throw new ActionDeniedError('has_bank_movement');
    }
    // An open item that was already (partly) settled stays: settle it first.
    for (const itemId of new Set(lines.flatMap((line) => line.openItemId ?? []))) {
      const item = await lockedItem(ctx.scope, itemId);
      if (item.remainderMinor !== item.amountMinor)
        throw new ActionDeniedError('open_item_settled');
    }
    const swapped = reversalLines(lines).map((line, index) => ({
      ...line,
      ...(lines[index]!.openItemId ? { openItemId: lines[index]!.openItemId } : {}),
    }));
    await ctx.record({
      subject: { type: 'journal_entry', id: entry.id },
      payload: { entryId: entry.id, kind: entry.kind },
      details: { reason },
    });
    const { entryId } = await post(ctx, {
      kind: 'reversal',
      text: `Storno: ${entry.text}`,
      key: `reversal:${entry.id}`,
      lines: swapped,
      reversesId: entry.id,
    });
    return { reversalId: entryId };
  },
});

export const viewLedgerAction = defineAction({
  name: 'ledger.view',
  description:
    'Shows the bank balance, the balances of the accounts and the open items (receivables, ' +
    'payables) of the company, in cent. Figures come from the books, never estimate them.',
  input: s.object({}),
  permission: 'ledger.read',
  async locate(scope, _input, actor) {
    return [await actorLocation(scope, actor.kind === 'system' ? undefined : actor.id)];
  },
  events: ['ledger.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx): Promise<ToolContent<Record<string, unknown>>> {
    const items = await openItemsOf(ctx.scope, { onlyOpen: true });
    return {
      origin: 'internal',
      dataClass: 'internal',
      data: {
        bankBalanceMinor: await bankBalance(ctx.scope),
        balances: await accountBalances(ctx.scope),
        openItems: items.map((item) => ({
          openItemId: item.id,
          side: item.side,
          account: item.account,
          counterparty: item.counterparty,
          reference: item.reference,
          amountMinor: item.amountMinor,
          remainderMinor: item.remainderMinor,
          currency: item.currency,
        })),
      },
    };
  },
});

/** Registered by the catalog (apps/server/src/actions/registry.ts). */
export const LEDGER_ACTIONS: readonly ActionDefinition[] = [
  openBankAction,
  chargeAccountFeeAction,
  recordInvoiceAction,
  receivePaymentAction,
  executePaymentAction,
  bookPayrollAction,
  payPayrollAction,
  collectAgentCostsAction,
  reverseEntryAction,
  viewLedgerAction,
];
