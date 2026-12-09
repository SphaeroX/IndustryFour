import { buildApp } from './app.ts';
import { loadServerConfig } from './config.ts';

const config = loadServerConfig();
// Development helpers (test model script, inbound messages): never in production.
const devOnly =
  process.env.I4_DEV_TEST_MODEL_SCRIPT === '1' && process.env.NODE_ENV !== 'production';
const app = await buildApp({
  appDatabaseUrl: config.appDatabaseUrl,
  secureCookies: config.secureCookies,
  logger: true,
  deadlineSweep: true,
  settleOrphanedReservations: true,
  // Task_12: the wake tick of the agent runtime.
  agentRuntime: { tick: true },
  // Development only: script the test model from the browser (docs/testing.md).
  devTestModelScript: devOnly,
  // Task_14: route pending messages and compute anomalies in the background.
  inboxSweep: true,
  devInbound: devOnly,
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

await app.listen({ host: config.host, port: config.port });
