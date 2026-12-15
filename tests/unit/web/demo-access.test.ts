import { describe, expect, it } from 'vitest';
import { listSegments } from '../../../apps/web/src/lib/demo-access.ts';

// Nacharbeit Demo-Firma: the accounts of the demo in one sentence of the login hint.
describe('list of demo accounts', () => {
  it('joins one, two or more entries like a sentence', () => {
    expect(listSegments(['a'], 'und')).toEqual([{ item: 'a' }]);
    expect(listSegments(['a', 'b'], 'und')).toEqual([
      { item: 'a' },
      { text: ' und ' },
      { item: 'b' },
    ]);
    expect(listSegments(['a', 'b', 'c'], 'and')).toEqual([
      { item: 'a' },
      { text: ', ' },
      { item: 'b' },
      { text: ' and ' },
      { item: 'c' },
    ]);
    expect(listSegments([], 'und')).toEqual([]);
  });
});
