// Audit program: npm run audit:verify [-- --tenant <id>]
// Recomputes the hash chain of one or all tenants from the database without
// starting the application. Reads with its own read-only role
// (AUDIT_DATABASE_URL, role industryfour_audit; Task_06), never as the owner. Exit code 0: all chains intact,
// 1: at least one break (first break per tenant is printed), 2: could not check.
import { parseArgs } from 'node:util';
import { verifyDatabase } from './verify-database.ts';

const { values } = parseArgs({
  options: { tenant: { type: 'string' }, 'database-url': { type: 'string' } },
});
const url = values['database-url'] ?? process.env.AUDIT_DATABASE_URL;
if (!url) {
  console.error('AUDIT_DATABASE_URL is missing (see .env.example) or pass --database-url.');
  process.exit(2);
}

try {
  const results = await verifyDatabase(url, values.tenant ? { tenantId: values.tenant } : {});
  let broken = 0;
  for (const result of results) {
    if (result.ok) {
      console.log(`OK      tenant ${result.tenantId}: ${result.events} events`);
    } else {
      broken++;
      const { seq, eventId, problem, expected, found } = result.break;
      console.log(
        `BROKEN  tenant ${result.tenantId}: event ${seq} (${eventId ?? 'missing'}) ${problem}, ` +
          `expected ${expected}, found ${found}`,
      );
    }
  }
  console.log(`${results.length} tenant(s) checked, ${broken} broken chain(s).`);
  process.exit(broken === 0 ? 0 : 1);
} catch (error) {
  console.error(`Audit failed: ${(error as Error).message}`);
  process.exit(2);
}
