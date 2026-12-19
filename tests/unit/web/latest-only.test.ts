import { describe, expect, it } from 'vitest';
import { latestOnly } from '../../../apps/web/src/lib/latest-only.ts';

// Nachprüfung Leitstand: polled answers can overtake each other under load; an
// answer from before a newer request (e.g. still "Lauf 1" after a new run) must
// not overwrite what the newer request brings.

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('latestOnly', () => {
  it('drops an answer that arrives after a newer request was started', async () => {
    const applied: string[] = [];
    const first = deferred<string>();
    const second = deferred<string>();
    const answers = [first.promise, second.promise];
    const load = latestOnly(
      () => answers.shift()!,
      (value) => applied.push(value),
    );

    const a = load();
    const b = load();
    second.resolve('Lauf 2');
    await b;
    first.resolve('Lauf 1');
    await a;

    expect(applied).toEqual(['Lauf 2']);
  });

  it('applies every answer when requests do not overlap', async () => {
    const applied: number[] = [];
    let n = 0;
    const load = latestOnly(
      async () => ++n,
      (value) => applied.push(value),
    );
    await load();
    await load();
    expect(applied).toEqual([1, 2]);
  });
});
