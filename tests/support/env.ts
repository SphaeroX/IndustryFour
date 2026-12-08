import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Loads .env, or the local development defaults from .env.example when there is no .env. */
export function loadTestEnv(): void {
  if (process.env.DATABASE_URL && process.env.APP_DATABASE_URL) return;
  const file = existsSync(ROOT + '.env') ? ROOT + '.env' : ROOT + '.env.example';
  process.loadEnvFile(file);
}

export function env(name: string): string {
  loadTestEnv();
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing in .env / .env.example`);
  return value;
}
