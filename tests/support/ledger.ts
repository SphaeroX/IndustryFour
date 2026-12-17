import { expect } from 'vitest';
import { withTenant, type Database } from '../../apps/server/src/db/database.ts';
import { ledgerChecks, type LedgerCheck } from '../../apps/server/src/ledger/ledger-repository.ts';

/**
 * Task_18: the checks of the books that hold after every run of the simulation
 * (docs/research/Task_18-hauptbuch-bank.md, section 6): every entry balances,
 * all balances add up to zero, the bank account in the books equals the bank,
 * the bank never goes below zero, open items lie between zero and their amount
 * and add up to their accounts; with `usdRatePpm` the agent costs in the books
 * never exceed the converted cost count. Call it at the end of every simulation
 * test (docs/testing.md).
 */
export async function expectBooksBalanced(
  db: Database,
  tenantId: string,
  options: { usdRatePpm?: number } = {},
): Promise<LedgerCheck[]> {
  const checks = await withTenant(db, tenantId, (scope) => ledgerChecks(scope, options));
  expect(checks.filter((check) => !check.ok)).toEqual([]);
  return checks;
}
