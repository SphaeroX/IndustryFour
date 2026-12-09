import { buildApp } from './app.ts';
import { loadServerConfig } from './config.ts';

const config = loadServerConfig();
const app = await buildApp({
  appDatabaseUrl: config.appDatabaseUrl,
  secureCookies: config.secureCookies,
  logger: true,
  deadlineSweep: true,
  settleOrphanedReservations: true,
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

await app.listen({ host: config.host, port: config.port });
