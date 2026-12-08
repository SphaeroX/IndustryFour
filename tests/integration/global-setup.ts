import { migrate, recreateDatabase } from '../../apps/server/src/db/migrate.ts';
import { TEST_DATABASE, testAppUrl, testAuditUrl, testOwnerUrl } from '../support/database.ts';
import { env } from '../support/env.ts';

/** Fresh test database for every run: recreate, then apply all migrations. */
export default async function setup(): Promise<void> {
  await recreateDatabase(env('DATABASE_URL'), TEST_DATABASE);
  await migrate(testOwnerUrl(), testAppUrl(), testAuditUrl());
}
