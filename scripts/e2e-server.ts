// API server for the browser tests (started by playwright.config.ts): fresh database
// industryfour_e2e on every run, then the normal server on E2E_API_PORT.
// With E2E_DEMO=1 (Nacharbeit Demo-Firma): database industryfour_e2e_demo and the
// demo company switched on, for tests/e2e/demo.spec.ts only.
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../apps/server/src/app.ts';
import { DEMO_DEV_PASSWORD } from '../apps/server/src/demo/demo-config.ts';
import { requireEnv } from '../apps/server/src/config.ts';
import { withDatabaseName } from '../apps/server/src/db/connection-urls.ts';
import { migrate, recreateDatabase } from '../apps/server/src/db/migrate.ts';
import { createTestModel } from '../apps/server/src/models/test-model.ts';

process.loadEnvFile(existsSync('.env') ? '.env' : '.env.example');
const DEMO = process.env.E2E_DEMO === '1';
const DATABASE = DEMO ? 'industryfour_e2e_demo' : 'industryfour_e2e';
const ownerUrl = withDatabaseName(requireEnv('DATABASE_URL'), DATABASE);
const appUrl = withDatabaseName(requireEnv('APP_DATABASE_URL'), DATABASE);

await recreateDatabase(requireEnv('DATABASE_URL'), DATABASE);
await migrate(ownerUrl, appUrl, withDatabaseName(requireEnv('AUDIT_DATABASE_URL'), DATABASE));

// Task_22: the scenarios of the server plus a quiet variant (no customer mails,
// suppliers on time, machines without faults) for tests whose agents run on the
// scripted test model: there only the scripted agent takes model calls.
const source = new URL('../apps/server/scenarios/', import.meta.url);
const scenariosDir = mkdtempSync(join(tmpdir(), 'e2e-scenarios-'));
for (const file of readdirSync(source)) {
  if (file.endsWith('.json')) {
    writeFileSync(join(scenariosDir, file), readFileSync(new URL(file, source)));
  }
}
const quiet = JSON.parse(
  readFileSync(new URL('schraubenhersteller.json', source), 'utf8'),
) as Record<string, unknown> & {
  market: Record<string, unknown>;
  suppliers: Record<string, unknown>[];
  machines: Record<string, unknown>[];
};
delete quiet.$schema;
quiet.code = 'schraubenhersteller-ruhig';
quiet.market.maxMessagesPerDay = 0;
quiet.supplierEvents = [];
for (const supplier of quiet.suppliers) supplier.reliabilityPermille = 1000;
for (const machine of quiet.machines) machine.mtbfHours = 1_000_000;
writeFileSync(join(scenariosDir, 'schraubenhersteller-ruhig.json'), JSON.stringify(quiet));
// Task_25: like the quiet variant, but one customer mail a day of always 16 000
// pieces, and customers who accept every offer (tests/e2e/offers.spec.ts).
const offering = structuredClone(quiet) as typeof quiet & { customers: Record<string, unknown>[] };
offering.code = 'schraubenhersteller-angebote';
offering.market.maxMessagesPerDay = 1;
offering.market.quantitySpreadPermille = 0;
offering.market.offerAcceptBasePermille = 1000;
offering.market.offerPriceTolerancePermille = 1_000_000;
offering.market.offerLateToleranceDays = 100_000;
offering.marketEvents = [];
for (const customer of offering.customers) customer.meanOrderQuantity = 16_000;
writeFileSync(join(scenariosDir, 'schraubenhersteller-angebote.json'), JSON.stringify(offering));
// Task_26: like the offering variant, but the goods arrive the day they leave and
// the customer pays the same day; nobody pays late or complains
// (tests/e2e/fulfilment.spec.ts).
const fulfilling = structuredClone(offering);
fulfilling.code = 'schraubenhersteller-abwicklung';
fulfilling.market.offerShippingDays = 0;
fulfilling.market.paymentTermDays = 0;
fulfilling.market.paymentDelayPermille = 0;
fulfilling.market.complaintScrapPermille = 1000;
fulfilling.market.complaintLateDays = 100_000;
writeFileSync(
  join(scenariosDir, 'schraubenhersteller-abwicklung.json'),
  JSON.stringify(fulfilling),
);

// Task_09: the browser tests never reach a real model, whatever .env says.
const app = await buildApp({
  appDatabaseUrl: appUrl,
  scenariosDir,
  ...(DEMO ? { demoTenant: { password: DEMO_DEV_PASSWORD, testModelOnly: false } } : {}),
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
  // Task_17: steps the companies whose simulation clock runs, at their tempo.
  simulationDriver: true,
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
await app.listen({ host: '127.0.0.1', port: Number(process.env.E2E_API_PORT ?? 3101) });
