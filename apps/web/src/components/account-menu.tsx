import {
  BookOpen,
  Bot,
  ChevronDown,
  CircleDollarSign,
  Factory,
  Lightbulb,
  LogOut,
  Mail,
  MailCheck,
  Package,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { ActorView } from '@industryfour/core';
import { api } from '../api/client.ts';
import { useI18n } from '../i18n/i18n.tsx';
import { LANGUAGES, type Language } from '../i18n/translate.ts';
import { HumanAvatar } from './avatar.tsx';
import { SelectField } from './fields.tsx';

interface AccountMenuProps {
  actor: ActorView;
  onLogout: () => void;
}

/**
 * Account menu in the top bar: person, language, log out (design "geruest#konto");
 * with `model_settings.update` also the link to the AI models (Task_09), with
 * `cost.read` the link to the AI costs (Task_11); for everyone the mailbox and
 * the anomalies (Task_14); with `inbox.configure` or `decision_settings.update`
 * the settings of the mailbox and the decision AI (B7).
 */
export function AccountMenu({ actor, onLogout }: AccountMenuProps) {
  const { t, language, setLanguage } = useI18n();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const [mayModels, setMayModels] = useState(false);
  const [mayCosts, setMayCosts] = useState(false);
  const [mayInbox, setMayInbox] = useState(false);
  const [mayLedger, setMayLedger] = useState(false);
  const [mayPurchasing, setMayPurchasing] = useState(false);
  const [mayMachines, setMayMachines] = useState(false);
  const [mayVentures, setMayVentures] = useState(false);

  useEffect(() => {
    if (!open) return;
    let current = true;
    void api.getOwnPermissions().then((result) => {
      if (current && result.ok) {
        setMayModels(
          result.data.grants.some((grant) => grant.permission === 'model_settings.update'),
        );
        setMayCosts(result.data.grants.some((grant) => grant.permission === 'cost.read'));
        setMayLedger(result.data.grants.some((grant) => grant.permission === 'ledger.read'));
        setMayPurchasing(result.data.grants.some((grant) => grant.permission === 'stock.read'));
        setMayMachines(result.data.grants.some((grant) => grant.permission === 'machine.read'));
        setMayVentures(
          result.data.grants.some(
            (grant) => grant.permission === 'venture.read' || grant.permission === 'venture.create',
          ),
        );
        setMayInbox(
          result.data.grants.some(
            (grant) =>
              grant.permission === 'inbox.configure' ||
              grant.permission === 'decision_settings.update',
          ),
        );
      }
    });
    return () => {
      current = false;
    };
  }, [open]);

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
          <Link
            className="btn btn-ghost"
            style={{ textDecoration: 'none' }}
            to="/mail"
            onClick={() => setOpen(false)}
          >
            <Mail className="icon" aria-hidden="true" />
            {t('account.mail')}
          </Link>
          <Link
            className="btn btn-ghost"
            style={{ textDecoration: 'none' }}
            to="/anomalies"
            onClick={() => setOpen(false)}
          >
            <TriangleAlert className="icon" aria-hidden="true" />
            {t('account.anomalies')}
          </Link>
          {mayModels ? (
            <Link
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
              to="/settings/models"
              onClick={() => setOpen(false)}
            >
              <Bot className="icon" aria-hidden="true" />
              {t('account.models')}
            </Link>
          ) : null}
          {mayInbox ? (
            <Link
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
              to="/settings/inbox"
              onClick={() => setOpen(false)}
            >
              <MailCheck className="icon" aria-hidden="true" />
              {t('account.inboxSettings')}
            </Link>
          ) : null}
          {mayCosts ? (
            <Link
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
              to="/costs"
              onClick={() => setOpen(false)}
            >
              <CircleDollarSign className="icon" aria-hidden="true" />
              {t('account.costs')}
            </Link>
          ) : null}
          {mayLedger ? (
            <Link
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
              to="/ledger"
              onClick={() => setOpen(false)}
            >
              <BookOpen className="icon" aria-hidden="true" />
              {t('account.ledger')}
            </Link>
          ) : null}
          {mayPurchasing ? (
            <Link
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
              to="/purchasing"
              onClick={() => setOpen(false)}
            >
              <Package className="icon" aria-hidden="true" />
              {t('account.purchasing')}
            </Link>
          ) : null}
          {mayMachines ? (
            <Link
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
              to="/machines"
              onClick={() => setOpen(false)}
            >
              <Factory className="icon" aria-hidden="true" />
              {t('account.machines')}
            </Link>
          ) : null}
          {mayVentures ? (
            <Link
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
              to="/ventures"
              onClick={() => setOpen(false)}
            >
              <Lightbulb className="icon" aria-hidden="true" />
              {t('account.ventures')}
            </Link>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={onLogout}>
            <LogOut className="icon" aria-hidden="true" />
            {t('account.logout')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
