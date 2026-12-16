import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadScenarios,
  SCENARIOS_DIR,
  ScenarioLoadError,
} from '../../../apps/server/src/simulation/simulation-service.ts';

// Task_17: scenarios come from files; a faulty file is refused at the load
// with the file and the place named, never started half-read.

const original = JSON.parse(
  readFileSync(join(SCENARIOS_DIR, 'schraubenhersteller.json'), 'utf8'),
) as Record<string, unknown>;
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function folderWith(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'i4-scenarios-'));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return dir;
}

function loadError(dir: string): ScenarioLoadError {
  try {
    loadScenarios(dir);
  } catch (error) {
    if (error instanceof ScenarioLoadError) return error;
    throw error;
  }
  throw new Error('loaded without an error');
}

describe('scenario files', () => {
  it('loads the shipped scenarios with a hash of the file content', () => {
    const loaded = loadScenarios();
    const entry = loaded.get('schraubenhersteller')!;
    expect(entry.scenario.seed).toBe('4711');
    expect(entry.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(entry.file).toBe('schraubenhersteller.json');
  });

  it('the same content gives the same hash, another content another one', () => {
    const a = loadScenarios(folderWith({ 'a.json': original })).get('schraubenhersteller')!;
    const b = loadScenarios(folderWith({ 'b.json': original })).get('schraubenhersteller')!;
    const c = loadScenarios(folderWith({ 'c.json': { ...original, seed: '1' } })).get(
      'schraubenhersteller',
    )!;
    expect(b.hash).toBe(a.hash);
    expect(c.hash).not.toBe(a.hash);
  });

  it('refuses a faulty scenario with the file and the place named', () => {
    const machines = (original.machines as Record<string, unknown>[]).map((machine, index) =>
      index === 1 ? { ...machine, capacityPerHour: -4 } : machine,
    );
    const error = loadError(folderWith({ 'kaputt.json': { ...original, machines } }));
    expect(error.file).toBe('kaputt.json');
    expect(error.path).toBe('machines[1].capacityPerHour');
    expect(error.message).toContain('kaputt.json');
  });

  it('refuses a file that is no JSON', () => {
    expect(loadError(folderWith({ 'halb.json': '{ "format": 1,' })).file).toBe('halb.json');
  });

  it('refuses a second scenario with the same code', () => {
    const error = loadError(folderWith({ 'a.json': original, 'b.json': original }));
    expect(error.path).toBe('code');
  });

  it('refuses another time zone than the one of the companies', () => {
    const start = { ...(original.start as object), timeZone: 'America/New_York' };
    expect(loadError(folderWith({ 'a.json': { ...original, start } })).path).toBe('start.timeZone');
  });
});
