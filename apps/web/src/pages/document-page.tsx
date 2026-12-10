import { ArrowLeft, FileCheck, Plus, Send, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  compareVersions,
  formatFieldValue,
  type DocumentDetailView,
  type DocumentField,
  type DocumentType,
  type DocumentVersionView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import {
  SelectField,
  TextAreaField,
  TextField,
  useFirstErrorFocus,
} from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import {
  documentStateBadge,
  emptyRow,
  fromFormValues,
  toFormValues,
  type FormRow,
  type FormValue,
  type FormValues,
  type MoneyInput,
  type QuantityInput,
} from '../lib/documents.ts';
import { useDates } from './tasks-page.tsx';

/**
 * A handoff document (Task_16): its versions, a form for the next version
 * built from the document type, submitting for approval and the comparison of
 * two versions. Versions never change; saving always writes a new one.
 */

type Errors = Record<string, string>;

function fieldErrors(error: unknown): Errors {
  const fields = (error as { fields?: Record<string, string> }).fields ?? {};
  // The server names `fields.items.0.quantity`; the form uses the same path without `fields.`.
  return Object.fromEntries(
    Object.entries(fields).map(([key, code]) => [key.replace(/^fields\./, ''), code]),
  );
}

function FieldInput({
  field,
  path,
  value,
  errors,
  onChange,
}: {
  field: DocumentField;
  path: string;
  value: FormValue;
  errors: Errors;
  onChange: (value: FormValue) => void;
}) {
  const { t, language } = useI18n();
  const label = `${field.label[language]}${field.required ? ' *' : ''}`;
  const code = errors[path];
  const error = code
    ? code === 'required'
      ? t('documents.fieldError.missing')
      : t('documents.fieldError.invalid')
    : undefined;
  const id = `doc-${path.replace(/\./g, '-')}`;
  if (field.type === 'longtext') {
    return (
      <TextAreaField
        id={id}
        label={label}
        error={error}
        value={value as string}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  if (field.type === 'choice') {
    return (
      <SelectField
        id={id}
        label={label}
        error={error}
        value={value as string}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t('projects.form.choose')}</option>
        {(field.options ?? []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </SelectField>
    );
  }
  if (field.type === 'money') {
    const money = value as MoneyInput;
    return (
      <div className="field-row">
        <TextField
          id={id}
          label={label}
          error={error}
          inputMode="decimal"
          value={money.amount}
          onChange={(event) => onChange({ ...money, amount: event.target.value })}
        />
        <TextField
          id={`${id}-currency`}
          label={t('documents.currency')}
          value={money.currency}
          maxLength={3}
          onChange={(event) => onChange({ ...money, currency: event.target.value.toUpperCase() })}
        />
      </div>
    );
  }
  if (field.type === 'quantity') {
    const quantity = value as QuantityInput;
    return (
      <div className="field-row">
        <TextField
          id={id}
          label={label}
          error={error}
          inputMode="decimal"
          value={quantity.value}
          onChange={(event) => onChange({ ...quantity, value: event.target.value })}
        />
        {field.units?.length ? (
          <SelectField
            id={`${id}-unit`}
            label={t('documents.unit')}
            value={quantity.unit}
            onChange={(event) => onChange({ ...quantity, unit: event.target.value })}
          >
            {field.units.map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </SelectField>
        ) : (
          <TextField
            id={`${id}-unit`}
            label={t('documents.unit')}
            value={quantity.unit}
            onChange={(event) => onChange({ ...quantity, unit: event.target.value })}
          />
        )}
      </div>
    );
  }
  if (field.type === 'rows') {
    const rows = value as FormRow[];
    return (
      <fieldset className="stack">
        <legend className="field-label">{label}</legend>
        {error ? <span className="field-error">{error}</span> : null}
        {rows.map((row, index) => (
          <div className="card stack" key={index}>
            {(field.columns ?? []).map((column) => (
              <FieldInput
                key={column.key}
                field={column}
                path={`${path}.${index}.${column.key}`}
                value={row[column.key] as FormValue}
                errors={errors}
                onChange={(next) =>
                  onChange(
                    rows.map((item, at) =>
                      at === index ? { ...item, [column.key]: next as FormRow[string] } : item,
                    ),
                  )
                }
              />
            ))}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onChange(rows.filter((_, at) => at !== index))}
            >
              <Trash2 className="icon" aria-hidden="true" />
              {t('documents.removeRow')}
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onChange([...rows, emptyRow(field)])}
        >
          <Plus className="icon" aria-hidden="true" />
          {t('documents.addRow')}
        </button>
      </fieldset>
    );
  }
  return (
    <TextField
      id={id}
      label={label}
      error={error}
      type={field.type === 'date' ? 'date' : 'text'}
      inputMode={field.type === 'integer' ? 'numeric' : undefined}
      value={value as string}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function DocumentForm({
  type,
  initial,
  errors,
  submitLabel,
  onSubmit,
  onCancel,
  children,
}: {
  type: DocumentType;
  initial: FormValues;
  errors: Errors;
  submitLabel: string;
  onSubmit: (values: FormValues) => void;
  onCancel?: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState(initial);
  const formRef = useFirstErrorFocus(errors);
  return (
    <form
      ref={formRef}
      className="card form"
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit(values);
      }}
    >
      {children}
      {Object.keys(errors).length > 0 ? (
        <Alert kind="error" title={t('documents.saveError')} body="" />
      ) : null}
      {type.fields.map((field) => (
        <FieldInput
          key={field.key}
          field={field}
          path={field.key}
          value={values[field.key] as FormValue}
          errors={errors}
          onChange={(next) => setValues({ ...values, [field.key]: next })}
        />
      ))}
      <div className="form-actions">
        <button type="submit" className="btn">
          {submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {t('documents.cancel')}
          </button>
        ) : null}
      </div>
    </form>
  );
}

export function NewDocumentPage() {
  const { projectId = '' } = useParams();
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const [types, setTypes] = useState<DocumentType[] | null>(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  useEffect(() => {
    void api.getDocumentTypes().then((result) => setTypes(result.ok ? result.data.types : []));
  }, []);
  const type = types?.find((item) => item.code === code) ?? null;

  const save = async (values: FormValues) => {
    if (!type) return;
    const result = await api.createDocument(projectId, {
      typeCode: type.code,
      title,
      fields: fromFormValues(type, values),
    });
    if (result.ok) void navigate(`/project-rooms/documents/${result.data.id}`);
    else setErrors(fieldErrors(result.error));
  };

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <Link to={`/project-rooms/${projectId}`} className="btn btn-ghost btn-sm">
            <ArrowLeft className="icon" aria-hidden="true" />
            {t('documents.back')}
          </Link>
          <h1 className="page-title">{t('documents.create')}</h1>
        </div>
      </div>
      <div className="card form">
        <SelectField
          id="doc-type"
          label={t('documents.type')}
          value={code}
          onChange={(event) => setCode(event.target.value)}
        >
          <option value="">{t('documents.chooseType')}</option>
          {(types ?? []).map((item) => (
            <option key={item.code} value={item.code}>
              {item.name[language]}
            </option>
          ))}
        </SelectField>
        {type ? <p className="muted">{type.summary[language]}</p> : null}
      </div>
      {type ? (
        <DocumentForm
          key={type.code}
          type={type}
          initial={toFormValues(type, {}, language)}
          errors={errors}
          submitLabel={t('documents.create')}
          onSubmit={(values) => void save(values)}
        >
          <TextField
            id="doc-title"
            label={`${t('documents.title')} *`}
            value={title}
            error={errors.title ? t('documents.fieldError.missing') : undefined}
            onChange={(event) => setTitle(event.target.value)}
          />
        </DocumentForm>
      ) : null}
    </>
  );
}

function VersionTable({ type, version }: { type: DocumentType; version: DocumentVersionView }) {
  const { language } = useI18n();
  return (
    <dl className="facts">
      {type.fields.map((field) => {
        const value = version.fields[field.key];
        if (field.type === 'rows') {
          const rows = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
          return (
            <div key={field.key} className="fact">
              <dt>{field.label[language]}</dt>
              <dd>
                <ul className="plain-list">
                  {rows.map((row, index) => (
                    <li key={index}>
                      {(field.columns ?? [])
                        .map((column) => formatFieldValue(column, row[column.key], language))
                        .filter(Boolean)
                        .join(' · ')}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          );
        }
        return (
          <div key={field.key} className="fact">
            <dt>{field.label[language]}</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>
              {formatFieldValue(field, value, language) || '–'}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function Comparison({ document }: { document: DocumentDetailView }) {
  const { t, language } = useI18n();
  const latest = document.currentVersion;
  const [before, setBefore] = useState(Math.max(1, latest - 1));
  const [after, setAfter] = useState(latest);
  const [versions, setVersions] = useState<Record<number, DocumentVersionView>>({});
  const [changedOnly, setChangedOnly] = useState(true);

  useEffect(() => {
    for (const number of [before, after]) {
      if (versions[number]) continue;
      void api.getDocumentVersion(document.id, number).then((result) => {
        if (result.ok) setVersions((known) => ({ ...known, [number]: result.data }));
      });
    }
  }, [before, after, document.id, versions]);

  const rows = useMemo(() => {
    const left = versions[before];
    const right = versions[after];
    if (!document.type || !left || !right) return null;
    return compareVersions(document.type, left.fields, right.fields, language);
  }, [versions, before, after, document.type, language]);

  if (latest < 2) return null;
  const choices = document.versions.map((version) => (
    <option key={version.version} value={version.version}>
      {t('documents.version', { version: version.version })}
    </option>
  ));
  const shown = rows?.filter((row) => !changedOnly || row.changed) ?? [];
  return (
    <section className="card stack" aria-labelledby="doc-h-compare">
      <h2 className="card-title" id="doc-h-compare">
        {t('documents.compare')}
      </h2>
      <div className="field-row">
        <SelectField
          id="compare-before"
          label={t('documents.compare.before')}
          value={before}
          onChange={(event) => setBefore(Number(event.target.value))}
        >
          {choices}
        </SelectField>
        <SelectField
          id="compare-after"
          label={t('documents.compare.after')}
          value={after}
          onChange={(event) => setAfter(Number(event.target.value))}
        >
          {choices}
        </SelectField>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={changedOnly}
          onChange={(event) => setChangedOnly(event.target.checked)}
        />
        <span>{t('documents.compare.changedOnly')}</span>
      </label>
      {rows === null ? (
        <span className="skeleton" style={{ width: '100%', height: 60 }} />
      ) : shown.length === 0 ? (
        <p className="muted">{t('documents.compare.none')}</p>
      ) : (
        <div className="table-wrap">
          <table className="ds-table">
            <thead>
              <tr>
                <th scope="col">{t('documents.compare.field')}</th>
                <th scope="col">{t('documents.version', { version: before })}</th>
                <th scope="col">{t('documents.version', { version: after })}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.path} className={row.changed ? 'is-changed' : undefined}>
                  <th scope="row">{row.label}</th>
                  <td>{row.before ? row.changed ? <del>{row.before}</del> : row.before : '–'}</td>
                  <td>{row.after ? row.changed ? <ins>{row.after}</ins> : row.after : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function DocumentPage() {
  const { documentId = '' } = useParams();
  const { t, language } = useI18n();
  const dates = useDates();
  const [document, setDocument] = useState<DocumentDetailView | null | 'error'>(null);
  const [current, setCurrent] = useState<DocumentVersionView | null>(null);
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const reload = useCallback(async () => {
    const result = await api.getDocument(documentId);
    if (!result.ok) {
      setDocument('error');
      return;
    }
    setDocument(result.data);
    const version = await api.getDocumentVersion(documentId, result.data.currentVersion);
    if (version.ok) setCurrent(version.data);
  }, [documentId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (document === null) {
    return <span className="skeleton" style={{ width: '100%', height: 120 }} aria-busy="true" />;
  }
  if (document === 'error') {
    return (
      <Alert
        kind="error"
        title={t('documents.loadError.title')}
        body={t('projects.notFound.body')}
        action={{ label: t('projects.retry'), onClick: () => void reload() }}
      />
    );
  }
  const badge = documentStateBadge(document.state);
  const type = document.type;

  const save = async (values: FormValues) => {
    if (!type) return;
    const result = await api.writeDocumentVersion(document.id, fromFormValues(type, values));
    if (result.ok) {
      setEditing(false);
      setErrors({});
      void reload();
    } else setErrors(fieldErrors(result.error));
  };
  const submit = async () => {
    const result = await api.submitDocument(document.id, document.currentVersion);
    setNotice(
      result.ok
        ? { kind: 'info', text: t('documents.submitted') }
        : {
            kind: 'error',
            text:
              result.error.reason === 'own_document'
                ? t('documents.ownDocument')
                : t('documents.submitError'),
          },
    );
    void reload();
  };

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <Link to={`/project-rooms/${document.projectId}`} className="btn btn-ghost btn-sm">
            <ArrowLeft className="icon" aria-hidden="true" />
            {t('documents.back')}
          </Link>
          <h1 className="page-title">{document.title}</h1>
          <p className="page-sub">
            {document.typeName?.[language] ?? document.typeCode} ·{' '}
            {t('documents.meta', {
              name: document.createdByName,
              version: document.currentVersion,
            })}{' '}
            · {t('documents.dataClass', { class: t(`dataClass.${document.dataClass}` as never) })}
          </p>
        </div>
        <div className="page-actions">
          <span className={`badge badge-${badge.kind}`}>{t(badge.key)}</span>
          {document.may.write && !editing ? (
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
              {t('documents.edit')}
            </button>
          ) : null}
          {document.may.write && document.state === 'draft' ? (
            <button type="button" className="btn" onClick={() => void submit()}>
              <Send className="icon" aria-hidden="true" />
              {t('documents.submit')}
            </button>
          ) : null}
          {document.pendingApprovalId ? (
            <Link className="btn btn-secondary" to={`/approvals/${document.pendingApprovalId}`}>
              <FileCheck className="icon" aria-hidden="true" />
              {t('documents.toApproval')}
            </Link>
          ) : null}
        </div>
      </div>
      {notice ? <Alert kind={notice.kind} title={notice.text} body="" /> : null}
      {document.approvedVersion ? (
        <Alert
          kind="info"
          title={t('documents.state.approved')}
          body={
            t('documents.approvedVersion', { version: document.approvedVersion }) +
            (document.approvedByTopHerself ? ` ${t('documents.approvedByTop')}` : '')
          }
        />
      ) : null}
      {editing && type && current ? (
        <DocumentForm
          type={type}
          initial={toFormValues(type, current.fields, language)}
          errors={errors}
          submitLabel={t('documents.save')}
          onSubmit={(values) => void save(values)}
          onCancel={() => setEditing(false)}
        />
      ) : type && current ? (
        <section
          className="card stack"
          aria-label={t('documents.version', { version: current.version })}
        >
          <h2 className="card-title">{t('documents.version', { version: current.version })}</h2>
          <VersionTable type={type} version={current} />
        </section>
      ) : null}
      <section className="card stack" aria-labelledby="doc-h-versions">
        <h2 className="card-title" id="doc-h-versions">
          {t('documents.versions')}
        </h2>
        <ul className="list">
          {[...document.versions].reverse().map((version) => (
            <li className="list-item" key={version.version}>
              <span className="list-main">
                <span className="list-title">
                  {t('documents.version', { version: version.version })}
                </span>
                <span className="list-meta">
                  {t('documents.versionMeta', {
                    name: version.authorName,
                    date: dates.moment(version.createdAt),
                  })}
                </span>
              </span>
              {version.version === document.approvedVersion ? (
                <span className="badge badge-ok">{t('documents.state.approved')}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
      <Comparison document={document} />
    </>
  );
}
