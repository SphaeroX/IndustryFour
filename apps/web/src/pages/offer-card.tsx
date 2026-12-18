import { BadgePercent, FilePen, Send, Tag } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { formatMinorUnits, parseMoneyInput, type TaskOfferView } from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { TextAreaField, TextField } from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { useDateFormats } from '../lib/use-dates.ts';
import { fieldErrorText } from './field-errors.ts';
import { useSave } from './tasks-page.tsx';

const BADGE = {
  none: 'badge-info',
  draft: 'badge-warning',
  sent: 'badge-info',
  accepted: 'badge-ok',
  declined: 'badge-error',
} as const;

/**
 * The offer for the customer request of a task (Task_25). The system sets
 * quantity, price and delivery date; a person writes only the cover letter. A
 * lower price is a request of its own, sending goes out with the facts below the
 * letter. Read only on the approval card (`readOnly`).
 */
export function OfferCard({ taskId, readOnly = false }: { taskId: string; readOnly?: boolean }) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const dates = useDateFormats();
  const { busy, errors, failure, run, reset } = useSave();
  const [view, setView] = useState<TaskOfferView | null>(null);
  const [letter, setLetter] = useState('');
  const [price, setPrice] = useState('');
  const [priceError, setPriceError] = useState(false);
  const [notice, setNotice] = useState<'requested' | 'sent' | null>(null);
  const [listPrice, setListPrice] = useState('');
  const [listPriceError, setListPriceError] = useState(false);

  const load = useCallback(async () => {
    const result = await api.getTaskOffer(taskId);
    setView(result.ok ? result.data : null);
    if (result.ok) setLetter(result.data.offer?.letter ?? '');
  }, [taskId]);

  useEffect(() => {
    setNotice(null);
    reset();
    void load();
    // Only when another task opens.
  }, [taskId]);

  if (!view || view.request.type === 'complaint') return null;
  const { request, offer, may } = view;
  const unpriced = view.listPrice === null && !offer;
  const money = (minor: number) => formatMinorUnits(minor, offer?.currency ?? 'EUR', language);
  const number = (value: number) => value.toLocaleString(language);
  const draft = offer?.status === 'draft';
  const editable = !readOnly && (!offer || draft);

  async function saveListPrice() {
    const cents = parseMoneyInput(listPrice);
    setListPriceError(cents === null);
    if (cents === null) return;
    const data = await run(() => api.setMarketOffer(request.productKind, cents));
    if (data) {
      setListPrice('');
      await load();
    }
  }
  async function save() {
    const data = await run(() => api.draftOffer(taskId, letter));
    if (data) await load();
  }
  async function send() {
    if (!offer) return;
    const data = await run(() => api.sendOffer(taskId, offer.revision));
    if (data) {
      setNotice('approval' in data ? 'requested' : 'sent');
      await load();
    }
  }
  async function lower() {
    const cents = parseMoneyInput(price);
    setPriceError(cents === null);
    if (cents === null) return;
    const data = await run(() => api.discountOffer(taskId, cents));
    if (data) {
      setNotice('approval' in data ? 'requested' : null);
      setPrice('');
      await load();
    }
  }

  return (
    <section className="card stack" aria-labelledby={`offer-h-${taskId}`}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3 className="section-title" id={`offer-h-${taskId}`}>
          {offer ? t('offers.title.numbered', { number: offer.number }) : t('offers.title.none')}
        </h3>
        <span className={`badge ${BADGE[offer?.status ?? 'none']}`}>
          {t(offer ? `offers.status.${offer.status}` : 'offers.status.none')}
        </span>
      </div>
      <dl className="facts">
        <dt>{t('offers.fact.request')}</dt>
        <dd>
          {t('offers.fact.requestValue', {
            number: request.number,
            customer: request.customerName,
          })}
        </dd>
        <dt>{t('offers.fact.product')}</dt>
        <dd>{request.productName}</dd>
        <dt>{t('offers.fact.quantity')}</dt>
        <dd className="num">
          {number(offer?.quantity ?? request.quantity)} {request.unit}
        </dd>
        {offer ? (
          <>
            <dt>{t('offers.fact.price')}</dt>
            <dd className="num">
              {t('offers.fact.priceValue', {
                price: money(offer.priceMinor),
                per: number(offer.pricePer),
                unit: offer.unit,
              })}
            </dd>
            {offer.priceMinor < offer.listPriceMinor ? (
              <>
                <dt>{t('offers.fact.listPrice')}</dt>
                <dd className="num">{money(offer.listPriceMinor)}</dd>
              </>
            ) : null}
            <dt>{t('offers.fact.total')}</dt>
            <dd className="num">{money(offer.totalMinor)}</dd>
            <dt>{t('offers.fact.delivery')}</dt>
            <dd className="num">{dates.day(offer.deliveryDate)}</dd>
            {offer.order ? (
              <>
                <dt>{t('offers.fact.order')}</dt>
                <dd>{t('offers.fact.orderValue', { number: offer.order.number })}</dd>
              </>
            ) : null}
          </>
        ) : null}
      </dl>
      <p className="muted">{t('offers.systemSets')}</p>
      {offer && offer.priceMinor < offer.listPriceMinor ? (
        <Alert
          kind="info"
          title={t('offers.discounted.title')}
          body={t(
            offer.unitCostMinor !== null && offer.priceMinor < offer.unitCostMinor
              ? 'offers.discounted.belowCost'
              : 'offers.discounted.body',
          )}
        />
      ) : null}
      {readOnly && offer?.letter ? <p className="quote">{offer.letter}</p> : null}
      {notice ? (
        <Alert
          kind="info"
          title={t(`offers.notice.${notice}`)}
          body={t(`offers.notice.${notice}.body`)}
        />
      ) : null}
      {failure ? (
        <Alert
          kind="error"
          title={t('offers.error.title')}
          body={t(failure === 'forbidden' ? 'offers.error.forbidden' : 'offers.error.body')}
        />
      ) : null}

      {!readOnly && unpriced ? (
        <div className="stack">
          <Alert
            kind="info"
            title={t('offers.unpriced.title')}
            body={t(may.setPrice ? 'offers.unpriced.body' : 'offers.unpriced.ask')}
          />
          {may.setPrice ? (
            <>
              <TextField
                id={`offer-list-price-${taskId}`}
                label={t('offers.listPrice', { per: number(request.pricePer), unit: request.unit })}
                inputMode="decimal"
                value={listPrice}
                disabled={busy}
                error={
                  listPriceError
                    ? t('offers.lowerPrice.invalid')
                    : fieldErrorText(i18n, 'offers', 'priceMinor', errors.priceMinor)
                }
                onChange={(event) => setListPrice(event.target.value)}
              />
              <div className="decision-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-busy={busy || undefined}
                  onClick={() => void saveListPrice()}
                >
                  <Tag className="icon" aria-hidden="true" />
                  {t('offers.listPrice.set')}
                </button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {editable && !unpriced && may.write ? (
        <div className="stack">
          <TextAreaField
            id={`offer-letter-${taskId}`}
            label={t('offers.letter')}
            hint={t('offers.letter.hint')}
            value={letter}
            disabled={busy}
            error={fieldErrorText(i18n, 'offers', 'letter', errors.letter)}
            onChange={(event) => setLetter(event.target.value)}
          />
          <div className="decision-actions">
            <button
              type="button"
              className={offer ? 'btn btn-secondary' : 'btn'}
              aria-busy={busy || undefined}
              onClick={() => void save()}
            >
              <FilePen className="icon" aria-hidden="true" />
              {t(offer ? 'offers.saveDraft' : 'offers.createDraft')}
            </button>
            {offer && may.send ? (
              <button
                type="button"
                className="btn"
                aria-busy={busy || undefined}
                onClick={() => void send()}
              >
                <Send className="icon" aria-hidden="true" />
                {t('offers.send')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {editable && offer && may.discount ? (
        <div className="stack">
          <TextField
            id={`offer-price-${taskId}`}
            label={t('offers.lowerPrice', { per: number(offer.pricePer), unit: offer.unit })}
            hint={t('offers.lowerPrice.hint')}
            inputMode="decimal"
            value={price}
            disabled={busy}
            error={
              priceError
                ? t('offers.lowerPrice.invalid')
                : fieldErrorText(i18n, 'offers', 'priceMinor', errors.priceMinor)
            }
            onChange={(event) => setPrice(event.target.value)}
          />
          <div className="decision-actions">
            <button
              type="button"
              className="btn btn-secondary"
              aria-busy={busy || undefined}
              onClick={() => void lower()}
            >
              <BadgePercent className="icon" aria-hidden="true" />
              {t('offers.lowerPrice.ask')}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
