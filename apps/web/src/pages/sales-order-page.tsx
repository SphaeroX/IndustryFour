import { ArrowLeft, Link2, ListChecks, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { formatMinorUnits, type SalesOrderChainView } from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { useDateFormats } from '../lib/use-dates.ts';

/**
 * Task_26: one order of a customer with every link of its chain (design
 * addition, docs/design.md): from the customer mail (the task of the request)
 * over offer, production order or finished goods, delivery and invoice to the
 * payment; a complaint leads to its task, the machine and the suppliers of the
 * material. Every link that has a page of its own opens it with one click.
 */

const BADGE: Record<SalesOrderChainView['order']['status'], string> = {
  open: 'badge badge-info',
  delivered: 'badge badge-warning',
  paid: 'badge badge-ok',
};

export function SalesOrderPage() {
  const { orderId = '' } = useParams();
  const { t } = useI18n();
  const [view, setView] = useState<SalesOrderChainView | null | 'error' | 'missing'>(null);
  const reload = useCallback(async () => {
    const result = await api.getSalesOrder(orderId);
    setView(result.ok ? result.data : result.status === 404 ? 'missing' : 'error');
  }, [orderId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const ready = typeof view === 'object' && view ? view : null;

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <Link
            to="/control-room"
            className="btn btn-ghost btn-sm"
            style={{ textDecoration: 'none' }}
          >
            <ArrowLeft className="icon" aria-hidden="true" />
            {t('salesOrder.back')}
          </Link>
          <h1 className="page-title">
            {ready
              ? t('salesOrder.title.numbered', { number: ready.order.number })
              : t('salesOrder.title')}
          </h1>
          {ready ? (
            <p className="page-sub">
              <span className={BADGE[ready.order.status]}>
                {t(`salesOrder.status.${ready.order.status}`)}
              </span>{' '}
              {ready.customer.name} · {ready.order.productName}
            </p>
          ) : null}
        </div>
      </div>
      {view === null ? (
        <p className="muted" aria-busy="true">
          {t('salesOrder.loading')}
        </p>
      ) : view === 'missing' ? (
        <Alert kind="error" title={t('salesOrder.missing')} body="" />
      ) : view === 'error' ? (
        <Alert
          kind="error"
          title={t('salesOrder.loadError')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload(), icon: RotateCcw }}
        />
      ) : (
        <Chain view={view} />
      )}
    </>
  );
}

function Chain({ view }: { view: SalesOrderChainView }) {
  const { t, language } = useI18n();
  const dates = useDateFormats();
  const money = (minor: number) => formatMinorUnits(minor, view.order.currency, language);
  const number = (value: number) => value.toLocaleString(language);
  const { order, request, offer, productionOrder, delivery, invoice, complaint } = view;
  return (
    <section className="card" aria-labelledby="sales-order-h-chain">
      <h2 className="card-title" id="sales-order-h-chain">
        <Link2 className="icon" aria-hidden="true" />
        {t('salesOrder.chain.title')}
      </h2>
      <dl className="facts" data-chain="sales-order">
        <dt>{t('salesOrder.chain.mail')}</dt>
        <dd data-link="mail">
          {request.taskId ? (
            <Link className="link" to={`/tasks/${request.taskId}`}>
              {t('salesOrder.chain.mailValue', { number: request.number })}
            </Link>
          ) : (
            t('salesOrder.chain.mailValue', { number: request.number })
          )}
        </dd>

        <dt>{t('salesOrder.chain.offer')}</dt>
        <dd data-link="offer">
          {offer.taskId ? (
            <Link className="link" to={`/tasks/${offer.taskId}`}>
              {t('salesOrder.chain.offerValue', { number: offer.number })}
            </Link>
          ) : (
            t('salesOrder.chain.offerValue', { number: offer.number })
          )}
        </dd>

        <dt>{t('salesOrder.chain.order')}</dt>
        <dd data-link="order">
          {t('salesOrder.chain.orderValue', {
            quantity: number(order.quantity),
            unit: order.unit,
            total: money(order.totalMinor),
            date: dates.date(`${order.deliveryDate}T12:00:00Z`),
          })}
        </dd>

        <dt>{t('salesOrder.chain.production')}</dt>
        <dd data-link="production">
          {productionOrder ? (
            <>
              <Link className="link" to={`/machines/${productionOrder.machineId}`}>
                {t('salesOrder.chain.productionValue', {
                  number: `F-${String(productionOrder.number).padStart(4, '0')}`,
                  machine: productionOrder.machineName,
                })}
              </Link>
              <span className="muted">
                {' · '}
                {t('salesOrder.chain.productionFigures', {
                  good: number(productionOrder.good),
                  scrap: number(productionOrder.scrap),
                })}
              </span>
            </>
          ) : view.fromStock ? (
            t('salesOrder.chain.fromStock')
          ) : (
            <span className="muted">{t('salesOrder.chain.notYet')}</span>
          )}
        </dd>

        {view.materials.length > 0 ? (
          <>
            <dt>{t('salesOrder.chain.material')}</dt>
            <dd data-link="material">
              {view.materials.map((material, index) => (
                <span key={material.itemKey}>
                  {index > 0 ? ', ' : null}
                  {material.itemName}
                  {material.supplierName ? (
                    <>
                      {' – '}
                      <Link className="link" to="/purchasing">
                        {material.supplierName}
                      </Link>
                    </>
                  ) : null}
                </span>
              ))}
            </dd>
          </>
        ) : null}

        <dt>{t('salesOrder.chain.delivery')}</dt>
        <dd data-link="delivery">
          {delivery ? (
            <>
              {t('salesOrder.chain.deliveryValue', {
                number: delivery.number,
                shipped: delivery.shippedDay,
                arrival: delivery.arrivalDay,
              })}
              {delivery.lateDays > 0 ? (
                <>
                  {' '}
                  <span className="badge badge-warning">
                    {t('salesOrder.chain.late', { days: delivery.lateDays })}
                  </span>
                </>
              ) : null}
            </>
          ) : (
            <span className="muted">{t('salesOrder.chain.notYet')}</span>
          )}
        </dd>

        <dt>{t('salesOrder.chain.invoice')}</dt>
        <dd data-link="invoice">
          {invoice ? (
            <Link className="link" to="/ledger">
              {t('salesOrder.chain.invoiceValue', {
                reference: invoice.reference,
                amount: money(invoice.amountMinor),
                open: money(invoice.remainderMinor),
              })}
            </Link>
          ) : (
            <span className="muted">{t('salesOrder.chain.notYet')}</span>
          )}
        </dd>

        <dt>{t('salesOrder.chain.payment')}</dt>
        <dd data-link="payment">
          {view.payments.length > 0 ? (
            view.payments.map((payment, index) => (
              <span key={payment.entryId}>
                {index > 0 ? ', ' : null}
                <Link className="link" to="/ledger">
                  {t('salesOrder.chain.paymentValue', {
                    amount: money(payment.amountMinor),
                    at: dates.dateTime(payment.bookedAt),
                  })}
                </Link>
              </span>
            ))
          ) : delivery ? (
            <span className="muted">{t('salesOrder.chain.payDay', { day: delivery.payDay })}</span>
          ) : (
            <span className="muted">{t('salesOrder.chain.notYet')}</span>
          )}
        </dd>

        <dt>{t('salesOrder.chain.complaint')}</dt>
        <dd data-link="complaint">
          {complaint ? (
            complaint.taskId ? (
              <Link className="link" to={`/tasks/${complaint.taskId}`}>
                {t(`salesOrder.chain.complaint.${complaint.reason}`, { number: complaint.number })}
              </Link>
            ) : (
              t(`salesOrder.chain.complaint.${complaint.reason}`, { number: complaint.number })
            )
          ) : (
            <span className="muted">{t('salesOrder.chain.noComplaint')}</span>
          )}
        </dd>
      </dl>
    </section>
  );
}

/** Task_26: on the page of a task that belongs to an order (offer or complaint). */
export function SalesOrderLinkCard({ taskId }: { taskId: string }) {
  const { t } = useI18n();
  const [order, setOrder] = useState<{ salesOrderId: string; number: number } | null>(null);
  useEffect(() => {
    let live = true;
    setOrder(null);
    void api.getTaskSalesOrder(taskId).then((result) => {
      if (live) setOrder(result.ok ? result.data : null);
    });
    return () => {
      live = false;
    };
  }, [taskId]);
  if (!order) return null;
  return (
    <section className="card row" style={{ justifyContent: 'space-between' }}>
      <span className="row" style={{ gap: 8 }}>
        <ListChecks className="icon" aria-hidden="true" />
        {t('salesOrder.title.numbered', { number: order.number })}
      </span>
      <Link className="btn btn-secondary btn-sm" to={`/sales-orders/${order.salesOrderId}`}>
        <Link2 className="icon" aria-hidden="true" />
        {t('salesOrder.open')}
      </Link>
    </section>
  );
}
