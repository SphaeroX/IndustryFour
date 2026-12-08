import { describe, expect, it } from 'vitest';
import type { EventView } from '@industryfour/core';
import {
  EVENT_NAMES,
  eventLabelKey,
  eventSentence,
  queryOfFilters,
  segmentsOf,
} from '../../../apps/web/src/lib/event-text.ts';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';

const PETRA = '11111111-1111-4111-8111-111111111111';
const JONAS = '22222222-2222-4222-8222-222222222222';

function event(overrides: Partial<EventView>): EventView {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    seq: 1,
    name: 'tenant.created',
    occurredAt: '2026-12-08T08:02:13.000Z',
    simulatedAt: null,
    actor: { kind: 'human', id: PETRA, displayName: 'Petra Lang' },
    subject: { type: 'tenant', id: 'tenant-id', label: 'Schraubenwerk Lindner GmbH' },
    causedBy: null,
    dataClass: 'confidential',
    action: 'tenant.create',
    ...overrides,
  };
}

describe('eventSentence', () => {
  it('names originator and object of the events from Task_03', () => {
    expect(eventSentence(event({}))).toEqual({
      key: 'event.text.tenant.created',
      names: { actor: 'Petra Lang', subject: 'Schraubenwerk Lindner GmbH' },
    });
    expect(
      eventSentence(
        event({
          name: 'actor.created',
          subject: { type: 'actor', id: JONAS, label: 'Jonas Krüger' },
          action: 'actor.create',
        }),
      ).key,
    ).toBe('event.text.actor.created');
  });

  it('says "own access" when someone creates their own access (the founder)', () => {
    const own = event({
      name: 'actor.created',
      subject: { type: 'actor', id: PETRA, label: 'Petra Lang' },
    });
    expect(eventSentence(own).key).toBe('event.text.actor.created.self');
  });

  it('falls back to the event code for names this version does not know', () => {
    expect(eventSentence(event({ name: 'order.shipped' }))).toEqual({
      key: 'event.text.unknown',
      names: { actor: 'Petra Lang', subject: 'Schraubenwerk Lindner GmbH', code: 'order.shipped' },
    });
  });

  it('uses the id when the object has no name', () => {
    const unnamed = event({ subject: { type: 'actor', id: JONAS, label: null } });
    expect(eventSentence(unnamed).names.subject).toBe(JONAS);
  });

  it('has a German text for every known event name', () => {
    for (const name of EVENT_NAMES) expect(Object.keys(de)).toContain(`event.text.${name}`);
  });
});

describe('segmentsOf', () => {
  it('splits a text into plain parts and filled placeholders', () => {
    expect(
      segmentsOf('{actor} hat den Zugang für {subject} angelegt', {
        actor: 'Petra Lang',
        subject: 'Jonas Krüger',
      }),
    ).toEqual([
      { placeholder: 'actor', text: 'Petra Lang' },
      { text: ' hat den Zugang für ' },
      { placeholder: 'subject', text: 'Jonas Krüger' },
      { text: ' angelegt' },
    ]);
  });
});

describe('eventLabelKey', () => {
  it('prefers the action and falls back to the kind of event', () => {
    expect(eventLabelKey(event({}))).toBe('action.tenant.create');
    expect(eventLabelKey(event({ name: 'actor.logged_in', action: null }))).toBe(
      'event.kind.actor.logged_in',
    );
    expect(eventLabelKey(event({ name: 'order.shipped', action: 'order.ship' }))).toBeNull();
  });
});

/** Local midnight of a day, as the browser reads a date field. */
function midnight(year: number, month: number, day: number): string {
  return encodeURIComponent(new Date(year, month - 1, day).toISOString());
}

describe('queryOfFilters', () => {
  it('turns the filter fields into the query of GET /api/events', () => {
    expect(queryOfFilters({})).toBe('');
    expect(
      queryOfFilters({
        from: '2026-12-01',
        to: '2026-12-07',
        actor: 'system',
        subjectType: 'actor',
        subjectId: JONAS,
        name: 'actor.created',
        cursor: '40',
      }),
    ).toBe(
      `?from=${midnight(2026, 12, 1)}&to=${midnight(2026, 12, 8)}&actor=system` +
        `&subjectType=actor&subjectId=${JONAS}&name=actor.created&cursor=40`,
    );
  });

  it('reads "to" as the whole day, also across the turn of the year', () => {
    expect(queryOfFilters({ from: '2026-12-31', to: '2026-12-31' })).toBe(
      `?from=${midnight(2026, 12, 31)}&to=${midnight(2027, 1, 1)}`,
    );
  });

  it('leaves out empty and malformed dates', () => {
    expect(queryOfFilters({ from: '', to: '31.12.2026', name: '' })).toBe('');
  });
});
