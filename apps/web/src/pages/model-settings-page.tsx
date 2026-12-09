import { Save } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  chooseModel,
  DATA_CLASSES,
  MODEL_CEILINGS,
  MODEL_CONNECTORS,
  type ModelConnectorKind,
  type ModelSettings,
  type ModelSettingsView,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { SelectField, TextField } from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { fieldErrorText } from './field-errors.ts';
import { useSave } from './tasks-page.tsx';

/**
 * AI models (Task_09, design addition "geruest#ki-modelle"): which connector the
 * environment provides (key, address), which model each data class goes to, and
 * the form to change the routing and the model names. Without a key the page
 * says plainly that no cloud model is used.
 */

type Load =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; view: ModelSettingsView };

type Form = Record<
  | 'claudeCeiling'
  | 'localCeiling'
  | 'testCeiling'
  | 'claudeDecisionModel'
  | 'claudeWorkModel'
  | 'localDecisionModel'
  | 'localWorkModel',
  string
>;

function formOf(settings: ModelSettings): Form {
  return {
    claudeCeiling: settings.claude.ceiling,
    localCeiling: settings.local.ceiling,
    testCeiling: settings.test.ceiling,
    claudeDecisionModel: settings.claude.decisionModel ?? '',
    claudeWorkModel: settings.claude.workModel ?? '',
    localDecisionModel: settings.local.decisionModel ?? '',
    localWorkModel: settings.local.workModel ?? '',
  };
}

function ConnectorList({ view }: { view: ModelSettingsView }) {
  const { t } = useI18n();
  return (
    <section className="card" aria-labelledby="models-h-connectors">
      <h2 className="card-title" id="models-h-connectors">
        {t('models.connectors.title')}
      </h2>
      <ul className="list">
        {MODEL_CONNECTORS.map((kind) => {
          const status = view.connectors[kind];
          const ready = status.available;
          return (
            <li className="list-item" key={kind}>
              <span className="list-main">
                <span className="list-title">{t(`models.connector.${kind}`)}</span>
                <span className="list-meta" style={{ whiteSpace: 'normal' }}>
                  {t(`models.connector.${kind}.hint`)}
                </span>
              </span>
              <span className={ready ? 'badge badge-ok' : 'badge badge-warning'}>
                {ready ? t('models.status.ready') : t(`models.status.${status.reason}`)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Routing({ view }: { view: ModelSettingsView }) {
  const { t } = useI18n();
  return (
    <section className="card" aria-labelledby="models-h-routing">
      <h2 className="card-title" id="models-h-routing">
        {t('models.routing.title')}
      </h2>
      <p className="muted" style={{ fontSize: 14, margin: 0 }}>
        {t('models.routing.sub')}
      </p>
      <ul className="list">
        {DATA_CLASSES.map((dataClass) => {
          const choice = chooseModel(view.settings, view.connectors, 'work', dataClass);
          return (
            <li className="list-item" key={dataClass}>
              <span className="list-main">
                <span className="list-title">{t(`dataClass.${dataClass}`)}</span>
                <span className="list-meta" style={{ whiteSpace: 'normal' }}>
                  {choice.ok
                    ? `${t(`models.connector.${choice.connector}`)} · ${choice.model}`
                    : t(`models.refused.${choice.reason}`)}
                </span>
              </span>
              <span className={choice.ok ? 'badge badge-ok' : 'badge badge-error'}>
                {choice.ok ? t('models.routing.allowed') : t('models.routing.refused')}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SettingsForm({
  view,
  onSaved,
}: {
  view: ModelSettingsView;
  onSaved: (view: ModelSettingsView) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const [form, setForm] = useState<Form>(() => formOf(view.settings));
  const [saved, setSaved] = useState(false);
  const locked = busy || !view.mayUpdate;

  const bind = (field: keyof Form) => ({
    value: form[field],
    disabled: locked,
    error: fieldErrorText(i18n, 'models.form', field, errors[field]),
    onChange: (event: { target: { value: string } }) => {
      setSaved(false);
      setForm((current) => ({ ...current, [field]: event.target.value }));
    },
  });

  async function submit() {
    const input = Object.fromEntries(
      Object.entries(form).filter(([, value]) => value.trim() !== ''),
    );
    const data = await run(() => api.updateModelSettings(input));
    if (data) {
      setSaved(true);
      onSaved(data);
    }
  }

  const ceiling = (kind: ModelConnectorKind) => (
    <SelectField
      id={`models-${kind}-ceiling`}
      label={t(`models.form.${kind}Ceiling`)}
      {...bind(`${kind}Ceiling`)}
    >
      {MODEL_CEILINGS.map((value) => (
        <option key={value} value={value}>
          {t(`models.ceiling.${value}`)}
        </option>
      ))}
    </SelectField>
  );
  const name = (field: keyof Form) => (
    <TextField
      id={`models-${field}`}
      label={t(`models.form.${field}`)}
      autoComplete="off"
      spellCheck={false}
      {...bind(field)}
    />
  );

  return (
    <section className="card" aria-labelledby="models-h-form">
      <h2 className="card-title" id="models-h-form">
        {t('models.form.title')}
      </h2>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {ceiling('claude')}
        {name('claudeDecisionModel')}
        {name('claudeWorkModel')}
        {ceiling('local')}
        {name('localDecisionModel')}
        {name('localWorkModel')}
        {ceiling('test')}
        {failure ? (
          <Alert
            kind="error"
            title={t('models.form.failed')}
            body={t('approvals.loadError.body')}
          />
        ) : null}
        {saved ? (
          <Alert kind="info" title={t('models.form.saved')} body={t('models.form.savedBody')} />
        ) : null}
        <div className="detail-actions">
          <button
            type="submit"
            className="btn"
            disabled={!view.mayUpdate}
            aria-busy={busy || undefined}
          >
            <Save className="icon" aria-hidden="true" />
            {t('models.form.submit')}
          </button>
        </div>
      </form>
    </section>
  );
}

export function ModelSettingsPage() {
  const { t } = useI18n();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const reload = useCallback(async () => {
    const result = await api.getModelSettings();
    setLoad(result.ok ? { status: 'ready', view: result.data } : { status: 'error' });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const head = (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('models.title')}</h1>
        <p className="page-sub">{t('models.sub')}</p>
      </div>
    </div>
  );

  if (load.status === 'loading') {
    return (
      <>
        {head}
        <div className="card" aria-busy="true">
          <span className="skeleton" style={{ width: '50%', height: 16 }} />
          <span className="skeleton" style={{ width: '100%', height: 80 }} />
        </div>
      </>
    );
  }
  if (load.status === 'error') {
    return (
      <>
        {head}
        <Alert
          kind="error"
          title={t('models.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload() }}
        />
      </>
    );
  }

  const { view } = load;
  const noCloud = !view.connectors.claude.available;
  return (
    <>
      {head}
      {noCloud ? (
        <Alert kind="info" title={t('models.noCloud.title')} body={t('models.noCloud.body')} />
      ) : null}
      <div className="org-layout">
        <div className="stack">
          <ConnectorList view={view} />
          <Routing view={view} />
        </div>
        <div className="stack">
          <SettingsForm view={view} onSaved={(next) => setLoad({ status: 'ready', view: next })} />
        </div>
      </div>
    </>
  );
}
