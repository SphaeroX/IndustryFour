import { useId } from 'react';
import { Info, LogIn } from 'lucide-react';
import type { DemoAccessView } from '@industryfour/core';
import { useI18n } from '../i18n/i18n.tsx';
import { listSegments } from '../lib/demo-access.ts';

interface DemoAccessProps {
  view: DemoAccessView;
  /** Fills address and password (if shown) into the login form. */
  onFill: (email: string, password: string | null) => void;
}

/**
 * Nacharbeit Demo-Firma (docs/design.md, `anmeldung#demo`): the accounts of the
 * demo company under the login form; a button fills the form, the person logs
 * in herself. The password only outside production.
 */
export function DemoAccess({ view, onFill }: DemoAccessProps) {
  const { t } = useI18n();
  const titleId = useId();
  const labelOf = new Map(view.accounts.map((account) => [account.email, account.label]));
  const segments = listSegments(
    view.accounts.map((account) => account.email),
    t('login.demo.and'),
  );
  return (
    <div className="alert alert-info" role="note" aria-labelledby={titleId}>
      <Info className="icon" aria-hidden="true" />
      <span className="alert-title" id={titleId}>
        {t('login.demo.title')}
      </span>
      <span className="alert-body">
        {t('login.demo.intro')}{' '}
        {segments.map((segment, index) =>
          'item' in segment ? (
            <span key={index}>
              <span className="mono">{segment.item}</span> ({labelOf.get(segment.item)})
            </span>
          ) : (
            segment.text
          ),
        )}
        .{' '}
        {view.password !== null ? (
          <>
            {t('login.demo.password')} <span className="mono">{view.password}</span>
          </>
        ) : (
          t('login.demo.passwordElsewhere')
        )}
      </span>
      <span className="alert-actions">
        {view.accounts.map((account) => (
          <button
            key={account.email}
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onFill(account.email, view.password)}
          >
            <LogIn className="icon" aria-hidden="true" />
            {t('login.demo.fill', { label: account.label })}
          </button>
        ))}
      </span>
    </div>
  );
}
