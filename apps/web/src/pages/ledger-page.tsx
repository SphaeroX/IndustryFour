import { Banknote, RotateCcw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  formatMinorUnits,
  parseMoneyInput,
  type BankStatementView,
  type JournalEntryView,
  type LedgerView,
  type OpenItemView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { TextField } from '../components/fields.tsx';
import { SubmitButton } from '../components/submit-button.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { useDateFormats } from '../lib/use-dates.ts';
import { fieldErrorText } from './field-errors.ts';

/**
 * Ledger of a simulated company (Task_18, design addition for approval by the
 * coordinating session): what the simulation leaves out, the balances of the
 * accounts, the open items (a payable can be paid: class money, approval or
 * standing approval), the journal with reversals and the statement of the
 * simulated bank. Every figure comes from the books, none from a model.
 */

type Ready = { ledger: Extract<LedgerView, { available: true }>; statement: BankStatementView };
type Load =
  { status: 'loading' } | { status: 'error' } | { status: 'none' } | ({ status: 'ready' } & Ready);

function useMoney() {
  const { language } = useI18n();
  return (amountMinor: number, currency: string) =>
    formatMinorUnits(amountMinor, currency, language);
}

function centsText(cents: number, language: string): string {
  const separator = language.startsWith('de') ? ',' : '.';
  return `${Math.trunc(cents / 100)}${separator}${String(cents % 100).padStart(2, '0')}`;
}

function PayForm({
  item,
  onDone,
}: {
  item: OpenItemView;
  onDone: (message: { kind: 'info' | 'error'; title: string }) => void;
}) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const [amount, setAmount] = useState(centsText(item.remainderMinor, language));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const amountMinor = parseMoneyInput(amount);
    if (amountMinor === null || amountMinor < 1) {
      setError(t('field.error.invalid_format'));
      return;
    }
    setBusy(true);
    const result = await api.executePayment({
      openItemId: item.id,
      amountMinor,
      currency: item.currency,
      counterparty: item.counterparty,
      purpose: t('ledger.pay.purpose', { reference: item.reference }),
    });
    setBusy(false);
    if (!result.ok) {
      const field = result.error.fields?.amountMinor;
      setError(fieldErrorText(i18n, 'ledger', 'amountMinor', field) ?? t('ledger.pay.forbidden'));
      return;
    }
    if ('approval' in result.data) {
      onDone({ kind: 'info', title: t('ledger.pay.requested') });
    } else if (result.data.payment.status === 'rejected') {
      onDone({ kind: 'error', title: t('ledger.pay.rejected') });
    } else {
      onDone({ kind: 'info', title: t('ledger.pay.done') });
    }
  }
  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <TextField
        id={`pay-${item.id}`}
        label={t('ledger.pay.amount')}
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        error={error ?? undefined}
        inputMode="decimal"
        suffix={item.currency === 'EUR' ? '€' : item.currency}
      />
      <SubmitButton busy={busy} label={t('ledger.pay.submit')} busyLabel={t('ledger.pay.busy')} />
    </form>
  );
}

function OpenItems({
  ledger,
  onChanged,
}: {
  ledger: Ready['ledger'];
  onChanged: (message: { kind: 'info' | 'error'; title: string }) => void;
}) {
  const { t } = useI18n();
  const money = useMoney();
  const dates = useDateFormats();
  const [paying, setPaying] = useState<string | null>(null);
  const open = ledger.openItems.filter((item) => item.remainderMinor > 0);
  return (
    <section className="card" aria-labelledby="ledger-h-open">
      <h2 className="card-title" id="ledger-h-open">
        {t('ledger.open.title')}
      </h2>
      {open.length === 0 ? (
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          {t('ledger.open.empty')}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="ds-table">
            <thead>
              <tr>
                <th>{t('ledger.open.side')}</th>
                <th>{t('ledger.open.counterparty')}</th>
                <th>{t('ledger.open.reference')}</th>
                <th>{t('ledger.open.since')}</th>
                <th className="num">{t('ledger.open.amount')}</th>
                <th className="num">{t('ledger.open.remainder')}</th>
                <th>
                  <span className="sr-only">{t('ledger.open.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {open.map((item) => (
                <tr key={item.id}>
                  <td>{t(`ledger.side.${item.side}` as MessageKey)}</td>
                  <td>{item.counterparty}</td>
                  <td>{item.reference}</td>
                  <td>{dates.date(item.createdAt)}</td>
                  <td className="num">{money(item.amountMinor, item.currency)}</td>
                  <td className="num">{money(item.remainderMinor, item.currency)}</td>
                  <td>
                    {item.account === '3000' ? (
                      paying === item.id ? (
                        <PayForm
                          item={item}
                          onDone={(message) => {
                            setPaying(null);
                            onChanged(message);
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setPaying(item.id)}
                        >
                          <Banknote className="icon" aria-hidden="true" />
                          {t('ledger.pay.open')}
                        </button>
                      )
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Journal({
  ledger,
  onChanged,
}: {
  ledger: Ready['ledger'];
  onChanged: (message: { kind: 'info' | 'error'; title: string }) => void;
}) {
  const { t } = useI18n();
  const money = useMoney();
  const dates = useDateFormats();
  const reversible = (entry: JournalEntryView) =>
    ledger.mayCorrect &&
    entry.kind !== 'reversal' &&
    !entry.reversedBy &&
    !entry.lines.some((line) => line.account === '1000');
  async function reverse(entry: JournalEntryView) {
    const result = await api.reverseEntry(entry.id, t('ledger.journal.reverseReason'));
    onChanged(
      result.ok
        ? { kind: 'info', title: t('ledger.journal.reversed') }
        : { kind: 'error', title: t('ledger.journal.reverseFailed') },
    );
  }
  return (
    <section className="card" aria-labelledby="ledger-h-journal">
      <h2 className="card-title" id="ledger-h-journal">
        {t('ledger.journal.title')}
      </h2>
      <div className="table-wrap">
        <table className="ds-table">
          <thead>
            <tr>
              <th>{t('ledger.journal.no')}</th>
              <th>{t('ledger.journal.at')}</th>
              <th>{t('ledger.journal.text')}</th>
              <th>{t('ledger.journal.lines')}</th>
              <th className="num">{t('ledger.journal.amount')}</th>
              <th>
                <span className="sr-only">{t('ledger.open.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ledger.entries.map((entry) => (
              <tr key={entry.id}>
                <td className="num">{entry.seq}</td>
                <td>{dates.dateTime(entry.bookedAt)}</td>
                <td>
                  {entry.text}{' '}
                  {entry.reversedBy ? (
                    <span className="badge">{t('ledger.journal.isReversed')}</span>
                  ) : null}
                  {entry.salesOrderId ? (
                    <Link className="link" to={`/sales-orders/${entry.salesOrderId}`}>
                      {t('ledger.journal.salesOrder')}
                    </Link>
                  ) : null}
                </td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {entry.lines.map((line, index) => (
                    <div key={index}>
                      {line.debitMinor > 0
                        ? t('ledger.journal.debit', { account: line.account })
                        : t('ledger.journal.credit', { account: line.account })}
                    </div>
                  ))}
                </td>
                <td className="num">
                  {money(
                    entry.lines.reduce((sum, line) => sum + line.debitMinor, 0),
                    ledger.currency,
                  )}
                </td>
                <td>
                  {reversible(entry) ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void reverse(entry)}
                    >
                      <Undo2 className="icon" aria-hidden="true" />
                      {t('ledger.journal.reverse')}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Statement({ statement }: { statement: BankStatementView }) {
  const { t } = useI18n();
  const money = useMoney();
  const dates = useDateFormats();
  if (!statement.available) return null;
  return (
    <section className="card" aria-labelledby="ledger-h-statement">
      <h2 className="card-title" id="ledger-h-statement">
        {t('ledger.statement.title', { account: statement.accountNumber })}
      </h2>
      <div className="table-wrap">
        <table className="ds-table">
          <thead>
            <tr>
              <th>{t('ledger.journal.at')}</th>
              <th>{t('ledger.statement.counterparty')}</th>
              <th>{t('ledger.statement.purpose')}</th>
              <th className="num">{t('ledger.statement.amount')}</th>
              <th className="num">{t('ledger.statement.balance')}</th>
            </tr>
          </thead>
          <tbody>
            {statement.transactions.map((row) => (
              <tr key={row.id}>
                <td>{dates.dateTime(row.bookedAt)}</td>
                <td>{row.counterparty}</td>
                <td>
                  {row.purpose}{' '}
                  {row.status === 'rejected' ? (
                    <span className="badge badge-error">{t('ledger.statement.rejected')}</span>
                  ) : null}
                </td>
                <td className="num">
                  {row.status === 'rejected'
                    ? money(-row.requestedMinor, statement.currency)
                    : money(row.amountMinor, statement.currency)}
                </td>
                <td className="num">{money(row.balanceAfterMinor, statement.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function LedgerPage() {
  const { t, language } = useI18n();
  const money = useMoney();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; title: string } | null>(null);

  const reload = useCallback(async () => {
    const [ledger, statement] = await Promise.all([api.getLedger(), api.getBankStatement()]);
    if (!ledger.ok || !statement.ok) setLoad({ status: 'error' });
    else if (!ledger.data.available) setLoad({ status: 'none' });
    else setLoad({ status: 'ready', ledger: ledger.data, statement: statement.data });
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const changed = (next: { kind: 'info' | 'error'; title: string }) => {
    setMessage(next);
    void reload();
  };

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">{t('ledger.title')}</h1>
          <p className="page-sub">{t('ledger.sub')}</p>
        </div>
      </div>
      <Alert kind="info" title={t('ledger.simplified.title')} body={t('ledger.simplified.body')} />
      {message ? <Alert kind={message.kind} title={message.title} body="" /> : null}
      {load.status === 'loading' ? (
        <div className="card" aria-busy="true">
          <span className="skeleton" style={{ width: '50%', height: 16 }} />
          <span className="skeleton" style={{ width: '100%', height: 80 }} />
        </div>
      ) : load.status === 'error' ? (
        <Alert
          kind="error"
          title={t('ledger.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload(), icon: RotateCcw }}
        />
      ) : load.status === 'none' ? (
        <section className="card">
          <h2 className="card-title">{t('ledger.none.title')}</h2>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>
            {t('ledger.none.body')}
          </p>
        </section>
      ) : (
        <>
          <section className="card" aria-labelledby="ledger-h-accounts">
            <h2 className="card-title" id="ledger-h-accounts">
              {t('ledger.accounts.title')}
            </h2>
            <div className="table-wrap">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th>{t('ledger.accounts.code')}</th>
                    <th>{t('ledger.accounts.name')}</th>
                    <th className="num">{t('ledger.accounts.balance')}</th>
                  </tr>
                </thead>
                <tbody>
                  {load.ledger.accounts.map((account) => (
                    <tr key={account.code}>
                      <td className="num">{account.code}</td>
                      <td>{language.startsWith('de') ? account.name.de : account.name.en}</td>
                      <td className="num">{money(account.balanceMinor, load.ledger.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>
              {load.ledger.checks.every((check) => check.ok)
                ? t('ledger.checks.ok')
                : t('ledger.checks.failed', {
                    names: load.ledger.checks
                      .filter((check) => !check.ok)
                      .map((check) => check.name)
                      .join(', '),
                  })}
            </p>
          </section>
          <OpenItems ledger={load.ledger} onChanged={changed} />
          <Journal ledger={load.ledger} onChanged={changed} />
          <Statement statement={load.statement} />
        </>
      )}
    </>
  );
}
