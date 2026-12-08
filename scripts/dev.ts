// npm run dev: applies migrations, then starts API server (port 3000, restarts on change)
// and the web UI dev server (port 5173, proxies /api). Stop with Ctrl+C.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { migrate } from '../apps/server/src/db/migrate.ts';
import { requireEnv } from '../apps/server/src/config.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
else throw new Error('No .env found. Copy .env.example to .env first.');

const applied = await migrate(
  requireEnv('DATABASE_URL'),
  requireEnv('APP_DATABASE_URL'),
  process.env.AUDIT_DATABASE_URL,
);
if (applied.length > 0) console.log(`Migrations applied: ${applied.join(', ')}`);

const children: ChildProcess[] = [
  spawn(process.execPath, ['--watch', 'apps/server/src/main.ts'], { stdio: 'inherit' }),
  spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--config', 'apps/web/vite.config.ts'],
    {
      stdio: 'inherit',
      env: { ...process.env, API_PROXY_TARGET: `http://127.0.0.1:${process.env.PORT ?? 3000}` },
    },
  ),
];

function stopAll(code = 0) {
  for (const child of children) if (child.exitCode === null) child.kill();
  process.exitCode = code;
}
for (const child of children) child.on('exit', (code) => stopAll(code ?? 0));
process.once('SIGINT', () => stopAll());
process.once('SIGTERM', () => stopAll());
