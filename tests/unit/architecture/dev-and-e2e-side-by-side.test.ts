import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfigFromFile, resolveConfig } from 'vite';
import playwrightConfig from '../../../playwright.config.ts';

/**
 * `npm run dev` (5173) and the browser tests (5174) run side by side. Vite 8
 * refuses a second dev server of the same project (`vite:command-lock`); its lock
 * lives in `<cacheDir>/lock`. The browser tests therefore get a cache directory of
 * their own, so neither the lock nor the pre-bundled dependencies are shared,
 * and the lock stays on for both (no --bypass-lock).
 */
const ROOT = path.resolve(import.meta.dirname, '../../..');
const VITE_CONFIG = path.join(ROOT, 'apps/web/vite.config.ts');

async function cacheDirWith(env: Record<string, string | undefined>) {
  const saved = { ...process.env };
  try {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    const loaded = await loadConfigFromFile({ command: 'serve', mode: 'development' }, VITE_CONFIG);
    const resolved = await resolveConfig(
      { ...loaded!.config, configFile: false },
      'serve',
      'development',
    );
    return path.resolve(resolved.cacheDir);
  } finally {
    process.env = saved;
  }
}

function e2eViteServer() {
  const servers = [playwrightConfig.webServer ?? []].flat();
  const vite = servers.find((server) => server.command.includes('vite'));
  expect(vite, 'the browser tests start a Vite dev server').toBeDefined();
  return vite!;
}

describe('dev server and browser tests side by side', () => {
  afterEach(() => {
    delete process.env.WEB_CACHE_DIR;
  });

  it('gives the Vite server of the browser tests its own cache directory', async () => {
    const env = e2eViteServer().env ?? {};
    expect(env.WEB_CACHE_DIR, 'WEB_CACHE_DIR of the e2e Vite server').toBeTruthy();

    const dev = await cacheDirWith({ WEB_CACHE_DIR: undefined });
    const e2e = await cacheDirWith({ WEB_CACHE_DIR: env.WEB_CACHE_DIR });
    expect(e2e).not.toBe(dev);
    // Neither one lies inside the other (the lock folder is <cacheDir>/lock).
    expect(e2e.startsWith(dev + path.sep)).toBe(false);
    expect(dev.startsWith(e2e + path.sep)).toBe(false);
  });

  it('keeps the process lock on for both instances', () => {
    expect(e2eViteServer().command).not.toContain('--bypass-lock');
  });

  it('counter-check: without its own cache directory both would share one lock', async () => {
    const first = await cacheDirWith({ WEB_CACHE_DIR: undefined });
    const second = await cacheDirWith({ WEB_CACHE_DIR: undefined });
    expect(second).toBe(first);
  });
});
