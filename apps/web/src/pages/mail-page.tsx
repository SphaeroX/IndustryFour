import { ArrowRight, Globe, Inbox, Send, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { MailboxView, MailItemView } from '@industryfour/core';
import { api } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { ActorAvatar } from '../components/avatar.tsx';
import { TextAreaField, TextField, useFirstErrorFocus } from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { mailStatus } from '../lib/mail.ts';
import { textOr } from '../lib/text-or.ts';
import { fieldErrorText } from './field-errors.ts';
import { useDates, useSave } from './tasks-page.tsx';

/**
 * Mailbox (Task_14, design addition "eingang#postfach"): messages to me and to
 * the collective addresses of my unit, with the classification of the
 * decision AI and the task it became; the form to write a message; the
 * collective addresses of the company.
 */

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; view: MailboxView };

function MailItem({ item }: { item: MailItemView }) {
  const i18n = useI18n();
  const { t } = i18n;
  const dates = useDates();
  const status = mailStatus(item);
  const from = item.from.name ?? item.from.address ?? '';
  const headline =
    item.direction === 'out'
      ? t('mail.item.out', { to: item.to.name })
      : t('mail.item.in', { from, to: item.to.name });
  const reason = item.classification?.status === 'classified' ? item.classification.reason : null;
  return (
    <li className="list-item" style={{ alignItems: 'flex-start' }}>
      {item.origin === 'external' ? (
        <span className="avatar avatar-system" aria-hidden="true">
          <Globe className="icon icon-sm" />
        </span>
      ) : (
        <ActorAvatar kind="human" name={from} />
      )}
      <span className="list-main">
        <span className="list-title">{headline}</span>
        <span className="list-meta">
          <time dateTime={item.sentAt}>{dates.moment(item.sentAt)}</time>
        </span>
        <span style={{ whiteSpace: 'pre-wrap' }}>{item.body}</span>
        {reason ? (
          <span className="list-meta" style={{ whiteSpace: 'normal' }}>
            {t('mail.reason', { reason })}
          </span>
        ) : null}
        <span className="row" style={{ flexWrap: 'wrap', gap: 'var(--space-2)' }}>
          {item.origin === 'external' ? <span className="badge">{t('mail.external')}</span> : null}
          {status ? (
            <span className={status.badge}>
              {t(status.key as MessageKey, {
                ...status.params,
                ...(status.params.reason
                  ? {
                      reason: textOr(
                        i18n,
                        status.params.reason,
                        status.params.reason.replace(/^mail\.fallback\./, ''),
                      ),
                    }
                  : {}),
              })}
            </span>
          ) : null}
          {item.taskId ? (
            <Link className="btn btn-ghost btn-sm" to={`/tasks/${item.taskId}`}>
              <ArrowRight className="icon" aria-hidden="true" />
              {t('mail.openTask')}
            </Link>
          ) : null}
        </span>
      </span>
    </li>
  );
}

function Compose({ view, onSent }: { view: MailboxView; onSent: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, errors, failure, run, reset } = useSave();
  const formRef = useFirstErrorFocus(errors);
  const [to, setTo] = useState('');
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(false);
  const locked = !view.permissions.send;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSent(false);
    const result = await run(() => api.sendMail({ to, body }));
    if (result) {
      setBody('');
      setSent(true);
      onSent();
    }
  }

  return (
    <section className="card" aria-labelledby="mail-h-compose">
      <h2 className="card-title" id="mail-h-compose">
        {t('mail.compose.title')}
      </h2>
      <form className="stack" onSubmit={(event) => void submit(event)} noValidate ref={formRef}>
        <TextField
          id="mail-to"
          label={t('mail.compose.to')}
          hint={t('mail.compose.toHint')}
          value={to}
          disabled={locked}
          error={fieldErrorText(i18n, 'mail.compose', 'to', errors.to)}
          onChange={(event) => {
            setTo(event.target.value);
            reset();
          }}
        />
        <TextAreaField
          id="mail-body"
          label={t('mail.compose.body')}
          value={body}
          disabled={locked}
          error={fieldErrorText(i18n, 'mail.compose', 'body', errors.body)}
          onChange={(event) => setBody(event.target.value)}
        />
        {failure ? (
          <Alert
            kind="error"
            title={t('approvals.error.title')}
            body={t(`approvals.error.${failure}`)}
          />
        ) : null}
        {sent ? <p className="hint-line">{t('mail.compose.sent')}</p> : null}
        {locked ? <p className="hint-line">{t('mail.compose.forbidden')}</p> : null}
        <div className="detail-actions">
          <button type="submit" className="btn" disabled={locked} aria-busy={busy || undefined}>
            <Send className="icon" aria-hidden="true" />
            {t('mail.compose.send')}
          </button>
        </div>
      </form>
    </section>
  );
}

function Groups({ view }: { view: MailboxView }) {
  const { t } = useI18n();
  return (
    <section className="card" aria-labelledby="mail-h-groups">
      <h2 className="card-title" id="mail-h-groups">
        {t('mail.groups.title')}
      </h2>
      {view.groups.length === 0 ? (
        <p className="muted">{t('mail.groups.empty')}</p>
      ) : (
        <ul className="list">
          {view.groups.map((group) => (
            <li className="list-item" key={group.id}>
              <Users className="icon" aria-hidden="true" />
              <span className="list-main">
                <span className="list-title">{group.name}</span>
                <span className="list-meta mono">{group.email}</span>
              </span>
              {group.member ? (
                <span className="badge badge-ok">{t('mail.groups.member')}</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function MailPage() {
  const { t } = useI18n();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const reload = useCallback(async () => {
    const result = await api.getMailbox();
    setLoad(result.ok ? { status: 'ready', view: result.data } : { status: 'error' });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const head = (
    <div className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{t('mail.title')}</h1>
        <p className="page-sub">
          {t('mail.sub', { address: load.status === 'ready' ? load.view.address : '…' })}
        </p>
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
          title={t('mail.loadError.title')}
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
        <section className="card" aria-labelledby="mail-h-list">
          <h2 className="card-title" id="mail-h-list">
            {t('mail.list.title')}
          </h2>
          <ul className="list">
            {view.items.length === 0 ? (
              <li className="empty">
                <Inbox className="icon icon-lg" aria-hidden="true" />
                <span className="empty-title">{t('mail.list.empty.title')}</span>
                <span style={{ fontSize: 14 }}>{t('mail.list.empty.body')}</span>
              </li>
            ) : (
              view.items.map((item) => <MailItem key={item.id} item={item} />)
            )}
          </ul>
        </section>
        <div className="stack">
          <Compose view={view} onSent={() => void reload()} />
          <Groups view={view} />
        </div>
      </div>
    </>
  );
}
