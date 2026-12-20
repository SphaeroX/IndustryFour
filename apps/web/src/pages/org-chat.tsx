import { useEffect, useRef, useState, type RefObject } from 'react';
import { ListChecks, MessageSquare, ShieldOff } from 'lucide-react';
import {
  DATA_CLASSES,
  type KnowledgeConversationView,
  type RolesView,
  type TaskListItemView,
} from '@industryfour/core';
import { Link } from 'react-router';
import { api } from '../api/client.ts';
import { useI18n } from '../i18n/i18n.tsx';
import { Answer, Composer, Mine } from './chat-page.tsx';
import { roleName } from './org-roles.tsx';

/**
 * Task_35: the chat and the tasks as nodes (design knoten.html#chat,
 * #chat-offen). The node "Chat" opens what the base chat answers and, from
 * there, the chat itself in the side panel; the node "Aufgaben" opens the own
 * open tasks.
 */

export function ChatDetail(props: { panelRef: RefObject<HTMLElement | null>; onOpen: () => void }) {
  const { t } = useI18n();
  return (
    <aside className="card detail" aria-labelledby="org-h-chat" ref={props.panelRef} tabIndex={-1}>
      <div className="detail-head">
        <span className="org-module-icon is-base" aria-hidden="true">
          <MessageSquare className="icon" />
        </span>
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="card-title" id="org-h-chat">
            {t('modules.chat.name')}
          </h2>
          <span className="actor-role">{t('basechat.detail.sub')}</span>
        </div>
      </div>
      <p>{t('basechat.detail.intro')}</p>
      <section className="stack" aria-labelledby="org-h-chat-classes">
        <h3 className="section-title" id="org-h-chat-classes">
          {t('basechat.detail.classes')}
        </h3>
        <dl className="org-chat-classes">
          {DATA_CLASSES.map((dataClass) => (
            <div key={dataClass} className={`org-chat-class is-${dataClass}`}>
              <dt>{t(`basechat.class.${dataClass}` as 'basechat.class.public')}</dt>
              <dd>{t(`basechat.class.${dataClass}.answer` as 'basechat.class.public.answer')}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="alert alert-warning org-chat-never" role="note">
        <ShieldOff className="icon" aria-hidden="true" />
        <span className="alert-title">{t('basechat.never.title')}</span>
        <span className="alert-body">{t('basechat.never.body')}</span>
      </div>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={props.onOpen}>
          <MessageSquare className="icon" aria-hidden="true" />
          {t('basechat.open')}
        </button>
      </div>
    </aside>
  );
}

/** The knowledge chat in the side panel (380px), with sources, as on the page "Chat". */
export function ChatPanel(props: {
  panelRef: RefObject<HTMLElement | null>;
  viewer: { id: string; displayName: string };
  roles: RolesView | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const [view, setView] = useState<KnowledgeConversationView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void api.getKnowledge().then((result) => {
      if (live && result.ok) setView(result.data);
    });
    return () => {
      live = false;
    };
  }, []);
  const role = props.roles?.roles.find((entry) => entry.memberIds.includes(props.viewer.id));
  const list = useRef<HTMLDivElement>(null);
  const count = view?.entries.length ?? 0;
  useEffect(() => {
    // The newest answer stays in sight.
    const element = list.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [count]);

  async function send(text: string): Promise<boolean> {
    setError(null);
    const result = await api.askKnowledge(text);
    if (!result.ok) {
      setError(t('chat.notSent'));
      return false;
    }
    setView(result.data);
    return true;
  }

  return (
    <aside
      className="card detail org-chat-panel"
      aria-labelledby="org-h-chat-panel"
      ref={props.panelRef}
      tabIndex={-1}
    >
      <div className="detail-head">
        <span className="org-module-icon is-base" aria-hidden="true">
          <MessageSquare className="icon" />
        </span>
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="card-title" id="org-h-chat-panel">
            {t('modules.chat.name')}
          </h2>
          <span className="actor-role">
            {t('basechat.panel.sub', {
              name: props.viewer.displayName,
              role: role ? roleName(i18n, role) : '',
            })}
          </span>
        </div>
      </div>
      <div className="org-chat-messages" aria-live="polite" ref={list}>
        {(view?.entries ?? []).map((entry) =>
          entry.role === 'question' ? (
            <Mine key={entry.id} name={props.viewer.displayName} at={entry.at}>
              {entry.body}
            </Mine>
          ) : (
            <Answer key={entry.id} entry={entry} goals={null} onChanged={setView} />
          ),
        )}
      </div>
      <Composer
        placeholder={t('basechat.panel.placeholder')}
        hint={t('basechat.panel.hint')}
        disabled={view !== null && !view.canAsk}
        onSend={send}
        error={error}
      />
    </aside>
  );
}

/** The own open tasks, at the node "Aufgaben" (above who has access to the module). */
export function OwnTasks() {
  const { t } = useI18n();
  const [tasks, setTasks] = useState<TaskListItemView[] | null>(null);
  useEffect(() => {
    let live = true;
    void api.listTasks().then((result) => {
      if (live && result.ok)
        setTasks(
          result.data.mine.filter(
            (task) => task.state !== 'completed' && task.state !== 'cancelled',
          ),
        );
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <section className="stack" aria-labelledby="org-h-own-tasks">
      <h3 className="section-title" id="org-h-own-tasks">
        <ListChecks className="icon" aria-hidden="true" />
        {t('tasknode.mine')}
      </h3>
      {tasks && tasks.length === 0 ? <p className="muted">{t('tasknode.none')}</p> : null}
      {tasks && tasks.length > 0 ? (
        <ul className="list org-access-list">
          {tasks.map((task) => (
            <li className="list-item" key={task.id}>
              <span className="list-main">
                <Link className="list-title" to={`/tasks/${task.id}`}>
                  {task.title}
                </Link>
                <span className="list-meta">
                  {t(`tasks.state.${task.state}` as 'tasks.state.in_progress')}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <Link className="btn btn-ghost btn-sm" to="/tasks">
        {t('tasknode.all')}
      </Link>
    </section>
  );
}
