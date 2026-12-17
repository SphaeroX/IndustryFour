import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { BankConnector, BankOrderResult } from '@industryfour/core';
import type { TenantScope } from '../../db/database.ts';
import { simBankAccounts, simBankTransactions } from '../../db/schema.ts';

/**
 * The simulated bank (Task_18, docs/research/Task_18-hauptbuch-bank.md, section 4):
 * part of the outside world, written only from the actions that book (same
 * transaction as the booking, so bank and ledger never part). One account per
 * company; it carries out an order only if the balance covers it, never goes
 * below zero and runs an order with the same key only once.
 */

type Movement = {
  id: string;
  status: 'executed' | 'rejected';
  balance_after: string;
};

/** Locks the account (one order at a time) and gives the balance; null: no account. */
async function lockedBalance(scope: TenantScope): Promise<number | null> {
  const account = await scope.tx.execute<{ tenant_id: string }>(
    sql`select tenant_id from sim_bank_accounts where tenant_id = ${scope.tenantId} for update`,
  );
  if (!account.rows[0]) return null;
  return currentBalance(scope);
}

async function currentBalance(scope: TenantScope): Promise<number> {
  const last = await scope.tx.execute<{ balance_after: string }>(
    sql`select balance_after from sim_bank_transactions
        where tenant_id = ${scope.tenantId} order by seq desc limit 1`,
  );
  return Number(last.rows[0]?.balance_after ?? 0);
}

async function executedWith(scope: TenantScope, key: string): Promise<Movement | null> {
  const rows = await scope.tx.execute<Movement>(
    sql`select id, status, balance_after from sim_bank_transactions
        where tenant_id = ${scope.tenantId} and idempotency_key = ${key}`,
  );
  return rows.rows[0] ?? null;
}

async function transferFee(scope: TenantScope): Promise<number> {
  const rows = await scope.tx.execute<{ fee: string }>(
    sql`select transfer_fee_minor as fee from sim_bank_accounts where tenant_id = ${scope.tenantId}`,
  );
  return Number(rows.rows[0]?.fee ?? 0);
}

async function feeOf(scope: TenantScope, id: string): Promise<number> {
  const rows = await scope.tx.execute<{ requested_minor: string }>(
    sql`select requested_minor from sim_bank_transactions
        where tenant_id = ${scope.tenantId} and id = ${id}`,
  );
  return Number(rows.rows[0]?.requested_minor ?? 0);
}

/** A rejected order keeps its key free for a later attempt (it moved nothing). */
const rejectedKey = (key: string, id: string) => `${key.slice(0, 150)}#rejected:${id}`;

export const simulatedBank: BankConnector<TenantScope> = {
  kind: 'bank',
  variant: 'simulated',

  async open(scope, { capitalMinor, currency, transferFeeMinor, at }) {
    const existing = await lockedBalance(scope);
    if (existing !== null) return { opened: false, balanceMinor: existing };
    await scope.tx.insert(simBankAccounts).values({
      tenantId: scope.tenantId,
      accountNumber: `SIM-${scope.tenantId.slice(0, 8).toUpperCase()}`,
      currency,
      transferFeeMinor,
      openedAt: at,
    });
    if (capitalMinor > 0) {
      await scope.tx.insert(simBankTransactions).values({
        id: randomUUID(),
        tenantId: scope.tenantId,
        bookedAt: at,
        kind: 'opening',
        status: 'executed',
        amountMinor: capitalMinor,
        requestedMinor: capitalMinor,
        balanceAfter: capitalMinor,
        counterparty: 'Startkapital',
        purpose: 'Startkapital laut Szenario',
        idempotencyKey: 'opening',
      });
    }
    return { opened: true, balanceMinor: capitalMinor };
  },

  async pay(scope, order, at): Promise<BankOrderResult> {
    const balance = await lockedBalance(scope);
    if (balance === null) throw new Error('the company has no bank account yet');
    const done = await executedWith(scope, order.idempotencyKey);
    if (done) {
      const fee = await executedWith(scope, `${order.idempotencyKey}:fee`);
      const last = fee ?? done;
      return {
        status: 'executed',
        transactionId: done.id,
        balanceAfterMinor: Number(last.balance_after),
        feeMinor: fee ? await feeOf(scope, fee.id) : 0,
        repeated: true,
      };
    }
    // A transfer to a supplier costs the fee of the account; the cover includes it.
    const feeMinor = order.kind === 'transfer' ? await transferFee(scope) : 0;
    const id = randomUUID();
    const covered = order.amountMinor + feeMinor <= balance;
    const afterOrder = covered ? balance - order.amountMinor : balance;
    await scope.tx.insert(simBankTransactions).values({
      id,
      tenantId: scope.tenantId,
      bookedAt: at,
      kind: order.kind,
      status: covered ? 'executed' : 'rejected',
      amountMinor: covered ? -order.amountMinor : 0,
      requestedMinor: order.amountMinor,
      balanceAfter: afterOrder,
      counterparty: order.counterparty,
      purpose: order.purpose,
      idempotencyKey: covered ? order.idempotencyKey : rejectedKey(order.idempotencyKey, id),
    });
    if (!covered) {
      return {
        status: 'rejected',
        reason: 'insufficient_funds',
        transactionId: id,
        balanceMinor: balance,
        repeated: false,
      };
    }
    if (feeMinor > 0) {
      await scope.tx.insert(simBankTransactions).values({
        id: randomUUID(),
        tenantId: scope.tenantId,
        bookedAt: at,
        kind: 'fee',
        status: 'executed',
        amountMinor: -feeMinor,
        requestedMinor: feeMinor,
        balanceAfter: afterOrder - feeMinor,
        counterparty: 'Simulierte Bank',
        purpose: `Überweisungsgebühr: ${order.purpose}`.slice(0, 300),
        idempotencyKey: `${order.idempotencyKey}:fee`,
      });
    }
    return {
      status: 'executed',
      transactionId: id,
      balanceAfterMinor: afterOrder - feeMinor,
      feeMinor,
      repeated: false,
    };
  },

  async receive(scope, input, at) {
    const balance = await lockedBalance(scope);
    if (balance === null) throw new Error('the company has no bank account yet');
    const done = await executedWith(scope, input.idempotencyKey);
    if (done) {
      return {
        transactionId: done.id,
        balanceAfterMinor: Number(done.balance_after),
        repeated: true,
      };
    }
    const id = randomUUID();
    await scope.tx.insert(simBankTransactions).values({
      id,
      tenantId: scope.tenantId,
      bookedAt: at,
      kind: 'incoming',
      status: 'executed',
      amountMinor: input.amountMinor,
      requestedMinor: input.amountMinor,
      balanceAfter: balance + input.amountMinor,
      counterparty: input.counterparty,
      purpose: input.purpose,
      idempotencyKey: input.idempotencyKey,
    });
    return { transactionId: id, balanceAfterMinor: balance + input.amountMinor, repeated: false };
  },

  async balance(scope) {
    const account = await scope.tx.execute<{ tenant_id: string }>(
      sql`select tenant_id from sim_bank_accounts where tenant_id = ${scope.tenantId}`,
    );
    return account.rows[0] ? currentBalance(scope) : null;
  },
};
