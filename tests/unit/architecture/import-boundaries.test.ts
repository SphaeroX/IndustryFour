import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: ROOT });

async function boundaryErrors(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: ROOT + filePath });
  return (result?.messages ?? [])
    .filter((message) => message.ruleId === 'no-restricted-imports')
    .map((message) => message.message);
}

describe('architecture boundaries (ESLint)', () => {
  it('forbids packages/core to import anything but relative files', async () => {
    for (const source of ['pg', 'node:fs', 'react', '@industryfour/server']) {
      const errors = await boundaryErrors(
        'packages/core/src/probe.ts',
        `import x from '${source}';\nexport { x };\n`,
      );
      expect(errors, source).toHaveLength(1);
    }
    expect(
      await boundaryErrors('packages/core/src/probe.ts', "export * from './index.ts';\n"),
    ).toEqual([]);
  });

  it('forbids the web UI to reach database, server or Node internals', async () => {
    for (const source of ['pg', 'drizzle-orm', 'node:crypto', '../../server/src/app.ts']) {
      const errors = await boundaryErrors(
        'apps/web/src/probe.ts',
        `import x from '${source}';\nexport { x };\n`,
      );
      expect(errors, source).toHaveLength(1);
    }
    expect(
      await boundaryErrors(
        'apps/web/src/probe.ts',
        "import { useState } from 'react';\nimport { OPERATING_MODES } from '@industryfour/core';\nexport { useState, OPERATING_MODES };\n",
      ),
    ).toEqual([]);
  });
});
