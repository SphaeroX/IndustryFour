import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: ROOT });

async function importErrors(code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: ROOT + 'tools/audit/probe.ts' });
  return (result?.messages ?? []).filter((message) => message.ruleId === 'no-restricted-imports')
    .length;
}

// Task_04: the audit program checks the chain with its own implementation of
// the hash rule, so it must not borrow code from the application it checks.
describe('audit boundary (ESLint)', () => {
  it('forbids the audit program to import application or core code', async () => {
    for (const source of [
      '../../apps/server/src/events/event-hash.ts',
      '../../packages/core/src/index.ts',
      '@industryfour/core',
      '@industryfour/server',
    ]) {
      expect(await importErrors(`import '${source}';\n`), source).toBe(1);
    }
  });

  it('allows the database driver, node modules and its own files', async () => {
    for (const source of ['pg', 'node:crypto', './chain-verifier.ts']) {
      expect(await importErrors(`import '${source}';\n`), source).toBe(0);
    }
  });
});
