import { Plus, Save } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { DecisionSettings, InboxSettingsPageView } from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import {
  SelectField,
  TextAreaField,
  TextField,
  useFirstErrorFocus,
} from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { fieldErrorText } from './field-errors.ts';
import { useSave, type SaveError } from './tasks-page.tsx';

/**
 * Mailbox and decision AI (Nacharbeiten zum Agentenkern, B7; built like
 * "KI-Modelle"): the collective addresses with their categories, and the
 * thresholds and rated actions of the decision AI. Each part only with its
 * right; every change runs through the existing actions.
 */

type Load =
  | { status: 'loading' }
  | { status: 'forbidden' }
  | { status: 'error' }
  | { status: 'ready'; view: InboxSettingsPageView };

type Inbox = NonNullable<InboxSettingsPageView['inbox']>;
type Decision = NonNullable<InboxSettingsPageView['decision']>;

function Failure({ failure }: { failure: SaveError }) {
  const { t } = useI18n();
  if (!failure) return null;
  return (
    <Alert
      kind="error"
      title={t('org.saveError.title')}
      body={t(failure === 'forbidden' ? 'org.saveError.forbidden' : 'org.saveError.body')}
    />
  );
}

function Addresses({ inbox }: { inbox: Inbox }) {
  const { t } = useI18n();
  const unitName = (id: string) => inbox.units.find((unit) => unit.id === id)?.name ?? '';
  const typeName = (code: string) =>
    inbox.types.find((type) => type.code === code)?.name ?? t('tasks.type.general');
  return (
    <section className="card" aria-labelledby="inbox-settings-h-groups">
      <h2 className="card-title" id="inbox-settings-h-groups">
        {t('inboxSettings.groups.title')}
      </h2>
      {inbox.groups.length === 0 ? (
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          <strong>{t('inboxSettings.groups.empty.title')}</strong>{' '}
          {t('inboxSettings.groups.empty.body')}
        </p>
      ) : (
        <ul className="list">
          {inbox.groups.map((group) => {
            const categories = inbox.categories.filter((c) => c.groupId === group.id);
            return (
              <li className="list-item" key={group.id}>
                <span className="list-main">
                  <span className="list-title">{group.name}</span>
                  <span className="list-meta mono">{group.email}</span>
                  <span className="list-meta" style={{ whiteSpace: 'normal' }}>
                    {categories.length === 0
                      ? t('inboxSettings.groups.noCategory')
                      : categories
                          .map((category) => `${category.name} (${typeName(category.typeCode)})`)
                          .join(' · ')}
                  </span>
                </span>
                <span className="badge">{unitName(group.orgUnitId)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const EMPTY_GROUP = { name: '', localPart: '', orgUnitId: '', goalId: '' };

function GroupForm({ inbox, onSaved }: { inbox: Inbox; onSaved: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const formRef = useFirstErrorFocus(errors);
  const [form, setForm] = useState(EMPTY_GROUP);
  const bind = (field: keyof typeof EMPTY_GROUP) => ({
    value: form[field],
    disabled: busy,
    error: fieldErrorText(i18n, 'inboxSettings.group', field, errors[field]),
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [field]: event.target.value })),
  });

  async function submit() {
    const input = Object.fromEntries(Object.entries(form).filter(([, value]) => value !== ''));
    const data = await run(() => api.createMailGroup(input));
    if (data) {
      setForm(EMPTY_GROUP);
      onSaved();
    }
  }

  return (
    <section className="card" aria-labelledby="inbox-settings-h-group">
      <h2 className="card-title" id="inbox-settings-h-group">
        {t('inboxSettings.group.title')}
      </h2>
      <form
        ref={formRef}
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Failure failure={failure} />
        <TextField id="inbox-group-name" label={t('inboxSettings.group.name')} {...bind('name')} />
        <TextField
          id="inbox-group-local"
          label={t('inboxSettings.group.localPart')}
          hint={t('inboxSettings.group.localPart.hint')}
          autoComplete="off"
          spellCheck={false}
          {...bind('localPart')}
        />
        <SelectField
          id="inbox-group-unit"
          label={t('inboxSettings.group.unit')}
          {...bind('orgUnitId')}
        >
          <option value="" disabled>
            {t('inboxSettings.choose')}
          </option>
          {inbox.units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="inbox-group-goal"
          label={t('inboxSettings.group.goal')}
          {...bind('goalId')}
        >
          <option value="" disabled>
            {t('inboxSettings.choose')}
          </option>
          {inbox.goals.map((goal) => (
            <option key={goal.id} value={goal.id}>
              {goal.title}
            </option>
          ))}
        </SelectField>
        {inbox.units.length === 0 || inbox.goals.length === 0 ? (
          <p className="field-hint">{t('inboxSettings.group.needs')}</p>
        ) : null}
        <div className="detail-actions">
          <button type="submit" className="btn" aria-busy={busy || undefined}>
            <Plus className="icon" aria-hidden="true" />
            {t('inboxSettings.create')}
          </button>
        </div>
      </form>
    </section>
  );
}

const EMPTY_CATEGORY = { groupId: '', code: '', name: '', description: '', typeCode: 'general' };

function CategoryForm({ inbox, onSaved }: { inbox: Inbox; onSaved: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const formRef = useFirstErrorFocus(errors);
  const [form, setForm] = useState(EMPTY_CATEGORY);
  const bind = (field: keyof typeof EMPTY_CATEGORY) => ({
    value: form[field],
    disabled: busy || inbox.groups.length === 0,
    error: fieldErrorText(i18n, 'inboxSettings.category', field, errors[field]),
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [field]: event.target.value })),
  });

  async function submit() {
    const input = Object.fromEntries(Object.entries(form).filter(([, value]) => value !== ''));
    const data = await run(() => api.createMessageCategory(input));
    if (data) {
      setForm((current) => ({ ...EMPTY_CATEGORY, groupId: current.groupId }));
      onSaved();
    }
  }

  return (
    <section className="card" aria-labelledby="inbox-settings-h-category">
      <h2 className="card-title" id="inbox-settings-h-category">
        {t('inboxSettings.category.title')}
      </h2>
      {inbox.groups.length === 0 ? (
        <p className="field-hint">{t('inboxSettings.category.needsGroup')}</p>
      ) : null}
      <form
        ref={formRef}
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Failure failure={failure} />
        <SelectField
          id="inbox-category-group"
          label={t('inboxSettings.category.group')}
          {...bind('groupId')}
        >
          <option value="" disabled>
            {t('inboxSettings.choose')}
          </option>
          {inbox.groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </SelectField>
        <TextField
          id="inbox-category-code"
          label={t('inboxSettings.category.code')}
          hint={t('inboxSettings.category.code.hint')}
          autoComplete="off"
          spellCheck={false}
          {...bind('code')}
        />
        <TextField
          id="inbox-category-name"
          label={t('inboxSettings.category.name')}
          {...bind('name')}
        />
        <TextAreaField
          id="inbox-category-description"
          label={t('inboxSettings.category.description')}
          hint={t('inboxSettings.category.description.hint')}
          rows={3}
          {...bind('description')}
        />
        <SelectField
          id="inbox-category-type"
          label={t('inboxSettings.category.type')}
          {...bind('typeCode')}
        >
          {inbox.types.map((type) => (
            <option key={type.code} value={type.code}>
              {type.name ?? t('tasks.type.general')}
            </option>
          ))}
        </SelectField>
        <div className="detail-actions">
          <button
            type="submit"
            className="btn"
            disabled={inbox.groups.length === 0}
            aria-busy={busy || undefined}
          >
            <Plus className="icon" aria-hidden="true" />
            {t('inboxSettings.create')}
          </button>
        </div>
      </form>
    </section>
  );
}

const THRESHOLDS = ['toolLoopThreshold', 'handoffThreshold', 'burnFactor'] as const;
type Threshold = (typeof THRESHOLDS)[number];

function DecisionForm({
  decision,
  onSaved,
}: {
  decision: Decision;
  onSaved: (settings: DecisionSettings) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run } = useSave();
  const formRef = useFirstErrorFocus(errors);
  const [numbers, setNumbers] = useState<Record<Threshold | 'burnMinimum', string>>(() => ({
    toolLoopThreshold: String(decision.settings.toolLoopThreshold),
    handoffThreshold: String(decision.settings.handoffThreshold),
    burnFactor: String(decision.settings.burnFactor),
    burnMinimum: String(decision.settings.burnMinimumMicros / 1_000_000),
  }));
  const [risk, setRisk] = useState<string[]>(decision.settings.riskActions);
  const [saved, setSaved] = useState(false);

  const label = (name: string) => {
    const key = `action.${name}`;
    return i18n.has(key) ? t(key as MessageKey) : name;
  };
  const number = (field: Threshold | 'burnMinimum', errorField: string) => ({
    value: numbers[field],
    disabled: busy,
    inputMode: 'decimal' as const,
    error: fieldErrorText(i18n, 'inboxSettings.decision', errorField, errors[errorField]),
    onChange: (event: { target: { value: string } }) => {
      setSaved(false);
      setNumbers((current) => ({ ...current, [field]: event.target.value }));
    },
  });

  async function submit() {
    const integer = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : text);
    const dollars = numbers.burnMinimum.trim().replace(',', '.');
    const input = {
      toolLoopThreshold: integer(numbers.toolLoopThreshold),
      handoffThreshold: integer(numbers.handoffThreshold),
      burnFactor: integer(numbers.burnFactor),
      burnMinimumMicros: /^\d+(\.\d{1,6})?$/.test(dollars)
        ? Math.round(Number(dollars) * 1_000_000)
        : dollars,
      riskActions: risk,
    };
    const data = await run(() => api.updateDecisionSettings(input));
    if (data) {
      setSaved(true);
      onSaved(data.settings);
    }
  }

  return (
    <section className="card" aria-labelledby="inbox-settings-h-decision">
      <h2 className="card-title" id="inbox-settings-h-decision">
        {t('inboxSettings.decision.title')}
      </h2>
      <p className="muted" style={{ fontSize: 14, margin: 0 }}>
        {t('inboxSettings.decision.sub')}
      </p>
      <form
        ref={formRef}
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Failure failure={failure} />
        {THRESHOLDS.map((field) => (
          <TextField
            key={field}
            id={`inbox-decision-${field}`}
            label={t(`inboxSettings.decision.${field}`)}
            hint={t(`inboxSettings.decision.${field}.hint`)}
            {...number(field, field)}
          />
        ))}
        <TextField
          id="inbox-decision-burnMinimum"
          label={t('inboxSettings.decision.burnMinimum')}
          hint={t('inboxSettings.decision.burnMinimum.hint')}
          suffix="USD"
          {...number('burnMinimum', 'burnMinimumMicros')}
        />
        <fieldset
          className="stack"
          style={{ gap: 'var(--space-1)', border: 0, padding: 0, margin: 0 }}
        >
          <legend className="field-label">{t('inboxSettings.decision.riskActions')}</legend>
          <span className="field-hint">{t('inboxSettings.decision.riskActions.hint')}</span>
          {[...decision.actions]
            .sort((a, b) => label(a).localeCompare(label(b), i18n.language))
            .map((name) => (
              <label key={name} className="check">
                <input
                  type="checkbox"
                  checked={risk.includes(name)}
                  disabled={busy}
                  onChange={(event) => {
                    setSaved(false);
                    setRisk((current) =>
                      event.target.checked
                        ? [...current, name]
                        : current.filter((entry) => entry !== name),
                    );
                  }}
                />
                <span>{label(name)}</span>
              </label>
            ))}
          {errors.riskActions ? (
            <span className="field-error">
              {fieldErrorText(i18n, 'inboxSettings.decision', 'riskActions', errors.riskActions)}
            </span>
          ) : null}
        </fieldset>
        {saved ? (
          <Alert
            kind="info"
            title={t('models.form.saved')}
            body={t('inboxSettings.decision.savedBody')}
          />
        ) : null}
        <div className="detail-actions">
          <button type="submit" className="btn" aria-busy={busy || undefined}>
            <Save className="icon" aria-hidden="true" />
            {t('models.form.submit')}
          </button>
        </div>
      </form>
    </section>
  );
}

export function InboxSettingsPage() {
  const { t } = useI18n();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const reload = useCallback(async () => {
    const result = await api.getInboxSettings();
    if (result.ok) setLoad({ status: 'ready', view: result.data });
    else setLoad({ status: result.status === 403 ? 'forbidden' : 'error' });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const head = (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('inboxSettings.title')}</h1>
        <p className="page-sub">{t('inboxSettings.sub')}</p>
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
  if (load.status === 'forbidden') {
    return (
      <>
        {head}
        <Alert
          kind="info"
          title={t('inboxSettings.forbidden.title')}
          body={t('inboxSettings.forbidden.body')}
        />
      </>
    );
  }
  if (load.status === 'error') {
    return (
      <>
        {head}
        <Alert
          kind="error"
          title={t('inboxSettings.loadError.title')}
          body={t('approvals.loadError.body')}
          action={{ label: t('approvals.retry'), onClick: () => void reload() }}
        />
      </>
    );
  }

  const { view } = load;
  return (
    <>
      {head}
      <div className="org-layout">
        <div className="stack">
          {view.inbox ? <Addresses inbox={view.inbox} /> : null}
          {view.decision ? (
            <DecisionForm
              decision={view.decision}
              onSaved={(settings) =>
                setLoad({
                  status: 'ready',
                  view: { ...view, decision: { ...view.decision!, settings } },
                })
              }
            />
          ) : null}
        </div>
        {view.inbox ? (
          <div className="stack">
            <GroupForm inbox={view.inbox} onSaved={() => void reload()} />
            <CategoryForm inbox={view.inbox} onSaved={() => void reload()} />
          </div>
        ) : null}
      </div>
    </>
  );
}
