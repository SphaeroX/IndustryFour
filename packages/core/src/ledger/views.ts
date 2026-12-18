import type { JournalEntryKind, LedgerAccountKind } from './ledger.ts';

/** Views of the ledger and the simulated bank for the UI (Task_18). Amounts in cent. */

export interface JournalLineView {
  account: string;
  debitMinor: number;
  creditMinor: number;
}

export interface JournalEntryView {
  id: string;
  seq: number;
  kind: JournalEntryKind;
  bookedAt: string;
  text: string;
  reversesId: string | null;
  /** Id of the reversal that cancels this entry, if any. */
  reversedBy: string | null;
  lines: JournalLineView[];
  /** Task_26: the order of a customer this invoice or payment belongs to. */
  salesOrderId?: string;
}

export interface AccountBalanceView {
  code: string;
  kind: LedgerAccountKind;
  name: { de: string; en: string };
  /** Debit minus credit. */
  balanceMinor: number;
}

export interface OpenItemView {
  id: string;
  side: 'receivable' | 'payable';
  account: string;
  counterparty: string;
  reference: string;
  amountMinor: number;
  remainderMinor: number;
  currency: string;
  createdAt: string;
}

export interface LedgerCheckView {
  name: string;
  ok: boolean;
  detail: string;
}

export type LedgerView =
  | { available: false }
  | {
      available: true;
      currency: string;
      bankBalanceMinor: number | null;
      accounts: AccountBalanceView[];
      entries: JournalEntryView[];
      openItems: OpenItemView[];
      checks: LedgerCheckView[];
      /** The viewer may reverse entries without bank movement. */
      mayCorrect: boolean;
    };

export interface BankTransactionView {
  id: string;
  seq: number;
  bookedAt: string;
  kind: 'opening' | 'transfer' | 'payroll' | 'incoming' | 'fee' | 'direct_debit';
  status: 'executed' | 'rejected';
  /** Signed: incoming positive, outgoing negative; 0 for a rejected order. */
  amountMinor: number;
  requestedMinor: number;
  balanceAfterMinor: number;
  counterparty: string;
  purpose: string;
}

export type BankStatementView =
  | { available: false }
  | {
      available: true;
      accountNumber: string;
      currency: string;
      balanceMinor: number;
      transactions: BankTransactionView[];
    };

/** Balance tile of the control room: now and at the end of the previous simulated day. */
export interface BankBalanceTileView {
  balanceMinor: number;
  currency: string;
  /** Balance at the end of the previous day of the run; null on the first day. */
  previousDayMinor: number | null;
}
