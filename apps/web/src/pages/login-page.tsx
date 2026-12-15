import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  validateLoginInput,
  type DemoAccessView,
  type FieldErrors,
  type LoginField,
} from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { AuthLayout } from '../components/auth-layout.tsx';
import { DemoAccess } from '../components/demo-access.tsx';
import { loadDemoAccess } from '../lib/demo-access.ts';
import { TextField } from '../components/fields.tsx';
import { SubmitButton } from '../components/submit-button.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import { useSession } from '../session/session.tsx';
import { fieldErrorText } from './field-errors.ts';

type Failure = 'credentials' | 'unexpected' | null;

export function LoginPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const { signedIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [errors, setErrors] = useState<FieldErrors<LoginField>>({});
  const [demo, setDemo] = useState<DemoAccessView | null>(null);

  // Nacharbeit Demo-Firma: the hint only when the server offers a demo (404 otherwise).
  useEffect(() => {
    let current = true;
    // While the server still builds the demo it asks again a few times (503).
    void loadDemoAccess(api.getDemoAccess, { stopped: () => !current }).then((access) => {
      if (current && access) setDemo(access);
    });
    return () => {
      current = false;
    };
  }, []);

  function fillDemo(address: string, demoPassword: string | null) {
    setEmail(address);
    if (demoPassword !== null) setPassword(demoPassword);
    setErrors({});
    // Enter in the password field logs in; the person does it herself.
    document.getElementById('li-pw')?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const input = validateLoginInput({ email, password });
    if (!input.ok) {
      setErrors(input.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    const result = await api.login(input.value);
    setBusy(false);
    if (result.ok) return signedIn(result.data);
    setFailure(result.status === 401 ? 'credentials' : 'unexpected');
  }

  const error = (field: LoginField) => fieldErrorText(i18n, 'login', field, errors[field]);

  return (
    <AuthLayout
      title={t('login.title')}
      subtitle={t('login.subtitle')}
      onSubmit={submit}
      alert={
        failure === 'credentials' ? (
          <Alert kind="error" title={t('login.failed.title')} body={t('login.failed.body')} />
        ) : failure === 'unexpected' ? (
          <Alert
            kind="error"
            title={t('error.unexpected.title')}
            body={t('error.unexpected.body')}
          />
        ) : null
      }
      aside={demo && demo.accounts.length > 0 ? <DemoAccess view={demo} onFill={fillDemo} /> : null}
      footer={
        <>
          {t('login.noTenant')}{' '}
          <Link className="link" to="/signup">
            {t('login.toSignup')}
          </Link>
        </>
      }
    >
      <TextField
        id="li-mail"
        label={t('login.email')}
        type="email"
        placeholder={t('login.email.placeholder')}
        autoComplete="username"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        disabled={busy}
        error={error('email')}
      />
      <TextField
        id="li-pw"
        label={t('login.password')}
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        disabled={busy}
        error={error('password')}
      />
      <SubmitButton busy={busy} label={t('login.submit')} busyLabel={t('login.submitting')} />
    </AuthLayout>
  );
}
