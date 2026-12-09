import { describe, expect, it } from 'vitest';
import type { ChatPartnerView } from '@industryfour/core';
import {
  answerNotice,
  mentionOf,
  shownSources,
  sourceHref,
  sourceText,
  splitMention,
} from '../../../apps/web/src/lib/chat.ts';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';

const partner = (id: string, displayName: string, kind: 'human' | 'agent' = 'agent') =>
  ({ id, displayName, kind, roleTitle: 'x' }) as ChatPartnerView;
const partners = [
  partner('a', 'Einkauf-Agent'),
  partner('b', 'Einkauf-Agent Nord'),
  partner('c', 'Jonas Krüger', 'human'),
];

describe('mentionOf', () => {
  it('finds the addressed actor after "@", the longest name first', () => {
    expect(mentionOf('@Einkauf-Agent Nord bitte prüfen', partners)).toEqual({
      partner: partners[1],
      rest: 'bitte prüfen',
    });
    expect(mentionOf('@einkauf-agent bestelle Draht', partners)?.partner.id).toBe('a');
    expect(mentionOf('@Jonas Krüger', partners)).toEqual({ partner: partners[2], rest: '' });
  });

  it('is no mention without "@" at the start or with an unknown name', () => {
    expect(mentionOf('Frage an @Jonas Krüger', partners)).toBeNull();
    expect(mentionOf('@Niemand da?', partners)).toBeNull();
    expect(mentionOf('@Einkauf-Agenten', partners)).toBeNull();
  });
});

describe('splitMention', () => {
  it('marks the name at the start of a message', () => {
    expect(splitMention('@Jonas Krüger kommst du?', 'Jonas Krüger')).toEqual({
      mention: '@Jonas Krüger',
      rest: ' kommst du?',
    });
    expect(splitMention('kommst du?', 'Jonas Krüger')).toEqual({
      mention: null,
      rest: 'kommst du?',
    });
  });
});

describe('sourceHref', () => {
  it('opens the entry a source comes from', () => {
    expect(sourceHref({ kind: 'task', id: 't1' })).toBe('/tasks/t1');
    expect(sourceHref({ kind: 'event', id: 'e1' })).toBe('/audit-trail/e1');
    expect(sourceHref({ kind: 'actor', id: 'a1' })).toBe('/organization/a1');
    expect(sourceHref({ kind: 'org_unit', id: 'u1' })).toBe('/organization');
    expect(sourceHref({ kind: 'figure', id: 'my_open_tasks' })).toBeNull();
  });
});

describe('sourceHref of a message', () => {
  it('opens the mailbox (messages are a knowledge source since 09.12.2026)', () => {
    expect(sourceHref({ kind: 'message', id: 'm1' })).toBe('/mail');
  });
});

describe('answerNotice', () => {
  it('says why no answer comes, with a text in both languages', () => {
    for (const code of [
      'no_model',
      'no_budget',
      'budget_exhausted',
      'price_missing',
      'guard',
      'failed',
      'bad_placeholder',
    ] as const) {
      const notice = answerNotice(code);
      expect(Object.keys(de)).toContain(notice.title);
      expect(Object.keys(de)).toContain(notice.body);
    }
    expect(answerNotice('failed').kind).toBe('error');
    expect(answerNotice('budget_exhausted').kind).toBe('warning');
  });
});

describe('sourceText', () => {
  const t = (key: string) => (de as Record<string, string>)[key] ?? key;
  it('names the state of a task and the kind of an event in the language of the reader', () => {
    expect(
      sourceText(
        { kind: 'task', id: 't', title: 'Draht prüfen', meta: 'in_progress · Petra Lang' },
        t,
      ),
    ).toEqual({ title: 'Draht prüfen', meta: 'In Arbeit · Petra Lang' });
    expect(
      sourceText(
        { kind: 'event', id: 'e', title: 'task.created', meta: '2026-12-09 · Petra Lang' },
        t,
      ),
    ).toEqual({ title: de['event.kind.task.created'], meta: '2026-12-09 · Petra Lang' });
  });

  it('keeps what it cannot translate', () => {
    expect(sourceText({ kind: 'event', id: 'e', title: 'x.unknown', meta: '' }, t)).toEqual({
      title: 'x.unknown',
      meta: '',
    });
    expect(sourceText({ kind: 'actor', id: 'a', title: 'Petra Lang', meta: 'CEO' }, t)).toEqual({
      title: 'Petra Lang',
      meta: 'CEO',
    });
  });
});

describe('shownSources', () => {
  const hit = (n: number) => ({ n, kind: 'task' as const, id: `t${n}`, title: `T${n}`, meta: '' });
  const figure = { n: 1, kind: 'figure' as const, id: 'my_open_tasks', title: 'x', meta: '1' };
  it('lists the cited hits and the figures', () => {
    expect(shownSources([hit(1), hit(2), hit(3), figure], [3])).toEqual([hit(3), figure]);
  });
  it('lists every hit the answer rests on when it cites none', () => {
    expect(shownSources([hit(1), hit(2)], [])).toEqual([hit(1), hit(2)]);
  });
});
