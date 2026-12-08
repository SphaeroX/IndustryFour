import { ChevronDown, LogOut } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ActorView } from '@industryfour/core';
import { useI18n } from '../i18n/i18n.tsx';
import { LANGUAGES, type Language } from '../i18n/translate.ts';
import { HumanAvatar } from './avatar.tsx';
import { SelectField } from './fields.tsx';

interface AccountMenuProps {
  actor: ActorView;
  onLogout: () => void;
}

/** Account menu in the top bar: person, language, log out (design "geruest#konto"). */
export function AccountMenu({ actor, onLogout }: AccountMenuProps) {
  const { t, language, setLanguage } = useI18n();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="account" ref={container}>
      <button
        ref={button}
        type="button"
        className="user-btn"
        aria-label={t('account.button', { name: actor.displayName })}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <HumanAvatar name={actor.displayName} />
        <span className="user-text">
          <span className="actor-name">{actor.displayName}</span>
          <span className="actor-role">{actor.roleTitle}</span>
        </span>
        <ChevronDown className="icon icon-sm" aria-hidden="true" />
      </button>
      {open ? (
        <div className="account-menu" id={menuId} role="dialog" aria-label={t('account.menu')}>
          <div className="account-menu-head">
            <span className="actor-name">{actor.displayName}</span>
            <span className="actor-role">{actor.roleTitle}</span>
            <span className="account-email">{actor.email}</span>
          </div>
          <SelectField
            id={`${menuId}-language`}
            label={t('language.label')}
            value={language}
            onChange={(event) => setLanguage(event.target.value as Language)}
          >
            {LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {t(`language.${code}`)}
              </option>
            ))}
          </SelectField>
          <button type="button" className="btn btn-secondary" onClick={onLogout}>
            <LogOut className="icon" aria-hidden="true" />
            {t('account.logout')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
