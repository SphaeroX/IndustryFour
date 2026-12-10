import { describe, expect, it } from 'vitest';
import { sourceText } from '../../../apps/web/src/lib/chat.ts';
import { dateFormats } from '../../../apps/web/src/lib/dates.ts';

// Nacharbeiten zum Agentenkern (B5): a source carries its instant; the chat
// shows it in the user's language and the company's time zone.

const t = (key: string) => key;
const berlin = dateFormats('de-DE', 'Europe/Berlin');

describe('sourceText with a date', () => {
  it('puts the day and time of the company before the rest', () => {
    const text = sourceText(
      {
        kind: 'event',
        id: 'e1',
        title: 'tenant.created',
        meta: 'Petra Lang',
        at: '2026-12-09T23:50:00.000Z',
      },
      t,
      berlin.moment,
    );
    expect(text.meta).toBe('10.12., 00:50 · Petra Lang');
  });

  it('a message without author line shows only the date', () => {
    const text = sourceText(
      { kind: 'message', id: 'm1', title: 'Kunde', meta: '', at: '2026-12-09T23:50:00.000Z' },
      t,
      berlin.moment,
    );
    expect(text.meta).toBe('10.12., 00:50');
  });

  it('an older stored source without an instant stays as it was', () => {
    const text = sourceText(
      { kind: 'event', id: 'e1', title: 'x', meta: '2026-12-09 · Petra Lang' },
      t,
      berlin.moment,
    );
    expect(text.meta).toBe('2026-12-09 · Petra Lang');
  });
});
