import { describe, expect, it } from 'vitest';
import { loadDemoAccess } from '../../../apps/web/src/lib/demo-access.ts';

// Nachprüfung der Demo-Firma: the login page asked once; while the demo was
// still being built, the hint stayed away until a reload.

type Result = { ok: true; data: string } | { ok: false; status: number };

function server(...answers: Result[]) {
  const calls: number[] = [];
  return {
    calls,
    fetch: async () => {
      calls.push(calls.length);
      return answers[Math.min(calls.length - 1, answers.length - 1)]!;
    },
  };
}
const noWait = async () => {};
const building: Result = { ok: false, status: 503 };

describe('loadDemoAccess', () => {
  it('asks again while the demo is being built and stops once it is there', async () => {
    const api = server(building, building, { ok: true, data: 'access' });
    expect(await loadDemoAccess(api.fetch, { wait: noWait })).toBe('access');
    expect(api.calls).toHaveLength(3);
  });

  it('gives up after a few tries and then stays quiet', async () => {
    const api = server(building);
    expect(await loadDemoAccess(api.fetch, { wait: noWait, attempts: 4 })).toBeNull();
    expect(api.calls).toHaveLength(4);
  });

  it('does not ask again when there is no demo or something else went wrong', async () => {
    for (const status of [404, 500, 0]) {
      const api = server({ ok: false, status });
      expect(await loadDemoAccess(api.fetch, { wait: noWait })).toBeNull();
      expect(api.calls).toHaveLength(1);
    }
  });

  it('stops when the page is left', async () => {
    const api = server(building);
    let left = false;
    const wait = async () => {
      left = true;
    };
    expect(await loadDemoAccess(api.fetch, { wait, stopped: () => left })).toBeNull();
    expect(api.calls).toHaveLength(1);
  });
});
