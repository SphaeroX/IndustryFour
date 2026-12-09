// API server for the browser tests (started by playwright.config.ts): fresh database
// industryfour_e2e on every run, then the normal server on E2E_API_PORT.
import { existsSync } from 'node:fs';
import { buildApp } from '../apps/server/src/app.ts';
import { requireEnv } from '../apps/server/src/config.ts';
import { withDatabaseName } from '../apps/server/src/db/connection-urls.ts';
import { migrate, recreateDatabase } from '../apps/server/src/db/migrate.ts';
import { createTestModel } from '../apps/server/src/models/test-model.ts';

process.loadEnvFile(existsSync('.env') ? '.env' : '.env.example');
const DATABASE = 'industryfour_e2e';
const ownerUrl = withDatabaseName(requireEnv('DATABASE_URL'), DATABASE);
const appUrl = withDatabaseName(requireEnv('APP_DATABASE_URL'), DATABASE);

await recreateDatabase(requireEnv('DATABASE_URL'), DATABASE);
await migrate(ownerUrl, appUrl, withDatabaseName(requireEnv('AUDIT_DATABASE_URL'), DATABASE));

// Task_09: the browser tests never reach a real model, whatever .env says.
const app = await buildApp({
  appDatabaseUrl: appUrl,
  secureCookies: false,
  logger: false,
  modelConnectors: {
    claude: createTestModel({
      kind: 'claude',
      status: { available: false, reason: 'missing_key' },
    }),
    local: createTestModel({ kind: 'local', status: { available: false, reason: 'missing_url' } }),
    test: createTestModel(),
  },
  // Task_12: agents run on the scripted test model (tests/e2e/agents.spec.ts).
  agentRuntime: { tick: true },
  devTestModelScript: true,
  devInbound: true,
  // Task_14: anomalies show up within seconds (tests/e2e/inbox.spec.ts).
  inboxSweep: { intervalMs: 2_000 },
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
await app.listen({ host: '127.0.0.1', port: Number(process.env.E2E_API_PORT ?? 3101) });
