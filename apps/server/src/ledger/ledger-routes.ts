import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  LEDGER_ACCOUNTS,
  type BankStatementView,
  type BankTransactionView,
  type JournalEntryKind,
  type JournalEntryView,
  type LedgerView,
} from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import type { TenantScope } from '../db/database.ts';
import { sql } from 'drizzle-orm';
import { accountBalances, bankBalance, ledgerChecks, openItemsOf } from './ledger-repository.ts';

/**
 * Routes of the ledger and the simulated bank (Task_18). Reading needs
 * `ledger.read`; a payment runs `payment.execute` (class money: approval or
 * standing approval), a reversal `ledger.reverse` (humans with `ledger.correct`).
 */
export interface LedgerRouteContext {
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

const ENTRY_LIMIT = 500;
const STATEMENT_LIMIT = 500;

function body(request: FastifyRequest): Record<string, unknown> {
  const value = request.body;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

const iso = (value: Date | string) => new Date(value).toISOString();

async function entriesOf(scope: TenantScope): Promise<JournalEntryView[]> {
  const entries = await scope.tx.execute<{
    id: string;
    seq: string;
    kind: JournalEntryKind;
    booked_at: Date | string;
    text: string;
    reverses_id: string | null;
    reversed_by: string | null;
    sales_order_id: string | null;
  }>(sql`
    select e.id, e.seq, e.kind, e.booked_at, e.text, e.reverses_id,
           (select r.id from journal_entries r
             where r.tenant_id = e.tenant_id and r.reverses_id = e.id) as reversed_by,
           (select d.sales_order_id from journal_lines l
            join deliveries d on d.tenant_id = l.tenant_id and d.open_item_id = l.open_item_id
            where l.tenant_id = e.tenant_id and l.entry_id = e.id limit 1) as sales_order_id
    from journal_entries e where e.tenant_id = ${scope.tenantId}
    order by e.seq desc limit ${ENTRY_LIMIT}`);
  const ids = entries.rows.map((row) => row.id);
  if (ids.length === 0) return [];
  const lines = await scope.tx.execute<{
    entry_id: string;
    account: string;
    debit_minor: string;
    credit_minor: string;
  }>(sql`
    select entry_id, account, debit_minor, credit_minor from journal_lines
    where tenant_id = ${scope.tenantId}
      and entry_id in (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )})
    order by entry_id, line_no`);
  return entries.rows.map((row) => ({
    id: row.id,
    seq: Number(row.seq),
    kind: row.kind,
    bookedAt: iso(row.booked_at),
    text: row.text,
    reversesId: row.reverses_id,
    reversedBy: row.reversed_by,
    lines: lines.rows
      .filter((line) => line.entry_id === row.id)
      .map((line) => ({
        account: line.account,
        debitMinor: Number(line.debit_minor),
        creditMinor: Number(line.credit_minor),
      })),
    ...(row.sales_order_id ? { salesOrderId: row.sales_order_id } : {}),
  }));
}

export async function ledgerView(scope: TenantScope, mayCorrect: boolean): Promise<LedgerView> {
  const account = await scope.tx.execute<{ currency: string }>(
    sql`select currency from sim_bank_accounts where tenant_id = ${scope.tenantId}`,
  );
  const currency = account.rows[0]?.currency;
  if (!currency) return { available: false };
  const balances = await accountBalances(scope);
  return {
    available: true,
    currency,
    bankBalanceMinor: await bankBalance(scope),
    accounts: LEDGER_ACCOUNTS.map((entry) => ({
      code: entry.code,
      kind: entry.kind,
      name: entry.name,
      balanceMinor: balances[entry.code] ?? 0,
    })),
    entries: await entriesOf(scope),
    openItems: (await openItemsOf(scope)).map((item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
    })),
    checks: await ledgerChecks(scope),
    mayCorrect,
  };
}

export async function bankStatementView(scope: TenantScope): Promise<BankStatementView> {
  const account = await scope.tx.execute<{ account_number: string; currency: string }>(
    sql`select account_number, currency from sim_bank_accounts where tenant_id = ${scope.tenantId}`,
  );
  const row = account.rows[0];
  if (!row) return { available: false };
  const rows = await scope.tx.execute<{
    id: string;
    seq: string;
    booked_at: Date | string;
    kind: BankTransactionView['kind'];
    status: 'executed' | 'rejected';
    amount_minor: string;
    requested_minor: string;
    balance_after: string;
    counterparty: string;
    purpose: string;
  }>(sql`
    select id, seq, booked_at, kind, status, amount_minor, requested_minor, balance_after,
           counterparty, purpose
    from sim_bank_transactions where tenant_id = ${scope.tenantId}
    order by seq desc limit ${STATEMENT_LIMIT}`);
  return {
    available: true,
    accountNumber: row.account_number,
    currency: row.currency,
    balanceMinor: (await bankBalance(scope)) ?? 0,
    transactions: rows.rows.map((entry) => ({
      id: entry.id,
      seq: Number(entry.seq),
      bookedAt: iso(entry.booked_at),
      kind: entry.kind,
      status: entry.status,
      amountMinor: Number(entry.amount_minor),
      requestedMinor: Number(entry.requested_minor),
      balanceAfterMinor: Number(entry.balance_after),
      counterparty: entry.counterparty,
      purpose: entry.purpose,
    })),
  };
}

export function registerLedgerRoutes(app: FastifyInstance, ctx: LedgerRouteContext): void {
  const { catalog, action, inRequest, identityOf, runAction } = ctx;
  const view = (request: FastifyRequest) =>
    inRequest(request, async (scope) => {
      const correct = await catalog.check(
        scope,
        { actor: { kind: 'human', id: identityOf(request).actorId } },
        'ledger.reverse',
      );
      return ledgerView(scope, correct.allowed);
    });

  app.get('/api/ledger', action('ledger.view'), async (request) => view(request));

  app.get('/api/bank/statement', action('ledger.view'), async (request) =>
    inRequest(request, (scope) => bankStatementView(scope)),
  );

  app.post('/api/payments', action('payment.execute'), async (request, reply) => {
    const input = body(request);
    const outcome = await runAction<Record<string, unknown>>(request, reply, 'payment.execute', {
      openItemId: input.openItemId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      counterparty: input.counterparty,
      purpose: input.purpose,
    });
    if (!outcome) return reply;
    return reply.code(201).send({ payment: outcome });
  });

  app.post<{ Params: { id: string } }>(
    '/api/ledger/entries/:id/reverse',
    action('ledger.reverse'),
    async (request, reply) => {
      const outcome = await runAction<{ reversalId: string }>(request, reply, 'ledger.reverse', {
        entryId: request.params.id,
        reason: body(request).reason,
      });
      if (!outcome) return reply;
      return reply.code(201).send(await view(request));
    },
  );
}
