import { describe, expect, it } from 'vitest';
import { ensureDatabase } from '../../../scripts/ensure-database.ts';

/** Fake Docker: the port answers only after the given number of compose calls. */
function fakeDocker(reachableAfter: number, exitCodes: number[] = []) {
  const calls: string[][] = [];
  return {
    calls,
    compose: async (args: string[]) => {
      calls.push(args);
      return exitCodes[calls.length - 1] ?? 0;
    },
    canConnect: async () => calls.length >= reachableAfter,
  };
}

describe('ensureDatabase', () => {
  it('starts the container once when its port answers', async () => {
    const docker = fakeDocker(1);
    await ensureDatabase(docker);
    expect(docker.calls).toEqual([['up', '-d', '--wait', 'db']]);
  });

  it('recreates a healthy container whose port is not published on the host', async () => {
    const docker = fakeDocker(2);
    await ensureDatabase(docker);
    expect(docker.calls).toEqual([
      ['up', '-d', '--wait', 'db'],
      ['up', '-d', '--wait', '--force-recreate', 'db'],
    ]);
  });

  it('fails when the port stays closed after recreating', async () => {
    const docker = fakeDocker(3);
    await expect(ensureDatabase(docker)).rejects.toThrow(/port/i);
    expect(docker.calls).toHaveLength(2);
  });

  it('fails without recreating when compose itself fails', async () => {
    const docker = fakeDocker(3, [1]);
    await expect(ensureDatabase(docker)).rejects.toThrow(/docker compose/i);
    expect(docker.calls).toHaveLength(1);
  });
});
