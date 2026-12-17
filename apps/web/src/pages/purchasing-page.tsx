import { CircleCheck, PackageCheck, RotateCcw, ShoppingCart, TriangleAlert, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  formatMinorUnits,
  type PurchaseOrderView,
  type PurchasingView,
  type StockItemView,
  type SupplierInvoiceView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { SelectField, TextField } from '../components/fields.tsx';
import { SubmitButton } from '../components/submit-button.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { useDateFormats } from '../lib/use-dates.ts';
import { fieldErrorText } from './field-errors.ts';

/**
 * Purchasing of a simulated company (Task_19, design addition for approval by
 * the coordinating session): stock with reach and what is on order, the open
 * and past orders with goods receipt, the supplier invoices with their
 * three-way check (a flagged one waits for a human) and the suppliers from the
 * master data. Prices and dates come from the catalog, never from a model.
 */

type Ready = Extract<PurchasingView, { available: true }>;
type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'none' }
  | { status: 'ready'; view: Ready };
type Notice = { kind: 'info' | 'error'; title: string };
type Translate = ReturnType<typeof useI18n>['t'];

const DENIALS = [
  'supplier_failed',
  'price_changed',
  'order_not_open',
  'already_recorded',
  'not_open',
  'bank_details_changed',
  'unchanged',
] as const;

function deniedText(t: Translate, reason: string | undefined, fallback: MessageKey): string {
  return reason && (DENIALS as readonly string[]).includes(reason)
    ? t(`purchasing.denied.${reason}` as MessageKey)
    : t(fallback);
}

function OrderForm({
  item,
  view,
  onDone,
}: {
  item: StockItemView;
  view: Ready;
  onDone: (notice: Notice) => void;
}) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const offers = view.suppliers.filter(
    (supplier) =>
      supplier.status === 'active' && supplier.catalog.some((line) => line.itemId === item.id),
  );
  const [supplierId, setSupplierId] = useState(offers[0]?.id ?? '');
  const [quantity, setQuantity] = useState(
    String(Math.max(item.minQuantity * 2 - item.available, 1)),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (offers.length === 0) return <span className="muted">{t('purchasing.order.noSupplier')}</span>;
  async function submit(event: FormEvent) {
    event.preventDefault();
    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount < 1) {
      setError(t('field.error.invalid_format'));
      return;
    }
    setBusy(true);
    const result = await api.placePurchaseOrder({ supplierId, itemId: item.id, quantity: amount });
    setBusy(false);
    if (!result.ok) {
      const field = result.error.fields?.quantity;
      setError(
        fieldErrorText(i18n, 'purchasing', 'quantity', field) ??
          deniedText(t, result.error.reason, 'purchasing.order.forbidden'),
      );
      return;
    }
    onDone({
      kind: 'info',
      title:
        'approval' in result.data ? t('purchasing.order.requested') : t('purchasing.order.done'),
    });
  }
  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <SelectField
        id={`order-supplier-${item.id}`}
        label={t('purchasing.order.supplier')}
        value={supplierId}
        onChange={(event) => setSupplierId(event.target.value)}
      >
        {offers.map((supplier) => {
          const line = supplier.catalog.find((entry) => entry.itemId === item.id)!;
          return (
            <option key={supplier.id} value={supplier.id}>
              {t('purchasing.order.offer', {
                supplier: supplier.name,
                price: formatMinorUnits(line.priceMinor, line.currency, language),
                days: String(supplier.leadTimeDays),
              })}
            </option>
          );
        })}
      </SelectField>
      <TextField
        id={`order-quantity-${item.id}`}
        label={t('purchasing.order.quantity')}
        value={quantity}
        onChange={(event) => setQuantity(event.target.value)}
        error={error ?? undefined}
        inputMode="numeric"
        suffix={item.unit}
      />
      <SubmitButton
        busy={busy}
        label={t('purchasing.order.submit')}
        busyLabel={t('purchasing.order.busy')}
      />
    </form>
  );
}

function ReachBadge({ item }: { item: StockItemView }) {
  const { t } = useI18n();
  if (item.belowMinimum)
    return (
      <span className="badge badge-warning">
        <TriangleAlert className="icon" aria-hidden="true" />
        {t('controlRoom.stock.below')}
      </span>
    );
  if (item.reachDays === null) return <span className="muted">{t('controlRoom.stock.noUse')}</span>;
  return (
    <span className="badge badge-ok">
      <CircleCheck className="icon" aria-hidden="true" />
      {item.reachDays === 1
        ? t('controlRoom.stock.oneDay')
        : t('controlRoom.stock.days', { days: String(item.reachDays) })}
    </span>
  );
}

function StockCard({ view, onChanged }: { view: Ready; onChanged: (notice: Notice) => void }) {
  const { t, language } = useI18n();
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const [ordering, setOrdering] = useState<string | null>(null);
  return (
    <section className="card" aria-labelledby="purchasing-h-stock">
      <h2 className="card-title" id="purchasing-h-stock">
        {t('purchasing.stock.title')}
      </h2>
      <div className="table-wrap">
        <table className="ds-table">
          <thead>
            <tr>
              <th>{t('controlRoom.stock.item')}</th>
              <th className="num">{t('controlRoom.stock.quantity')}</th>
              <th className="num">{t('purchasing.stock.onOrder')}</th>
              <th className="num">{t('purchasing.stock.minimum')}</th>
              <th>{t('controlRoom.stock.reach')}</th>
              <th>
                <span className="sr-only">{t('ledger.open.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {view.stock.map((item) => (
              <tr key={item.id} data-item={item.key}>
                <td>{item.name}</td>
                <td className="num">
                  {number.format(item.quantity)} {item.unit}
                </td>
                <td className="num">{number.format(item.onOrder)}</td>
                <td className="num">{number.format(item.minQuantity)}</td>
                <td>
                  <ReachBadge item={item} />
                </td>
                <td>
                  {!view.mayOrder ? null : ordering === item.id ? (
                    <OrderForm
                      item={item}
                      view={view}
                      onDone={(notice) => {
                        setOrdering(null);
                        onChanged(notice);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setOrdering(item.id)}
                    >
                      <ShoppingCart className="icon" aria-hidden="true" />
                      {t('purchasing.order.open')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        {t('purchasing.stock.hint')}
      </p>
    </section>
  );
}

function orderBadge(order: PurchaseOrderView): string {
  if (order.deviation) return 'badge badge-error';
  if (order.state === 'open') return 'badge badge-warning';
  if (order.state === 'delivered') return 'badge badge-ok';
  return 'badge';
}

function OrdersCard({ view, onChanged }: { view: Ready; onChanged: (notice: Notice) => void }) {
  const { t, language } = useI18n();
  const dates = useDateFormats();
  async function receive(order: PurchaseOrderView) {
    const result = await api.postGoodsReceipt(order.id, {
      itemId: order.itemId,
      quantity: order.openQuantity,
    });
    onChanged(
      result.ok
        ? { kind: 'info', title: t('purchasing.orders.received') }
        : {
            kind: 'error',
            title: deniedText(t, result.error.reason, 'purchasing.orders.receiveFailed'),
          },
    );
  }
  return (
    <section className="card" aria-labelledby="purchasing-h-orders">
      <h2 className="card-title" id="purchasing-h-orders">
        {t('purchasing.orders.title')}
      </h2>
      {view.orders.length === 0 ? (
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          {t('purchasing.orders.empty')}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="ds-table">
            <thead>
              <tr>
                <th>{t('purchasing.orders.reference')}</th>
                <th>{t('purchasing.orders.supplier')}</th>
                <th>{t('controlRoom.stock.item')}</th>
                <th className="num">{t('purchasing.orders.quantity')}</th>
                <th className="num">{t('purchasing.orders.total')}</th>
                <th>{t('purchasing.orders.expected')}</th>
                <th>{t('purchasing.orders.state')}</th>
                <th>
                  <span className="sr-only">{t('ledger.open.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {view.orders.map((order) => (
                <tr key={order.id} data-order={order.reference}>
                  <td>{order.reference}</td>
                  <td>{order.supplierName}</td>
                  <td>{order.itemName}</td>
                  <td className="num">
                    {order.receivedQuantity} / {order.quantity} {order.unit}
                  </td>
                  <td className="num">
                    {formatMinorUnits(order.totalMinor, order.currency, language)}
                  </td>
                  <td>{dates.date(order.expectedAt)}</td>
                  <td>
                    <span className={orderBadge(order)}>
                      {order.deviation
                        ? t('purchasing.orders.deviation')
                        : t(`purchasing.orders.state.${order.state}` as MessageKey)}
                    </span>
                  </td>
                  <td>
                    {view.mayOrder && order.state === 'open' && !order.deviation ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void receive(order)}
                      >
                        <PackageCheck className="icon" aria-hidden="true" />
                        {t('purchasing.orders.receive')}
                      </button>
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

function InvoiceState({ invoice }: { invoice: SupplierInvoiceView }) {
  const { t } = useI18n();
  if (invoice.state === 'booked')
    return (
      <span className="badge badge-ok">
        {invoice.paid ? t('purchasing.invoices.paid') : t('purchasing.invoices.state.booked')}
      </span>
    );
  return (
    <span className={invoice.state === 'rejected' ? 'badge' : 'badge badge-error'}>
      {t(`purchasing.invoices.state.${invoice.state}` as MessageKey)}
    </span>
  );
}

function InvoicesCard({ view, onChanged }: { view: Ready; onChanged: (notice: Notice) => void }) {
  const { t, language } = useI18n();
  const dates = useDateFormats();
  async function resolve(invoice: SupplierInvoiceView, decision: 'accept' | 'reject') {
    const result = await api.resolveSupplierInvoice(invoice.id, decision);
    onChanged(
      result.ok
        ? { kind: 'info', title: t(`purchasing.invoices.resolved.${decision}`) }
        : {
            kind: 'error',
            title: deniedText(t, result.error.reason, 'purchasing.invoices.resolveFailed'),
          },
    );
  }
  return (
    <section className="card" aria-labelledby="purchasing-h-invoices">
      <h2 className="card-title" id="purchasing-h-invoices">
        {t('purchasing.invoices.title')}
      </h2>
      {view.invoices.length === 0 ? (
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          {t('purchasing.invoices.empty')}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="ds-table">
            <thead>
              <tr>
                <th>{t('purchasing.invoices.received')}</th>
                <th>{t('purchasing.orders.supplier')}</th>
                <th>{t('purchasing.invoices.reference')}</th>
                <th className="num">{t('purchasing.invoices.amount')}</th>
                <th>{t('purchasing.orders.state')}</th>
                <th>
                  <span className="sr-only">{t('ledger.open.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {view.invoices.map((invoice) => (
                <tr key={invoice.id} data-invoice={invoice.reference}>
                  <td>{dates.date(invoice.receivedAt)}</td>
                  <td>{invoice.supplierName}</td>
                  <td>
                    {invoice.reference}
                    {invoice.orderReference ? (
                      <span className="muted"> · {invoice.orderReference}</span>
                    ) : null}
                  </td>
                  <td className="num">
                    {formatMinorUnits(invoice.amountMinor, invoice.currency, language)}
                  </td>
                  <td>
                    <InvoiceState invoice={invoice} />
                    {invoice.problems.map((problem) => (
                      <div key={problem} className="muted" style={{ fontSize: 13 }}>
                        {t(`purchasing.problem.${problem}` as MessageKey)}
                      </div>
                    ))}
                  </td>
                  <td>
                    {view.mayResolve && invoice.state === 'clarification' ? (
                      <span style={{ display: 'inline-flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void resolve(invoice, 'accept')}
                        >
                          <CircleCheck className="icon" aria-hidden="true" />
                          {t('purchasing.invoices.accept')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void resolve(invoice, 'reject')}
                        >
                          <X className="icon" aria-hidden="true" />
                          {t('purchasing.invoices.reject')}
                        </button>
                      </span>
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

function SuppliersCard({ view }: { view: Ready }) {
  const { t } = useI18n();
  return (
    <section className="card" aria-labelledby="purchasing-h-suppliers">
      <h2 className="card-title" id="purchasing-h-suppliers">
        {t('purchasing.suppliers.title')}
      </h2>
      <div className="table-wrap">
        <table className="ds-table">
          <thead>
            <tr>
              <th>{t('purchasing.orders.supplier')}</th>
              <th>{t('purchasing.suppliers.channel')}</th>
              <th>{t('purchasing.suppliers.iban')}</th>
              <th className="num">{t('purchasing.suppliers.leadTime')}</th>
              <th>{t('purchasing.orders.state')}</th>
            </tr>
          </thead>
          <tbody>
            {view.suppliers.map((supplier) => (
              <tr key={supplier.id}>
                <td>{supplier.name}</td>
                <td>{supplier.email}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{supplier.iban ?? '—'}</td>
                <td className="num">
                  {t('controlRoom.stock.days', { days: String(supplier.leadTimeDays) })}
                </td>
                <td>
                  <span
                    className={
                      supplier.status === 'active' ? 'badge badge-ok' : 'badge badge-error'
                    }
                  >
                    {t(`purchasing.suppliers.status.${supplier.status}` as MessageKey)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        {t('purchasing.suppliers.hint')}
      </p>
    </section>
  );
}

export function PurchasingPage() {
  const { t } = useI18n();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [notice, setNotice] = useState<Notice | null>(null);

  const reload = useCallback(async () => {
    const result = await api.getPurchasing();
    if (!result.ok) setLoad({ status: 'error' });
    else if (!result.data.available) setLoad({ status: 'none' });
    else setLoad({ status: 'ready', view: result.data });
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const changed = (next: Notice) => {
    setNotice(next);
    void reload();
  };

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">{t('purchasing.title')}</h1>
          <p className="page-sub">{t('purchasing.sub')}</p>
        </div>
      </div>
      {notice ? <Alert kind={notice.kind} title={notice.title} body="" /> : null}
      {load.status === 'loading' ? (
        <div className="card" aria-busy="true">
          <span className="skeleton" style={{ width: '50%', height: 16 }} />
          <span className="skeleton" style={{ width: '100%', height: 80 }} />
        </div>
      ) : load.status === 'error' ? (
        <Alert
          kind="error"
          title={t('purchasing.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload(), icon: RotateCcw }}
        />
      ) : load.status === 'none' ? (
        <section className="card">
          <h2 className="card-title">{t('purchasing.none.title')}</h2>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>
            {t('purchasing.none.body')}
          </p>
        </section>
      ) : (
        <>
          <StockCard view={load.view} onChanged={changed} />
          <OrdersCard view={load.view} onChanged={changed} />
          <InvoicesCard view={load.view} onChanged={changed} />
          <SuppliersCard view={load.view} />
        </>
      )}
    </>
  );
}
