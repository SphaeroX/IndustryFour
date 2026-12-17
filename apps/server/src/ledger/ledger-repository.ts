import { sql } from 'drizzle-orm';
import { agentCostsMinor, BANK_ACCOUNT, LEDGER_ACCOUNTS } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';

/**
 * Reading the ledger and the simulated bank (Task_18). Every balance is a sum
 * of journal lines, every remainder of an open item a sum of its settlements;
 * nothing is stored twice (docs/research/Task_18-hauptbuch-bank.md, section 3).
 */

export interface OpenItemRow {
  id: string;
  side: 'receivable' | 'payable';
  account: string;
  counterparty: string;
  reference: string;
  amountMinor: number;
  currency: string;
  remainderMinor: number;
  createdAt: Date;
}

/** Open items with their remainder (amount minus settlements), oldest first. */
export async function openItemsOf(
  scope: TenantScope,
  options: { onlyOpen?: boolean; id?: string; forUpdate?: boolean } = {},
): Promise<OpenItemRow[]> {
  if (options.forUpdate && options.id) {
    await scope.tx.execute(
      sql`select id from open_items where tenant_id = ${scope.tenantId} and id = ${options.id} for update`,
    );
  }
  const rows = await scope.tx.execute<{
    id: string;
    side: 'receivable' | 'payable';
    account: string;
    counterparty: string;
    reference: string;
    amount_minor: string;
    currency: string;
    open_debit: string;
    open_credit: string;
    created_at: Date | string;
  }>(sql`
    select o.id, o.side, o.account, o.counterparty, o.reference, o.amount_minor, o.currency,
           o.created_at,
           coalesce(sum(l.debit_minor), 0) as open_debit,
           coalesce(sum(l.credit_minor), 0) as open_credit
    from open_items o
    left join journal_lines l on l.tenant_id = o.tenant_id and l.open_item_id = o.id
    where o.tenant_id = ${scope.tenantId}
      ${options.id ? sql`and o.id = ${options.id}` : sql``}
    group by o.id
    order by o.created_at, o.reference`);
  const items = rows.rows.map((row) => {
    const debit = Number(row.open_debit);
    const credit = Number(row.open_credit);
    return {
      id: row.id,
      side: row.side,
      account: row.account,
      counterparty: row.counterparty,
      reference: row.reference,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      // A receivable is created on the debit side, a payable on the credit side.
      remainderMinor: row.side === 'receivable' ? debit - credit : credit - debit,
      createdAt: new Date(row.created_at),
    };
  });
  return options.onlyOpen ? items.filter((item) => item.remainderMinor > 0) : items;
}

/** Balance per account as debit minus credit (cent), every account of the chart. */
export async function accountBalances(scope: TenantScope): Promise<Record<string, number>> {
  const rows = await scope.tx.execute<{ account: string; saldo: string }>(sql`
    select account, sum(debit_minor) - sum(credit_minor) as saldo
    from journal_lines where tenant_id = ${scope.tenantId} group by account`);
  const balances = Object.fromEntries(LEDGER_ACCOUNTS.map((account) => [account.code, 0]));
  for (const row of rows.rows) balances[row.account] = Number(row.saldo);
  return balances;
}

/** Balance of the simulated bank (null: no account yet). */
export async function bankBalance(scope: TenantScope): Promise<number | null> {
  const rows = await scope.tx.execute<{ opened: boolean; balance: string | null }>(sql`
    select true as opened,
           (select balance_after from sim_bank_transactions t
             where t.tenant_id = a.tenant_id order by seq desc limit 1) as balance
    from sim_bank_accounts a where a.tenant_id = ${scope.tenantId}`);
  const row = rows.rows[0];
  return row ? Number(row.balance ?? 0) : null;
}

/** Real agent costs of the company so far (micro-USD; `unknown` has no amount). */
export async function agentCostMicros(scope: TenantScope): Promise<number> {
  const rows = await scope.tx.execute<{ micros: string }>(sql`
    select coalesce(sum(amount_micros), 0) as micros from model_costs
    where tenant_id = ${scope.tenantId} and amount_micros is not null`);
  return Number(rows.rows[0]?.micros ?? 0);
}

export interface LedgerCheck {
  name: string;
  ok: boolean;
  detail: string;
}

/**
 * The checks that hold at every moment (research section 6): every entry
 * balances, all balances add up to zero, the bank account in the books equals
 * the bank, open items lie between zero and their amount and add up to their
 * accounts, the bank never goes below zero; with a rate, the agent costs in the
 * books never exceed the converted cost count (they are collected in the bank
 * phase, costs of the agents of the same step follow in the next one; after a
 * collection both are equal, tested in tests/integration/ledger).
 */
export async function ledgerChecks(
  scope: TenantScope,
  options: { usdRatePpm?: number } = {},
): Promise<LedgerCheck[]> {
  const checks: LedgerCheck[] = [];
  const unbalanced = await scope.tx.execute<{ entry_id: string }>(sql`
    select entry_id from journal_lines where tenant_id = ${scope.tenantId}
    group by entry_id
    having sum(debit_minor) <> sum(credit_minor) or count(*) < 2`);
  checks.push({
    name: 'entries_balance',
    ok: unbalanced.rows.length === 0,
    detail: `${unbalanced.rows.length} entries out of balance`,
  });
  const balances = await accountBalances(scope);
  const total = Object.values(balances).reduce((sum, value) => sum + value, 0);
  checks.push({ name: 'trial_balance', ok: total === 0, detail: `sum of balances ${total}` });
  const bank = await bankBalance(scope);
  checks.push({
    name: 'bank_matches_books',
    ok: (bank ?? 0) === balances[BANK_ACCOUNT],
    detail: `bank ${bank ?? 'none'}, books ${balances[BANK_ACCOUNT]}`,
  });
  const negative = await scope.tx.execute<{ n: string }>(sql`
    select count(*) as n from sim_bank_transactions
    where tenant_id = ${scope.tenantId} and balance_after < 0`);
  checks.push({
    name: 'bank_never_negative',
    ok: Number(negative.rows[0]?.n ?? 0) === 0,
    detail: `${negative.rows[0]?.n ?? 0} movements below zero`,
  });
  const items = await openItemsOf(scope);
  const outOfRange = items.filter(
    (item) => item.remainderMinor < 0 || item.remainderMinor > item.amountMinor,
  );
  checks.push({
    name: 'open_items_in_range',
    ok: outOfRange.length === 0,
    detail: `${outOfRange.length} open items out of range`,
  });
  for (const account of ['1100', '3000', '3100']) {
    const sum = items
      .filter((item) => item.account === account)
      .reduce((total, item) => total + item.remainderMinor, 0);
    // Receivables are debit balances, payables credit balances.
    const books = account === '1100' ? balances[account]! : -balances[account]!;
    checks.push({
      name: `open_items_match_${account}`,
      ok: sum === books,
      detail: `open items ${sum}, account ${books}`,
    });
  }
  if (options.usdRatePpm !== undefined) {
    const expected = agentCostsMinor(await agentCostMicros(scope), options.usdRatePpm);
    checks.push({
      name: 'agent_costs_not_ahead',
      ok: balances['6400']! <= expected,
      detail: `books ${balances['6400']}, cost count ${expected}`,
    });
  }
  return checks;
}
