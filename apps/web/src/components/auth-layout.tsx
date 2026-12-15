import type { FormEvent, ReactNode } from 'react';
import { LanguageSelect } from './language-select.tsx';
import { Wordmark } from './wordmark.tsx';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  wide?: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  alert?: ReactNode;
  /** Below the form, inside the card (Nacharbeit Demo-Firma: the demo access). */
  aside?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}

/** Centered card without navigation (design: "Anmeldung, Firma anlegen"). */
export function AuthLayout({
  title,
  subtitle,
  wide,
  onSubmit,
  alert,
  aside,
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <div className="app">
      <div className="auth">
        <Wordmark />
        <form
          className={wide ? 'auth-card auth-card-wide' : 'auth-card'}
          noValidate
          onSubmit={onSubmit}
        >
          <div className="auth-head">
            <h1>{title}</h1>
            <p className="page-sub">{subtitle}</p>
          </div>
          {alert}
          <div className="form">{children}</div>
          {aside}
        </form>
        <div className="auth-foot">
          <span>{footer}</span>
          <LanguageSelect />
        </div>
      </div>
    </div>
  );
}
