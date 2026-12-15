import { describe, expect, it } from 'vitest';
import { figureLabel, sourceText } from '../../../apps/web/src/lib/chat.ts';
import type { MessageKey } from '../../../apps/web/src/i18n/messages.de.ts';
import { translatorFor } from '../../../apps/web/src/i18n/translator.ts';

// Nachprüfung der Demo-Firma, Befund 1: the chat page went blank because the
// real `t` throws on a key it does not know, while `sourceText` expected it to
// hand the key back. These tests use the real texts, not a stand-in.

const german = translatorFor('de');
// The chat page hands `sourceText` the real `t` the same way.
const t = (key: string) => german.t(key as MessageKey);

describe('sourceText with the real texts', () => {
  it('keeps the code of an event kind that has no text, without throwing', () => {
    expect(
      sourceText({ kind: 'event', id: 'e', title: 'order.shipped', meta: 'Petra' }, t),
    ).toEqual({ title: 'order.shipped', meta: 'Petra' });
  });

  it('keeps a task state that has no text', () => {
    expect(
      sourceText({ kind: 'task', id: 't', title: 'Draht prüfen', meta: 'parked · Petra' }, t),
    ).toEqual({ title: 'Draht prüfen', meta: 'parked · Petra' });
  });

  it('still translates what it knows', () => {
    expect(sourceText({ kind: 'event', id: 'e', title: 'task.created', meta: '' }, t).title).toBe(
      'Aufgabe angelegt',
    );
    expect(
      sourceText({ kind: 'task', id: 't', title: 'Draht prüfen', meta: 'in_progress · Petra' }, t)
        .meta,
    ).toBe('In Arbeit · Petra');
  });
});

describe('figureLabel', () => {
  it('names a known figure in the language of the reader and keeps an unknown one', () => {
    expect(figureLabel('active_humans', t)).toBe('Aktive Menschen');
    expect(figureLabel('stock_level', t)).toBe('stock_level');
  });
});

describe('translatorFor', () => {
  it('knows which keys have a text', () => {
    const { has, t: english } = translatorFor('en');
    expect(has('chat.sources')).toBe(true);
    expect(has('event.kind.order.shipped')).toBe(false);
    expect(english('chat.sources')).toBe('Sources');
  });
});
