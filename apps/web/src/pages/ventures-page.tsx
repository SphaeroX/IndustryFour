import { ArrowLeft, Lightbulb, RotateCcw, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import type {
  ActorView,
  ProductView,
  ReportFigure,
  VentureDecision,
  VentureDetailView,
  VenturesPageView,
  VentureStatus,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { SelectField, TextAreaField, TextField } from '../components/fields.tsx';
import { StageMeter } from '../components/stage-meter.tsx';
import { SubmitButton } from '../components/submit-button.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { useDateFormats } from '../lib/use-dates.ts';
import { fieldErrorText } from './field-errors.ts';

/**
 * Ventures of product development (Task_22, design addition for approval):
 * the ideas with their stage, a form for a new idea, and per venture its
 * stages, the market report (key points and recommendation on top, the
 * figures as data with their source, deviations marked) and the decision on
 * exactly the submitted version. Every change is an action of the catalog.
 */

type Translate = ReturnType<typeof useI18n>['t'];

const DENIALS = [
  'report_changed',
  'revisions_exhausted',
  'out_of_order',
  'no_venture_setup',
  'insufficient_funds',
  'not_priced',
] as const;

function deniedText(t: Translate, reason: string | undefined, fallback: MessageKey): string {
  return reason && (DENIALS as readonly string[]).includes(reason)
    ? t(`ventures.denied.${reason}` as MessageKey)
    : t(fallback);
}

const STATUS_BADGES: Record<VentureStatus, string> = {
  working: 'badge-info',
  awaiting_decision: 'badge-warning',
  awaiting_lead: 'badge-warning',
  paused: '',
  rejected: 'badge-error',
  done: 'badge-ok',
};

function StatusBadge({ status }: { status: VentureStatus }) {
  const { t } = useI18n();
  return (
    <span className={`badge${STATUS_BADGES[status] ? ` ${STATUS_BADGES[status]}` : ''}`}>
      <span>{t(`ventures.status.${status}` as MessageKey)}</span>
    </span>
  );
}

function Loading() {
  return (
    <div className="card" aria-busy="true">
      <span className="skeleton" style={{ width: '50%', height: 16 }} />
      <span className="skeleton" style={{ width: '100%', height: 80 }} />
    </div>
  );
}

function IdeaForm({ view, onDone }: { view: VenturesPageView; onDone: (id: string) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [productKind, setProductKind] = useState(view.productKinds[0]?.key ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const result = await api.createVenture({ title, description, productKind });
    setBusy(false);
    if (!result.ok) {
      const fields = result.error.fields ?? {};
      const next: Record<string, string> = {};
      for (const field of ['title', 'description', 'productKind'] as const) {
        const text = fieldErrorText(i18n, 'ventures.idea', field, fields[field]);
        if (text) next[field] = text;
      }
      setErrors(next);
      setFailed(
        Object.keys(next).length > 0
          ? null
          : deniedText(t, result.error.reason, 'ventures.idea.forbidden'),
      );
      return;
    }
    setErrors({});
    setFailed(null);
    setTitle('');
    setDescription('');
    onDone(result.data.venture.ventureId);
  }
  return (
    <section className="card" aria-labelledby="ventures-h-idea">
      <h2 className="card-title" id="ventures-h-idea">
        <Lightbulb className="icon" aria-hidden="true" />
        {t('ventures.idea.title')}
      </h2>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <TextField
          id="idea-title"
          label={t('ventures.idea.name')}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={errors.title}
        />
        <TextAreaField
          id="idea-description"
          label={t('ventures.idea.description')}
          hint={t('ventures.idea.descriptionHint')}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          error={errors.description}
          rows={3}
        />
        <SelectField
          id="idea-product"
          label={t('ventures.idea.product')}
          value={productKind}
          onChange={(event) => setProductKind(event.target.value)}
          error={errors.productKind}
        >
          {view.productKinds.map((kind) => (
            <option key={kind.key} value={kind.key}>
              {kind.name}
            </option>
          ))}
        </SelectField>
        {failed ? <Alert kind="error" title={failed} body="" /> : null}
        <SubmitButton
          busy={busy}
          label={t('ventures.idea.submit')}
          busyLabel={t('ventures.idea.busy')}
        />
      </form>
    </section>
  );
}

export function VenturesPage() {
  const { t } = useI18n();
  const { date } = useDateFormats();
  const [view, setView] = useState<VenturesPageView | null | 'error'>(null);
  const [created, setCreated] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const result = await api.getVentures();
    setView(result.ok ? result.data : 'error');
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">{t('ventures.title')}</h1>
          <p className="page-sub">{t('ventures.sub')}</p>
        </div>
      </div>
      {created ? (
        <Alert kind="info" title={t('ventures.idea.done')} body={t('ventures.idea.doneBody')} />
      ) : null}
      {view === null ? (
        <Loading />
      ) : view === 'error' ? (
        <Alert
          kind="error"
          title={t('ventures.loadError')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload(), icon: RotateCcw }}
        />
      ) : (
        <>
          <section className="card" aria-labelledby="ventures-h-list">
            <h2 className="card-title" id="ventures-h-list">
              {t('ventures.list.title')}
            </h2>
            {view.ventures.length === 0 ? (
              <p className="muted" style={{ fontSize: 14, margin: 0 }}>
                {t('ventures.list.none')}
              </p>
            ) : (
              <div className="table-wrap">
                <table className="ds-table">
                  <thead>
                    <tr>
                      <th>{t('ventures.list.idea')}</th>
                      <th>{t('ventures.list.stage')}</th>
                      <th>{t('ventures.list.status')}</th>
                      <th>{t('ventures.list.started')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.ventures.map((venture) => (
                      <tr key={venture.id} data-venture={venture.id}>
                        <td>
                          <Link to={`/ventures/${venture.id}`}>{venture.title}</Link>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {venture.productName}
                            {venture.origin === 'agent' ? ` · ${t('ventures.origin.agent')}` : ''}
                          </div>
                        </td>
                        <td>
                          {t('ventures.meter.short', {
                            position: venture.position,
                            total: venture.total,
                          })}
                        </td>
                        <td>
                          <StatusBadge status={venture.status} />
                        </td>
                        <td>{date(venture.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {view.may.create && view.productKinds.length > 0 ? (
            <IdeaForm
              view={view}
              onDone={(id) => {
                setCreated(id);
                void reload();
              }}
            />
          ) : null}
        </>
      )}
    </>
  );
}

function Figures({ figures }: { figures: ReportFigure[] }) {
  const { t, language } = useI18n();
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  return (
    <div className="table-wrap">
      <table className="ds-table">
        <thead>
          <tr>
            <th>{t('ventures.figures.metric')}</th>
            <th className="num">{t('ventures.figures.value')}</th>
            <th>{t('ventures.figures.source')}</th>
          </tr>
        </thead>
        <tbody>
          {figures.map((figure) => (
            <tr key={figure.metric} data-figure={figure.metric}>
              <td>{t(`ventures.metric.${figure.metric}` as MessageKey)}</td>
              <td className="num">
                {number.format(figure.value)} {figure.unit}
              </td>
              <td className="muted" style={{ fontSize: 12 }}>
                {figure.source.startsWith('reading:')
                  ? t('ventures.figures.reading')
                  : t('ventures.figures.toolCall')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SECTIONS = ['demand', 'priceLevel', 'trend', 'risks'] as const;

function Report({ view }: { view: VentureDetailView }) {
  const { t } = useI18n();
  const { dateTime } = useDateFormats();
  const report = view.report!;
  const fields = report.fields as Record<string, unknown>;
  const text = (key: string) => (typeof fields[key] === 'string' ? (fields[key] as string) : '');
  return (
    <section className="card" aria-labelledby="venture-h-report" data-report={report.version}>
      <h2 className="card-title" id="venture-h-report">
        {t('ventures.report.title', { version: report.version })}
      </h2>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        {t('ventures.report.by', {
          name: report.author?.name ?? '—',
          at: dateTime(report.createdAt),
        })}
      </p>
      {report.deviations.length > 0 ? (
        <div className="alert alert-warning" role="status" data-deviations>
          <TriangleAlert className="icon" aria-hidden="true" />
          <span className="alert-title">{t('ventures.deviations.title')}</span>
          <span className="alert-body">
            {report.deviations
              .map((deviation) =>
                t('ventures.deviations.item', {
                  number: deviation.text,
                  section: t(`ventures.section.${deviation.section}` as MessageKey),
                }),
              )
              .join(' · ')}
          </span>
        </div>
      ) : null}
      <h3 style={{ fontSize: 14, margin: 0 }}>{t('ventures.section.keyPoints')}</h3>
      <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{text('keyPoints')}</p>
      <h3 style={{ fontSize: 14, margin: 0 }}>{t('ventures.section.recommendation')}</h3>
      <p style={{ margin: 0 }}>
        <span className={`badge ${text('recommendation') === 'go' ? 'badge-ok' : 'badge-error'}`}>
          <span>
            {t(`ventures.recommendation.${text('recommendation') || 'go'}` as MessageKey)}
          </span>
        </span>{' '}
        {text('recommendationText')}
      </p>
      <h3 style={{ fontSize: 14, margin: 0 }}>{t('ventures.figures.title')}</h3>
      <Figures figures={(fields.figures ?? []) as ReportFigure[]} />
      {SECTIONS.map((section) => (
        <div key={section} className="stack" style={{ gap: 2 }}>
          <h3 style={{ fontSize: 14, margin: 0 }}>{t(`ventures.section.${section}`)}</h3>
          <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{text(section)}</p>
        </div>
      ))}
    </section>
  );
}

/**
 * The documents a stage hands over (Task_23: requirements, bill of materials,
 * routing ...): each in its newest version as the type lays it out, and which
 * are still missing.
 */
function StageDocuments({ view }: { view: VentureDetailView }) {
  const { t, language } = useI18n();
  const { dateTime } = useDateFormats();
  const lang = language === 'en' ? 'en' : 'de';
  const written = new Set(view.documents.map((doc) => doc.typeCode));
  const missing = view.documentTypes.filter(
    (code) => code !== 'market-report' && !written.has(code),
  );
  return (
    <section className="card" aria-labelledby="venture-h-documents">
      <h2 className="card-title" id="venture-h-documents">
        {t('ventures.documents.title', { stage: view.stageName[lang] })}
      </h2>
      {view.documentTypes.includes('campaign-plan') ? (
        <Alert
          kind="info"
          title={t('ventures.campaign.notice')}
          body={t('ventures.campaign.noticeBody')}
        />
      ) : null}
      {view.documentTypes.includes('regulatory-notes') ? (
        <Alert
          kind="info"
          title={t('ventures.regulations.notice')}
          body={t('ventures.regulations.noticeBody')}
        />
      ) : null}
      {view.documents.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          {t('ventures.documents.none')}
        </p>
      ) : null}
      {view.documents.map((doc) => (
        <article
          key={doc.typeCode}
          className="stack"
          style={{ gap: 4 }}
          data-document={doc.typeCode}
          data-version={doc.version}
        >
          <h3 style={{ margin: 0, fontSize: 15 }}>
            {t('ventures.documents.item', { type: doc.typeName[lang], version: doc.version })}
          </h3>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            {t('ventures.report.by', {
              name: doc.author?.name ?? '—',
              at: dateTime(doc.createdAt),
            })}
          </p>
          <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontFamily: 'inherit', fontSize: 14 }}>
            {doc.body}
          </pre>
        </article>
      ))}
      {missing.length > 0 && view.documents.length > 0 ? (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {t('ventures.documents.missing', { types: missing.join(', ') })}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The product of the venture (Task_24): priced by the approved costing,
 * sellable once the marketing is approved; the price is per price unit.
 */
function ProductCard({ product }: { product: ProductView }) {
  const { t, language } = useI18n();
  const { dateTime } = useDateFormats();
  const locale = language === 'en' ? 'en-GB' : 'de-DE';
  const money = (minor: number) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: product.currency }).format(
      minor / 100,
    );
  const per = new Intl.NumberFormat(locale).format(product.pricePer);
  return (
    <section
      className="card"
      aria-labelledby="venture-h-product"
      data-product={product.id}
      data-status={product.status}
    >
      <h2 className="card-title" id="venture-h-product">
        {t('ventures.product.title', { name: product.name })}{' '}
        <span className={product.status === 'launched' ? 'badge badge-ok' : 'badge badge-info'}>
          {t(
            product.status === 'launched'
              ? 'ventures.product.status.launched'
              : 'ventures.product.status.priced',
          )}
        </span>
      </h2>
      <p style={{ margin: 0 }}>
        {t('ventures.product.price', { per })} <strong>{money(product.priceMinor)}</strong>
      </p>
      <p style={{ margin: 0 }}>
        {t('ventures.product.unitCost', { per })} {money(product.unitCostMinor)}
      </p>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        {product.launchedAt
          ? t('ventures.product.launchedAt', { at: dateTime(product.launchedAt) })
          : t('ventures.product.pricedAt', { at: dateTime(product.pricedAt) })}
      </p>
    </section>
  );
}

function DecisionForm({ view, onDone }: { view: VentureDetailView; onDone: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [decision, setDecision] = useState<VentureDecision>('approve');
  const [reason, setReason] = useState('');
  const [leadId, setLeadId] = useState('');
  const [humans, setHumans] = useState<ActorView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api.listActors().then((result) => {
      if (result.ok) setHumans(result.data.filter((actor) => actor.status === 'active'));
    });
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!view.submitted) return;
    setBusy(true);
    const result = await api.decideVenture(view.id, {
      decision,
      version: view.submitted.version,
      contentHash: view.submitted.contentHash,
      ...(reason.trim() ? { reason } : {}),
      ...(decision === 'approve' && leadId && !view.projectId ? { leadId } : {}),
    });
    setBusy(false);
    if (!result.ok) {
      setError(
        fieldErrorText(i18n, 'ventures.decision', 'reason', result.error.fields?.reason) ??
          deniedText(t, result.error.reason, 'ventures.decision.forbidden'),
      );
      return;
    }
    setError(null);
    onDone();
  }
  return (
    <section className="card" aria-labelledby="venture-h-decision">
      <h2 className="card-title" id="venture-h-decision">
        {t('ventures.decision.title', { version: view.submitted?.version ?? 0 })}
      </h2>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        {t('ventures.decision.rounds', { used: view.revisions, max: view.maxRevisions })}
      </p>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <fieldset className="field">
          <legend className="field-label">{t('ventures.decision.choice')}</legend>
          {view.decisionOptions.map((option) => (
            <label key={option} className="row" style={{ gap: 'var(--space-2)' }}>
              <input
                type="radio"
                name="venture-decision"
                value={option}
                checked={decision === option}
                onChange={() => setDecision(option)}
              />
              {t(`ventures.decision.${option}` as MessageKey)}
            </label>
          ))}
        </fieldset>
        {decision === 'approve' && view.projectId ? null : decision === 'approve' ? (
          <SelectField
            id="venture-lead"
            label={t('ventures.decision.lead')}
            hint={t('ventures.decision.leadHint')}
            value={leadId}
            onChange={(event) => setLeadId(event.target.value)}
          >
            <option value="">{t('ventures.decision.leadAuto')}</option>
            {humans.map((actor) => (
              <option key={actor.id} value={actor.id}>
                {actor.displayName} ({actor.roleTitle})
              </option>
            ))}
          </SelectField>
        ) : (
          <TextAreaField
            id="venture-reason"
            label={t('ventures.decision.reason')}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
          />
        )}
        {error ? <Alert kind="error" title={error} body="" /> : null}
        <SubmitButton
          busy={busy}
          label={t('ventures.decision.submit')}
          busyLabel={t('ventures.decision.busy')}
        />
      </form>
    </section>
  );
}

export function VenturePage() {
  const { ventureId = '' } = useParams();
  const { t, language } = useI18n();
  const lang = language === 'en' ? 'en' : 'de';
  const [view, setView] = useState<VentureDetailView | null | 'error'>(null);
  const reload = useCallback(async () => {
    const result = await api.getVenture(ventureId);
    setView(result.ok ? result.data : 'error');
  }, [ventureId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <Link to="/ventures" className="btn btn-ghost btn-sm" style={{ width: 'fit-content' }}>
            <ArrowLeft className="icon" aria-hidden="true" />
            {t('ventures.back')}
          </Link>
          <h1 className="page-title">
            {view && view !== 'error' ? view.title : t('ventures.title')}
          </h1>
          {view && view !== 'error' ? <p className="page-sub">{view.description}</p> : null}
        </div>
      </div>
      {view === null ? (
        <Loading />
      ) : view === 'error' ? (
        <Alert
          kind="error"
          title={t('ventures.loadError')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload(), icon: RotateCcw }}
        />
      ) : (
        <>
          <section className="card" aria-labelledby="venture-h-stage">
            <h2 className="card-title" id="venture-h-stage">
              {t('ventures.stage.title')} <StatusBadge status={view.status} />
            </h2>
            <StageMeter venture={view} />
            {view.reason ? (
              <p style={{ margin: 0 }}>
                <strong>{t('ventures.reason')}</strong> {view.reason}
              </p>
            ) : null}
            {view.changedSinceSubmitted ? (
              <Alert kind="info" title={t('ventures.changed')} body="" />
            ) : null}
            <ol className="stack" style={{ gap: 2, margin: 0, paddingLeft: 20, fontSize: 14 }}>
              {view.stages.map((stage) => (
                <li
                  key={stage.key}
                  data-stage={stage.key}
                  data-state={stage.state}
                  className={stage.state === 'open' ? 'muted' : undefined}
                  aria-current={stage.state === 'current' ? 'step' : undefined}
                >
                  {stage.state === 'current' ? (
                    <strong>{stage.name[lang]}</strong>
                  ) : (
                    stage.name[lang]
                  )}
                  {' · '}
                  {stage.role[lang]}
                  {stage.state === 'done' ? ` · ${t('ventures.stage.done')}` : ''}
                  {!stage.active ? ` · ${t('ventures.stage.later')}` : ''}
                </li>
              ))}
            </ol>
            {view.projectId ? (
              <Link to={`/project-rooms/${view.projectId}`} className="btn btn-secondary btn-sm">
                {t('ventures.toProject')}
              </Link>
            ) : null}
          </section>
          {view.product ? <ProductCard product={view.product} /> : null}
          {view.report ? <Report view={view} /> : null}
          {view.documentTypes.some((code) => code !== 'market-report') ? (
            <StageDocuments view={view} />
          ) : null}
          {view.may.decide && view.decisionOptions.length > 0 && view.submitted ? (
            <DecisionForm view={view} onDone={() => void reload()} />
          ) : null}
        </>
      )}
    </>
  );
}
