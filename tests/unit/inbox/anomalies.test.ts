import { describe, expect, it } from 'vitest';
import {
  DECISION_SETTINGS_DEFAULTS,
  detectBudgetBurn,
  detectHandoffs,
  detectToolLoop,
  hourWindow,
  validateDecisionSettings,
} from '../../../packages/core/src/inbox/anomalies.ts';

// Task_14: the system finds anomalies from events and runs with fixed rules.
// Every example below is worked out by hand.

const call = (name: string, input: Record<string, unknown> = {}) => ({ name, input });

describe('detectToolLoop', () => {
  it('finds four identical calls in a row with the default threshold', () => {
    const calls = [
      call('task.view', { taskId: 'a' }),
      call('message.read'),
      call('message.read'),
      call('message.read'),
      call('message.read'),
      call('task.accept', { taskId: 'a' }),
    ];
    expect(detectToolLoop(calls, 4)).toEqual({ tool: 'message.read', count: 4 });
  });

  it('does not count calls of the same tool with different inputs', () => {
    const calls = [
      call('task.view', { taskId: 'a' }),
      call('task.view', { taskId: 'b' }),
      call('task.view', { taskId: 'c' }),
      call('task.view', { taskId: 'd' }),
    ];
    expect(detectToolLoop(calls, 4)).toBeNull();
  });

  it('treats the same input in another key order as the same call', () => {
    const calls = [
      call('message.send', { recipientId: 'x', body: 'Hallo' }),
      call('message.send', { body: 'Hallo', recipientId: 'x' }),
      call('message.send', { recipientId: 'x', body: 'Hallo' }),
    ];
    expect(detectToolLoop(calls, 3)).toEqual({ tool: 'message.send', count: 3 });
  });

  it('stays quiet below the threshold and reports the longest run', () => {
    const three = [call('message.read'), call('message.read'), call('message.read')];
    expect(detectToolLoop(three, 4)).toBeNull();
    const mixed = [
      ...three,
      call('task.view', { taskId: 'a' }),
      ...three,
      call('message.read'),
      call('message.read'),
    ];
    expect(detectToolLoop(mixed, 4)).toEqual({ tool: 'message.read', count: 5 });
  });
});

describe('detectBudgetBurn', () => {
  const settings = { burnFactor: 3, burnMinimumMicros: 500_000 };

  it('reports an hour that costs more than three times the average hour', () => {
    // 24 h before: 2.40 $ → 0.10 $ an hour on average; last hour 0.60 $ > 3 × 0.10 $.
    expect(
      detectBudgetBurn({ lastHourMicros: 600_000, previousDayMicros: 2_400_000 }, settings),
    ).toEqual({ lastHourMicros: 600_000, averageHourMicros: 100_000 });
  });

  it('stays quiet at exactly the factor', () => {
    // Average 0.20 $, last hour 0.60 $ = 3 × 0.20 $: not more.
    expect(
      detectBudgetBurn({ lastHourMicros: 600_000, previousDayMicros: 4_800_000 }, settings),
    ).toBeNull();
  });

  it('ignores small amounts even with no spending before', () => {
    expect(
      detectBudgetBurn({ lastHourMicros: 400_000, previousDayMicros: 0 }, settings),
    ).toBeNull();
    expect(detectBudgetBurn({ lastHourMicros: 500_000, previousDayMicros: 0 }, settings)).toEqual({
      lastHourMicros: 500_000,
      averageHourMicros: 0,
    });
  });
});

describe('detectHandoffs', () => {
  it('reports a task passed on at the threshold without being accepted', () => {
    expect(detectHandoffs({ asked: 4, accepted: false }, 4)).toEqual({ handoffs: 4 });
    expect(detectHandoffs({ asked: 3, accepted: false }, 4)).toBeNull();
    expect(detectHandoffs({ asked: 9, accepted: true }, 4)).toBeNull();
  });
});

describe('hourWindow', () => {
  it('takes the last full hour of the company clock and the 24 hours before it', () => {
    const window = hourWindow(new Date('2026-12-09T14:37:12Z'));
    expect(window.hourStart.toISOString()).toBe('2026-12-09T13:00:00.000Z');
    expect(window.hourEnd.toISOString()).toBe('2026-12-09T14:00:00.000Z');
    expect(window.dayStart.toISOString()).toBe('2026-12-08T13:00:00.000Z');
  });
});

describe('validateDecisionSettings', () => {
  it('has cautious defaults', () => {
    expect(DECISION_SETTINGS_DEFAULTS).toEqual({
      toolLoopThreshold: 4,
      burnFactor: 3,
      burnMinimumMicros: 500_000,
      handoffThreshold: 4,
      riskActions: [],
    });
  });

  it('accepts changed thresholds and refuses ones that would switch a rule off', () => {
    expect(
      validateDecisionSettings({ toolLoopThreshold: 6, riskActions: ['message.send'] }, [
        'message.send',
      ]).ok,
    ).toBe(true);
    expect(validateDecisionSettings({ toolLoopThreshold: 1 }, []).ok).toBe(false);
    expect(validateDecisionSettings({ burnFactor: 1 }, []).ok).toBe(false);
    expect(validateDecisionSettings({ handoffThreshold: 0 }, []).ok).toBe(false);
    expect(validateDecisionSettings({ riskActions: ['nope.do'] }, ['message.send'])).toEqual({
      ok: false,
      errors: { riskActions: 'not_found' },
    });
  });
});
