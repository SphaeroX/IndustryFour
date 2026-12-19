import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startInboxSweep } from '../../../apps/server/src/inbox/inbox-sweep.ts';

// The background inbox run (classification, then anomalies) must not start a
// second round while the first is still working: under load the rounds would
// pile up and could classify the same message twice.
describe('background inbox run', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('skips a tick while the previous round is still running', async () => {
    let finish: () => void = () => {};
    const round = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const stop = startInboxSweep(round, 1_000, () => {});

    await vi.advanceTimersByTimeAsync(1_000);
    expect(round).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(round).toHaveBeenCalledTimes(1);

    finish();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(round).toHaveBeenCalledTimes(2);
    stop();
  });

  it('runs again after a failed round and reports the error', async () => {
    const onError = vi.fn();
    const round = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined);
    const stop = startInboxSweep(round, 1_000, onError);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(round).toHaveBeenCalledTimes(2);
    stop();
  });

  it('stops ticking once stopped', async () => {
    const round = vi.fn().mockResolvedValue(undefined);
    const stop = startInboxSweep(round, 1_000, () => {});
    stop();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(round).not.toHaveBeenCalled();
  });
});
