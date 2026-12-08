import { describe, expect, it } from 'vitest';
import { migrate } from '../../../apps/server/src/db/migrate.ts';
import { testAppUrl, testOwnerUrl } from '../../support/database.ts';

describe('migrate', () => {
  it('applies nothing on a second run', async () => {
    expect(await migrate(testOwnerUrl(), testAppUrl())).toEqual([]);
  });

  it('refuses an application URL with another role', async () => {
    await expect(migrate(testOwnerUrl(), testOwnerUrl())).rejects.toThrow(/industryfour_app/);
  });
});
