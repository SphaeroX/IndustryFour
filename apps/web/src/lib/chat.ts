import type { ChatAnswerCode, ChatPartnerView, ChatSourceView } from '@industryfour/core';
import type { MessageKey } from '../i18n/messages.de.ts';

/** Rules of the chat view (Task_13) that need no React. */

/** "@Name rest": the addressed actor (longest matching name) and the rest of the text. */
export function mentionOf(
  text: string,
  partners: readonly ChatPartnerView[],
): { partner: ChatPartnerView; rest: string } | null {
  if (!text.startsWith('@')) return null;
  const after = text.slice(1);
  const lower = after.toLowerCase();
  const candidates = [...partners].sort((a, b) => b.displayName.length - a.displayName.length);
  for (const partner of candidates) {
    const name = partner.displayName.toLowerCase();
    if (!lower.startsWith(name)) continue;
    const next = after.charAt(name.length);
    if (next !== '' && !/[\s,:;.!?]/.test(next)) continue;
    return {
      partner,
      rest: after
        .slice(name.length)
        .replace(/^[\s,:;]+/, '')
        .trim(),
    };
  }
  return null;
}

/** Splits "@Name …" at the start of a message for the marked mention. */
export function splitMention(body: string, name: string): { mention: string | null; rest: string } {
  const mention = `@${name}`;
  return body.toLowerCase().startsWith(mention.toLowerCase())
    ? { mention: body.slice(0, mention.length), rest: body.slice(mention.length) }
    : { mention: null, rest: body };
}

/** Where a source leads: the entry it comes from; a figure of the system has no page. */
export function sourceHref(source: Pick<ChatSourceView, 'kind' | 'id'>): string | null {
  const id = encodeURIComponent(source.id);
  switch (source.kind) {
    case 'task':
      return `/tasks/${id}`;
    case 'event':
      return `/audit-trail/${id}`;
    case 'actor':
      return `/organization/${id}`;
    case 'org_unit':
      return '/organization';
    case 'message':
      return '/mail';
    // Task_16: the room message leads to its room, the document to its entry.
    case 'project_message':
      return '/project-rooms';
    case 'document':
      return `/project-rooms/documents/${id}`;
    case 'machine_log':
      return '/machines';
    case 'figure':
      return null;
  }
}

export interface AnswerNotice {
  kind: 'warning' | 'error';
  title: MessageKey;
  body: MessageKey;
}

/** Why an answer has no text: shown in plain words instead of an empty bubble. */
export function answerNotice(code: Exclude<ChatAnswerCode, 'no_hit' | 'personnel'>): AnswerNotice {
  const kind = code === 'failed' || code === 'bad_placeholder' ? 'error' : 'warning';
  return {
    kind,
    title: `chat.notice.${code}.title` as MessageKey,
    body: `chat.notice.${code}.body` as MessageKey,
  };
}

/** Where a refusal is fixed (B6), for someone who may change it there. */
export interface NoticeFix {
  href: string;
  label: MessageKey;
}

const FIXES: Partial<
  Record<ChatAnswerCode, { href: string; label: MessageKey; permission: string }>
> = {
  no_model: {
    href: '/settings/models',
    label: 'chat.notice.fix.models',
    permission: 'model_settings.update',
  },
  no_budget: { href: '/costs', label: 'chat.notice.fix.costs', permission: 'operating_budget.set' },
  budget_exhausted: {
    href: '/costs',
    label: 'chat.notice.fix.costs',
    permission: 'operating_budget.set',
  },
  price_missing: { href: '/costs', label: 'chat.notice.fix.costs', permission: 'model_price.set' },
};

/** The page that fixes a refusal, if the viewer holds the right to fix it there; else null. */
export function noticeFix(code: ChatAnswerCode, permissions: readonly string[]): NoticeFix | null {
  const fix = FIXES[code];
  if (!fix || !permissions.includes(fix.permission)) return null;
  return { href: fix.href, label: fix.label };
}

type Translate = (key: string) => string;

/**
 * The text of a key built from data, or null when there is none. The real `t`
 * throws on a key it does not know (a stand-in may hand the key back); either
 * way a code from the server without a text must never break the page.
 */
function textOf(key: string, t: Translate): string | null {
  try {
    const text = t(key);
    return typeof text === 'string' && text !== key ? text : null;
  } catch {
    return null;
  }
}

/** Name of a figure the system read for an answer; an unknown one keeps its code. */
export function figureLabel(id: string, t: Translate): string {
  return textOf(`chat.figure.${id}`, t) ?? id;
}

/**
 * Title and line of a source in the reader's language: the state of a task and
 * the kind of an event come from the server as codes. What has no text stays.
 */
export function sourceText(
  source: Pick<ChatSourceView, 'kind' | 'id' | 'title' | 'meta' | 'at'>,
  t: Translate,
  /** B5: formats the instant of the source (language of the user, time zone of the company). */
  formatAt?: (iso: string) => string,
): { title: string; meta: string } {
  const plain = sourceTextWithoutDate(source, t);
  if (!source.at || !formatAt) return plain;
  return {
    title: plain.title,
    meta: [formatAt(source.at), plain.meta].filter(Boolean).join(' · '),
  };
}

function sourceTextWithoutDate(
  source: Pick<ChatSourceView, 'kind' | 'id' | 'title' | 'meta'>,
  t: Translate,
): { title: string; meta: string } {
  const known = (key: string) => textOf(key, t);
  if (source.kind === 'event') {
    return { title: known(`event.kind.${source.title}`) ?? source.title, meta: source.meta };
  }
  if (source.kind === 'task') {
    const [state, ...rest] = source.meta.split(' · ');
    const label = state ? known(`tasks.state.${state}`) : null;
    return { title: source.title, meta: label ? [label, ...rest].join(' · ') : source.meta };
  }
  return { title: source.title, meta: source.meta };
}

/**
 * The sources shown under an answer: the hits it cites and the figures it read.
 * An answer that cites none still shows every hit it rests on, never nothing.
 */
export function shownSources(
  sources: ChatSourceView[],
  cited: readonly number[],
): ChatSourceView[] {
  const hits = sources.filter((source) => source.kind !== 'figure');
  const figures = sources.filter((source) => source.kind === 'figure');
  const citedHits = hits.filter((hit) => cited.includes(hit.n));
  return [...(citedHits.length > 0 ? citedHits : hits), ...figures];
}
