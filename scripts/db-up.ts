// npm run db:up: starts the PostgreSQL container and checks that the host can reach it.
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { ensureDatabase } from './ensure-database.ts';

const port = Number(process.env.POSTGRES_PORT || 5432);

function compose(args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['compose', ...args], { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

function tryPort(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port, timeout: 1000 });
    const finish = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function canConnect(): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    if (await tryPort()) return true;
    await sleep(500);
  }
  return false;
}

try {
  await ensureDatabase({ compose, canConnect });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
