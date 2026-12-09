import { describe, expect, it } from 'vitest';
import { mentionParts, boardCount } from '../../../apps/web/src/lib/projects.ts';

// Task_16: the room chat marks who was addressed; the board counts its cards.

describe('mentionParts', () => {
  it('marks @Name of a participant, the longest name first, and leaves the rest as text', () => {
    expect(
      mentionParts('Flachkopf. @Projektleiter-Agent bitte @Lena Leitung fragen.', [
        'Lena',
        'Lena Leitung',
        'Projektleiter-Agent',
      ]),
    ).toEqual([
      { text: 'Flachkopf. ', mention: false },
      { text: '@Projektleiter-Agent', mention: true },
      { text: ' bitte ', mention: false },
      { text: '@Lena Leitung', mention: true },
      { text: ' fragen.', mention: false },
    ]);
  });

  it('does not mark an @ of somebody who is not in the room', () => {
    expect(mentionParts('mail an @Fremde', ['Lena'])).toEqual([
      { text: 'mail an @Fremde', mention: false },
    ]);
  });
});

describe('boardCount', () => {
  it('counts all cards of the board', () => {
    const card = { id: 'a' } as never;
    expect(
      boardCount({
        columns: { open: [card], in_progress: [], waiting_approval: [card], done: [] },
      }),
    ).toBe(2);
  });
});
