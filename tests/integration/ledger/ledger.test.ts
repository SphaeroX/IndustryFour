import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  agentCostsMinor,
  manualClock,
  type ActorView,
  type ApprovalDetailView,
  type BankStatementView,
  type LedgerView,
  type SessionView,
  type SimulationView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import { simulatedBank } from '../../../apps/server/src/bank/actions/simulated-bank.ts';
import { createConnectorRegistry } from '../../../apps/server/src/connectors/connector-registry.ts';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import {
  accountBalances,
  agentCostMicros,
  openItemsOf,
} from '../../../apps/server/src/ledger/ledger-repository.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import {
  BOOKINGS,
  PART_PAYMENT,
  PART_RECEIPT,
  SCREWS_PAYROLL_MINOR,
} from '../../fixtures/ledger/bookings.ts';
import { createTestApp, sessionCookieOf, tenantInput, TEST_PASSWORD } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { expectBooksBalanced } from '../../support/ledger.ts';

// Unter der Last der Gesamt-Suite brauchen diese Abläufe länger als die üblichen 5 Sekunden.
vi.setConfig({ testTimeout: 30_000 });

// Task_18: ledger and simulated bank (docs/research/Task_18-hauptbuch-bank.md).
// The expected journal lines come from the hand-written oracle in
// tests/fixtures/ledger, not from the implementation.

const clock = manualClock('2026-12-17T08:00:00.000Z');
const CAPITAL = 5_000_000;
const ACCOUNT_FEE = 900;
const TRANSFER_FEE = 30;

let app: App;
let database: DatabaseHandle;
let scenariosDir: string;
const testModel = createTestModel();
beforeAll(async () => {
  // A copy of the scenario that starts two hours before a new month.
  scenariosDir = mkdtempSync(join(tmpdir(), 'ledger-scenarios-'));
  const screws = JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ) as Record<string, unknown>;
  delete screws.$schema;
  writeFileSync(join(scenariosDir, 'schraubenhersteller.json'), JSON.stringify(screws));
  writeFileSync(
    join(scenariosDir, 'monatsende.json'),
    JSON.stringify({
      ...screws,
      code: 'monatsende',
      start: { at: '2027-01-31T22:00:00+01:00', timeZone: 'Europe/Berlin' },
    }),
  );
  app = await createTestApp({
    clock,
    scenariosDir,
    modelConnectors: {
      claude: createTestModel({
        kind: 'claude',
        status: { available: false, reason: 'missing_key' },
      }),
      local: createTestModel({
        kind: 'local',
        status: { available: false, reason: 'missing_url' },
      }),
      test: testModel,
    },
  });
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
  rmSync(scenariosDir, { recursive: true, force: true });
});

/** The catalog of the server, with the simulated bank (to run system actions in tests). */
const catalog = buildActionCatalog({
  clock,
  authorize: rightsAuthorizer,
  connectors: createConnectorRegistry({ simulated: { bank: simulatedBank } }),
});
const system = { actor: { kind: 'system' as const } };

async function call<T>(
  method: 'GET' | 'POST',
  cookie: string | null,
  url: string,
  payload?: object,
) {
  const response = await app.inject({ method, url, headers: cookie ? { cookie } : {}, payload });
  return { status: response.statusCode, body: response.json<T>() };
}
const get = <T>(cookie: string | null, url: string) => call<T>('GET', cookie, url);
const post = <T>(cookie: string | null, url: string, payload: object = {}) =>
  call<T>('POST', cookie, url, payload);

interface Firm {
  cookie: string;
  session: SessionView;
  tenantId: string;
  ceoId: string;
}

async function fromScenario(scenario = 'schraubenhersteller', extra: object = {}): Promise<Firm> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: tenantInput({ scenario, ...extra }),
  });
  expect(response.statusCode, response.body).toBe(201);
  const session = response.json<SessionView>();
  return {
    cookie: sessionCookieOf(response.headers['set-cookie']),
    session,
    tenantId: session.tenant.id,
    ceoId: session.actor.id,
  };
}

const step = async (firm: Firm, times = 1) => {
  for (let i = 0; i < times; i++) {
    expect((await app.simulation.step(firm.tenantId)).status).toBe('stepped');
  }
};
const runSystem = (firm: Firm, name: string, input: object) =>
  catalog.run(database.db, firm.tenantId, system, name, input);
const runAs = (firm: Firm, actorId: string, name: string, input: object) =>
  catalog.run(database.db, firm.tenantId, { actor: { kind: 'human', id: actorId } }, name, input);
const balances = (firm: Firm) =>
  withTenant(database.db, firm.tenantId, (scope) => accountBalances(scope));
const items = (firm: Firm) => withTenant(database.db, firm.tenantId, (scope) => openItemsOf(scope));

/** Journal lines of the entries of a kind (oldest first), as the oracle writes them. */
async function linesOf(firm: Firm, kind: string) {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{
      entry_id: string;
      account: string;
      debit_minor: string;
      credit_minor: string;
    }>(
      `select l.entry_id, l.account, l.debit_minor, l.credit_minor
       from journal_lines l join journal_entries e on e.id = l.entry_id
       where e.tenant_id = $1 and e.kind = $2 order by e.seq, l.line_no`,
      [firm.tenantId, kind],
    );
    const byEntry = new Map<
      string,
      { account: string; debitMinor: number; creditMinor: number }[]
    >();
    for (const row of rows.rows) {
      byEntry.set(row.entry_id, [
        ...(byEntry.get(row.entry_id) ?? []),
        {
          account: row.account,
          debitMinor: Number(row.debit_minor),
          creditMinor: Number(row.credit_minor),
        },
      ]);
    }
    return [...byEntry.values()];
  });
}
const oracle = (id: string) => BOOKINGS.find((booking) => booking.id === id)!.lines;

async function bankRows(firm: Firm) {
  return withOwnerConnection(async (client) =>
    (
      await client.query<{
        kind: string;
        status: string;
        amount_minor: string;
        balance_after: string;
      }>(
        `select kind, status, amount_minor, balance_after from sim_bank_transactions
         where tenant_id = $1 order by seq`,
        [firm.tenantId],
      )
    ).rows.map((row) => ({
      kind: row.kind,
      status: row.status,
      amountMinor: Number(row.amount_minor),
      balanceAfter: Number(row.balance_after),
    })),
  );
}

async function invoice(
  firm: Firm,
  side: 'payable' | 'receivable',
  amountMinor: number,
  reference: string,
) {
  const outcome = await runSystem(firm, 'ledger.record_invoice', {
    side,
    counterparty: side === 'payable' ? 'Stahl Nord GmbH' : 'Maschinenbau Süd AG',
    reference,
    amountMinor,
  });
  expect(outcome.status, JSON.stringify(outcome)).toBe('done');
  return (outcome as { result: { openItemId: string } }).result.openItemId;
}

const payment = (openItemId: string, amountMinor: number) => ({
  openItemId,
  amountMinor,
  currency: 'EUR',
  counterparty: 'Stahl Nord GmbH',
  purpose: 'Stahldraht',
});

describe('the first step of the bank', () => {
  it('opens the account with the start capital, pays the salaries of the month and the fee', async () => {
    const firm = await fromScenario();
    await step(firm);
    expect(await linesOf(firm, 'opening')).toEqual([oracle('T-01')]);
    expect(await linesOf(firm, 'payroll')).toEqual([oracle('T-05a')]);
    expect(await linesOf(firm, 'payroll_payment')).toEqual([oracle('T-05b')]);
    expect(await linesOf(firm, 'bank_fee')).toEqual([
      [
        { account: '6300', debitMinor: ACCOUNT_FEE, creditMinor: 0 },
        { account: '1000', debitMinor: 0, creditMinor: ACCOUNT_FEE },
      ],
    ]);
    const expected = CAPITAL - SCREWS_PAYROLL_MINOR - ACCOUNT_FEE;
    expect((await balances(firm))['1000']).toBe(expected);
    expect((await bankRows(firm)).at(-1)!.balanceAfter).toBe(expected);
    await expectBooksBalanced(database.db, firm.tenantId, { usdRatePpm: 1_000_000 });

    // The tile "Kontostand" of the control room shows the bank; the first day has no day before.
    const view = (await get<SimulationView>(firm.cookie, '/api/simulation')).body;
    expect(view.simulated && view.bank).toEqual({
      balanceMinor: expected,
      currency: 'EUR',
      previousDayMinor: null,
    });
  });

  it('a step repeated by hand books nothing twice (payroll, fee, opening)', async () => {
    const firm = await fromScenario();
    await step(firm);
    const before = await bankRows(firm);
    const period = '2027-01';
    expect(
      await runSystem(firm, 'bank.open', {
        capitalMinor: CAPITAL,
        currency: 'EUR',
        transferFeeMinor: 0,
      }),
    ).toEqual({ status: 'denied', reason: 'already_open' });
    expect(
      await runSystem(firm, 'payroll.book', {
        period,
        amountMinor: SCREWS_PAYROLL_MINOR,
        positions: 6,
      }),
    ).toEqual({ status: 'denied', reason: 'already_booked' });
    expect(await runSystem(firm, 'payroll.pay', {})).toEqual({
      status: 'denied',
      reason: 'nothing_due',
    });
    expect(await runSystem(firm, 'bank.charge_fee', { period, amountMinor: ACCOUNT_FEE })).toEqual({
      status: 'denied',
      reason: 'nothing_due',
    });
    await step(firm, 3);
    expect(await bankRows(firm)).toEqual(before);
    expect(await linesOf(firm, 'payroll')).toHaveLength(1);
    await expectBooksBalanced(database.db, firm.tenantId);
  });
});

describe('payroll once per simulated month', () => {
  it('books the sum of the scenario in each month, once, also when triggered twice', async () => {
    const firm = await fromScenario('monatsende');
    await step(firm); // 31.01. 23:00: January
    expect(await linesOf(firm, 'payroll')).toHaveLength(1);
    await step(firm); // 01.02. 00:00: February
    expect(await linesOf(firm, 'payroll')).toEqual([oracle('T-05a'), oracle('T-05a')]);
    expect(
      await runSystem(firm, 'payroll.book', {
        period: '2027-02',
        amountMinor: SCREWS_PAYROLL_MINOR,
        positions: 6,
      }),
    ).toEqual({ status: 'denied', reason: 'already_booked' });
    await step(firm, 2);
    expect(await linesOf(firm, 'payroll')).toHaveLength(2);
    expect(await linesOf(firm, 'payroll_payment')).toHaveLength(2);
    expect((await balances(firm))['1000']).toBe(
      CAPITAL - 2 * SCREWS_PAYROLL_MINOR - 2 * ACCOUNT_FEE,
    );
    await expectBooksBalanced(database.db, firm.tenantId);
  });

  it('without cover the salaries stay open and are paid once money comes in', async () => {
    const firm = await fromScenario('monatsende', {});
    await step(firm);
    // Spend almost everything: a supplier invoice paid by the top.
    const big = await invoice(firm, 'payable', 3_000_000, 'R-GROSS');
    const paid = await runAs(firm, firm.ceoId, 'payment.execute', {
      ...payment(big, 3_000_000),
    });
    expect(paid.status, JSON.stringify(paid)).toBe('done');
    await step(firm); // February: 18.500 € due, about 1.491 € left
    const open = (await items(firm)).filter(
      (item) => item.account === '3100' && item.remainderMinor > 0,
    );
    expect(open).toHaveLength(1);
    expect((await eventsOf(firm.tenantId)).map((event) => event.name)).toContain(
      'bank.order_rejected',
    );
    await expectBooksBalanced(database.db, firm.tenantId);
    // A customer pays: the next step pays the salaries.
    const sale = await invoice(firm, 'receivable', 2_000_000, 'A-1');
    expect(
      (
        await runSystem(firm, 'payment.receive', {
          openItemId: sale,
          amountMinor: 2_000_000,
          idempotencyKey: 'k1',
        })
      ).status,
    ).toBe('done');
    await step(firm);
    expect(
      (await items(firm)).filter((item) => item.account === '3100' && item.remainderMinor > 0),
    ).toEqual([]);
    await expectBooksBalanced(database.db, firm.tenantId);
  });
});

describe('invoices, open items and payments', () => {
  it('a purchase invoice and a part payment book the lines of the oracle and leave the rest open', async () => {
    const firm = await fromScenario();
    await step(firm);
    const id = await invoice(firm, 'payable', PART_PAYMENT.invoice, 'R-1');
    expect(await linesOf(firm, 'purchase_invoice')).toEqual([oracle('T-02')]);
    const bankBefore = (await balances(firm))['1000']!;
    const reply = await post<{
      payment: { status: string; remainderMinor: number; feeMinor: number };
    }>(firm.cookie, '/api/payments', payment(id, PART_PAYMENT.paid));
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    expect(reply.body.payment).toMatchObject({
      status: 'executed',
      feeMinor: TRANSFER_FEE,
      remainderMinor: PART_PAYMENT.remainder,
    });
    expect(await linesOf(firm, 'payment_out')).toEqual([oracle('T-03a')]);
    expect((await linesOf(firm, 'bank_fee')).at(-1)).toEqual(oracle('T-03b'));
    expect((await items(firm)).find((item) => item.id === id)!.remainderMinor).toBe(
      PART_PAYMENT.remainder,
    );
    expect((await balances(firm))['1000']).toBe(bankBefore - PART_PAYMENT.paid - TRANSFER_FEE);
    // More than the rest is refused.
    const tooMuch = await post<{ fields: object }>(
      firm.cookie,
      '/api/payments',
      payment(id, PART_PAYMENT.remainder + 1),
    );
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.fields).toEqual({ amountMinor: 'exceeds_remainder' });
    await expectBooksBalanced(database.db, firm.tenantId);
  });

  it('a sales invoice and a part receipt leave the rest of the receivable open', async () => {
    const firm = await fromScenario();
    await step(firm);
    const id = await invoice(firm, 'receivable', PART_RECEIPT.invoice, 'A-7');
    expect(await linesOf(firm, 'sales_invoice')).toEqual([oracle('T-04a')]);
    const received = await runSystem(firm, 'payment.receive', {
      openItemId: id,
      amountMinor: PART_RECEIPT.paid,
      idempotencyKey: 'eingang-1',
    });
    expect(received.status, JSON.stringify(received)).toBe('done');
    expect(await linesOf(firm, 'payment_in')).toEqual([oracle('T-04b')]);
    expect((await items(firm)).find((item) => item.id === id)!.remainderMinor).toBe(
      PART_RECEIPT.remainder,
    );
    // The same receipt twice is refused.
    expect(
      await runSystem(firm, 'payment.receive', {
        openItemId: id,
        amountMinor: 1,
        idempotencyKey: 'eingang-1',
      }),
    ).toEqual({ status: 'denied', reason: 'already_received' });
    await expectBooksBalanced(database.db, firm.tenantId);
  });

  it('a transfer without cover is refused with an event; nothing is booked', async () => {
    const firm = await fromScenario();
    await step(firm);
    const id = await invoice(firm, 'payable', 9_000_000, 'R-TEUER');
    const before = await balances(firm);
    const outcome = await runAs(firm, firm.ceoId, 'payment.execute', payment(id, 9_000_000));
    expect(outcome).toMatchObject({
      status: 'done',
      result: { status: 'rejected', reason: 'insufficient_funds' },
    });
    expect(await balances(firm)).toEqual(before);
    expect(await linesOf(firm, 'payment_out')).toEqual([]);
    const rejected = (await eventsOf(firm.tenantId)).find(
      (event) => event.name === 'payment.rejected',
    );
    expect(rejected?.payload).toMatchObject({ openItemId: id, amountMinor: 9_000_000 });
    expect((await bankRows(firm)).at(-1)).toMatchObject({
      kind: 'transfer',
      status: 'rejected',
      amountMinor: 0,
    });
    // The amount and the fee must both be covered.
    const exact = await invoice(firm, 'payable', before['1000']!, 'R-GENAU');
    const edge = await runAs(firm, firm.ceoId, 'payment.execute', payment(exact, before['1000']!));
    expect(edge).toMatchObject({ result: { status: 'rejected' } });
    await expectBooksBalanced(database.db, firm.tenantId);
  });
});

describe('a payment needs a human decision', () => {
  async function withAccountant(firm: Firm) {
    const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Bea Buchhaltung',
      roleTitle: 'Buchhaltung',
      supervisorId: firm.ceoId,
      orgUnitId: firm.session.actor.orgUnitId ?? undefined,
      password: TEST_PASSWORD,
      roleTemplate: 'accounting',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: reply.body.actor.email, password: TEST_PASSWORD },
    });
    return { actor: reply.body.actor, cookie: sessionCookieOf(login.headers['set-cookie']) };
  }

  it('without approval it is only filed; once approved it runs exactly once', async () => {
    const firm = await fromScenario();
    await step(firm);
    const bea = await withAccountant(firm);
    const id = await invoice(firm, 'payable', 40_000, 'R-9');
    const filed = await post<{ approval: ApprovalDetailView }>(
      bea.cookie,
      '/api/payments',
      payment(id, 40_000),
    );
    expect(filed.status, JSON.stringify(filed.body)).toBe(202);
    expect(await linesOf(firm, 'payment_out')).toEqual([]);
    const approval = filed.body.approval;
    const decide = () =>
      post<ApprovalDetailView>(firm.cookie, `/api/approvals/${approval.id}/approve`, {
        checksum: approval.checksum,
      });
    expect((await decide()).status).toBe(200);
    expect((await decide()).status).not.toBe(200);
    expect(await linesOf(firm, 'payment_out')).toEqual([
      [
        { account: '3000', debitMinor: 40_000, creditMinor: 0 },
        { account: '1000', debitMinor: 0, creditMinor: 40_000 },
      ],
    ]);
    const transfers = (await bankRows(firm)).filter((row) => row.kind === 'transfer');
    expect(transfers).toHaveLength(1);
    expect(
      (await eventsOf(firm.tenantId)).filter((event) => event.name === 'payment.executed'),
    ).toHaveLength(1);
    await expectBooksBalanced(database.db, firm.tenantId);
  });

  it('the bank carries out an order with the same key only once', async () => {
    const firm = await fromScenario();
    await step(firm);
    const order = {
      kind: 'direct_debit' as const,
      amountMinor: 1_000,
      counterparty: 'X',
      purpose: 'Probe',
      idempotencyKey: 'probe-1',
    };
    const at = new Date('2027-01-04T08:00:00.000Z');
    const first = await withTenant(database.db, firm.tenantId, (scope) =>
      simulatedBank.pay(scope, order, at),
    );
    const second = await withTenant(database.db, firm.tenantId, (scope) =>
      simulatedBank.pay(scope, order, at),
    );
    expect(first).toMatchObject({ status: 'executed', repeated: false });
    expect(second).toMatchObject({
      status: 'executed',
      repeated: true,
      transactionId: (first as { transactionId: string }).transactionId,
    });
  });
});

describe('the books cannot be changed', () => {
  it('refuses to change or delete an entry; a reversal cancels it', async () => {
    const firm = await fromScenario();
    await step(firm);
    for (const statement of [
      'update journal_lines set debit_minor = debit_minor + 1 where tenant_id = $1',
      'delete from journal_lines where tenant_id = $1',
      'update journal_entries set text = $$x$$ where tenant_id = $1',
      'delete from sim_bank_transactions where tenant_id = $1',
    ]) {
      await expect(
        withTenant(database.db, firm.tenantId, (scope) =>
          scope.tx.execute(statement.replace('$1', `'${firm.tenantId}'`) as never),
        ),
        statement,
      ).rejects.toThrow();
    }
    const id = await invoice(firm, 'payable', 120_000, 'R-FALSCH');
    const before = await balances(firm);
    const [entry] = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select id from journal_entries where tenant_id = $1 and kind = 'purchase_invoice'`,
            [firm.tenantId],
          )
        ).rows,
    );
    const reversed = await post<LedgerView>(
      firm.cookie,
      `/api/ledger/entries/${entry!.id}/reverse`,
      {
        reason: 'Doppelt erfasst',
      },
    );
    expect(reversed.status, JSON.stringify(reversed.body)).toBe(201);
    const after = await balances(firm);
    expect(after['5000']).toBe(before['5000']! - 120_000);
    expect(after['3000']).toBe(before['3000']! + 120_000);
    expect((await items(firm)).find((item) => item.id === id)!.remainderMinor).toBe(0);
    // The old entry stays; a second reversal and a reversal of a payment are refused.
    expect(await linesOf(firm, 'purchase_invoice')).toEqual([oracle('T-02')]);
    expect(
      (await post(firm.cookie, `/api/ledger/entries/${entry!.id}/reverse`, { reason: 'x' })).status,
    ).toBe(403);
    const [paidEntry] = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select id from journal_entries where tenant_id = $1 and kind = 'payroll_payment'`,
            [firm.tenantId],
          )
        ).rows,
    );
    expect(
      await runAs(firm, firm.ceoId, 'ledger.reverse', { entryId: paidEntry!.id, reason: 'x' }),
    ).toEqual({ status: 'denied', reason: 'has_bank_movement' });
    await expectBooksBalanced(database.db, firm.tenantId);
  });
});

describe('agent costs in the books', () => {
  it('appear as cost type and match the cost count after the collection', async () => {
    const firm = await fromScenario();
    await step(firm);
    // A priced call of the test model: 1 000 000 input tokens at 1 USD per million.
    const settings = await post(firm.cookie, '/api/model-settings', {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'confidential',
    });
    expect(settings.status, JSON.stringify(settings.body)).toBe(200);
    const price = await post(firm.cookie, '/api/model-prices', {
      connector: 'test',
      model: 'test',
      input: '1',
      output: '1',
      checkedOn: '2026-12-16',
    });
    expect(price.status, JSON.stringify(price.body)).toBe(201);
    testModel.script({ text: 'teuer', usage: [1_000_000, 0] });
    const spent = await app.models.call(firm.tenantId, {
      purpose: 'work',
      caller: { kind: 'human', id: firm.ceoId },
      reason: { code: 'test.call' },
      instructions: { type: 'text', text: 'Answer briefly.', dataClass: 'internal' },
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'Hallo', dataClass: 'internal' }] },
      ],
      maxOutputTokens: 100,
    });
    expect(spent.status).toBe('completed');
    const micros = await withTenant(database.db, firm.tenantId, (scope) => agentCostMicros(scope));
    expect(micros).toBeGreaterThan(0);
    // Not yet collected: the books lag behind, never ahead.
    expect((await balances(firm))['6400']).toBe(0);
    await expectBooksBalanced(database.db, firm.tenantId, { usdRatePpm: 1_000_000 });
    // The bank phase of the next step collects them as a direct debit.
    await step(firm);
    const expected = agentCostsMinor(micros, 1_000_000);
    expect(expected).toBeGreaterThan(0);
    expect((await balances(firm))['6400']).toBe(expected);
    expect(await linesOf(firm, 'agent_costs')).toEqual([
      [
        { account: '6400', debitMinor: expected, creditMinor: 0 },
        { account: '1000', debitMinor: 0, creditMinor: expected },
      ],
    ]);
    await expectBooksBalanced(database.db, firm.tenantId, { usdRatePpm: 1_000_000 });
    // Nothing more to collect: refused, nothing booked.
    expect(await runSystem(firm, 'agent_costs.collect', { usdRatePpm: 1_000_000 })).toEqual({
      status: 'denied',
      reason: 'nothing_due',
    });
  });
});

describe('repeatable', () => {
  it('the same seed gives exactly the same history of the balance', async () => {
    const history = async () => {
      const firm = await fromScenario();
      await step(firm, 6);
      await expectBooksBalanced(database.db, firm.tenantId);
      return (await bankRows(firm)).map((row) => [
        row.kind,
        row.status,
        row.amountMinor,
        row.balanceAfter,
      ]);
    };
    const first = await history();
    expect(first.length).toBeGreaterThan(2);
    expect(await history()).toEqual(first);
    // Two companies with eight agents each since Task_24: 20 s (approved by the user, 18.12.2026).
  }, 20_000);
});

describe('access', () => {
  it('needs a session (401) and the permission to read the books (403)', async () => {
    for (const url of ['/api/ledger', '/api/bank/statement']) {
      expect((await get(null, url)).status, url).toBe(401);
    }
    expect((await post(null, '/api/payments', {})).status).toBe(401);
    expect(
      (await post(null, '/api/ledger/entries/00000000-0000-0000-0000-000000000000/reverse', {}))
        .status,
    ).toBe(401);
    const firm = await fromScenario();
    await step(firm);
    const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Max Meister',
      roleTitle: 'Meister',
      supervisorId: firm.ceoId,
      orgUnitId: firm.session.actor.orgUnitId ?? undefined,
      password: TEST_PASSWORD,
      roleTemplate: 'foreman',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: reply.body.actor.email, password: TEST_PASSWORD },
    });
    const max = sessionCookieOf(login.headers['set-cookie']);
    expect((await get(max, '/api/ledger')).status).toBe(403);
    expect((await get(max, '/api/bank/statement')).status).toBe(403);
    const view = (await get<SimulationView>(max, '/api/simulation')).body;
    expect(view.simulated && view.bank).toBeNull();
  });

  it('a second company sees only its own books and bank', async () => {
    const a = await fromScenario();
    const b = await fromScenario();
    await step(a);
    await invoice(a, 'payable', 1_000, 'NUR-A');
    const ledgerB = (await get<LedgerView>(b.cookie, '/api/ledger')).body;
    expect(ledgerB).toEqual({ available: false });
    expect((await get<BankStatementView>(b.cookie, '/api/bank/statement')).body).toEqual({
      available: false,
    });
    const seen = await withTenant(
      database.db,
      b.tenantId,
      async (scope) =>
        (
          await scope.tx.execute<{ n: string }>(
            `select (select count(*) from journal_entries) + (select count(*) from open_items)
          + (select count(*) from sim_bank_transactions) as n` as never,
          )
        ).rows[0]!.n,
    );
    expect(Number(seen)).toBe(0);
    const ledgerA = (await get<LedgerView>(a.cookie, '/api/ledger')).body;
    expect(ledgerA.available && ledgerA.openItems.map((item) => item.reference)).toContain('NUR-A');
    expect(ledgerA.available && ledgerA.checks.every((check) => check.ok)).toBe(true);
    const statement = (await get<BankStatementView>(a.cookie, '/api/bank/statement')).body;
    expect(statement.available && statement.transactions.at(-1)!.kind).toBe('opening');
  });
});
