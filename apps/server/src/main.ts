import { buildApp } from './app.ts';
import { loadServerConfig } from './config.ts';

const config = loadServerConfig();
const app = await buildApp({
  appDatabaseUrl: config.appDatabaseUrl,
  secureCookies: config.secureCookies,
  logger: true,
  deadlineSweep: true,
  settleOrphanedReservations: true,
  // Task_12: the wake tick of the agent runtime.
  agentRuntime: { tick: true },
  // Development only: script the test model from the browser (docs/testing.md).
  devTestModelScript:
    process.env.I4_DEV_TEST_MODEL_SCRIPT === '1' && process.env.NODE_ENV !== 'production',
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

await app.listen({ host: config.host, port: config.port });
