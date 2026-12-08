import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  internalMailDomain,
  PASSWORD_MIN_LENGTH,
  SIMULATION_MAIL_SUFFIX,
  validateCreateTenantInput,
  type CreateTenantField,
  type FieldErrors,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { AuthLayout } from '../components/auth-layout.tsx';
import { SelectField, TextField } from '../components/fields.tsx';
import { SubmitButton } from '../components/submit-button.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { useSession } from '../session/session.tsx';
import { fieldErrorText } from './field-errors.ts';

type Form = Record<CreateTenantField, string>;
const EMPTY: Form = {
  tenantName: '',
  mailDomainLabel: '',
  operatingMode: 'simulation',
  displayName: '',
  loginName: '',
  password: '',
};

export function SignupPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const { signedIn } = useSession();
  const [form, setForm] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<CreateTenantField>>({});
  const [unexpected, setUnexpected] = useState(false);

  function bind(field: CreateTenantField) {
    return {
      value: form[field],
      disabled: busy,
      error: fieldErrorText(i18n, 'signup', field, errors[field]),
      onChange: (event: { target: { value: string } }) =>
        setForm((current) => ({ ...current, [field]: event.target.value })),
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setUnexpected(false);
    const input = validateCreateTenantInput(form);
    if (!input.ok) {
      setErrors(input.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    const result = await api.createTenant(input.value);
    setBusy(false);
    if (result.ok) return signedIn(result.data);
    if (result.status === 422 && result.error.fields) setErrors(result.error.fields);
    else setUnexpected(true);
  }

  const domain = form.mailDomainLabel.trim();
  const hasFieldErrors = Object.keys(errors).length > 0;

  return (
    <AuthLayout
      wide
      title={t('signup.title')}
      subtitle={t('signup.subtitle')}
      onSubmit={submit}
      alert={
        hasFieldErrors ? (
          <Alert kind="error" title={t('signup.failed.title')} body={t('signup.failed.body')} />
        ) : unexpected ? (
          <Alert
            kind="error"
            title={t('error.unexpected.title')}
            body={t('error.unexpected.body')}
          />
        ) : null
      }
      footer={
        <>
          {t('signup.hasTenant')}{' '}
          <Link className="link" to="/login">
            {t('signup.toLogin')}
          </Link>
        </>
      }
    >
      <TextField
        id="cf-name"
        type="text"
        label={t('signup.tenantName')}
        placeholder={t('signup.tenantName.placeholder')}
        {...bind('tenantName')}
      />
      <TextField
        id="cf-domain"
        type="text"
        label={t('signup.mailDomain')}
        placeholder={t('signup.mailDomain.placeholder')}
        hint={t('signup.mailDomain.hint')}
        suffix={SIMULATION_MAIL_SUFFIX}
        autoCapitalize="none"
        spellCheck={false}
        {...bind('mailDomainLabel')}
      />
      <SelectField
        id="cf-mode"
        label={t('signup.operatingMode')}
        hint={t('signup.operatingMode.hint')}
        {...bind('operatingMode')}
      >
        <option value="simulation">{t('mode.simulation.option')}</option>
        <option value="live" disabled>
          {t('mode.live.optionLocked')}
        </option>
      </SelectField>
      <div className="form-group">
        <h2 className="section-title">{t('signup.access.title')}</h2>
        <TextField
          id="cf-person"
          type="text"
          label={t('signup.displayName')}
          autoComplete="name"
          {...bind('displayName')}
        />
        <TextField
          id="cf-mail"
          type="text"
          label={t('signup.loginName')}
          hint={t('signup.loginName.hint')}
          suffix={domain ? `@${internalMailDomain(domain)}` : '@…'}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          {...bind('loginName')}
        />
        <TextField
          id="cf-pw"
          type="password"
          label={t('signup.password')}
          hint={t('signup.password.hint', { min: PASSWORD_MIN_LENGTH })}
          autoComplete="new-password"
          {...bind('password')}
        />
      </div>
      <SubmitButton busy={busy} label={t('signup.submit')} busyLabel={t('signup.submitting')} />
    </AuthLayout>
  );
}
