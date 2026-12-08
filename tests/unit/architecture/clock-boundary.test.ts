import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: ROOT });

async function clockErrors(filePath: string, code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: ROOT + filePath });
  return (result?.messages ?? []).filter((message) => message.ruleId === 'no-restricted-syntax')
    .length;
}

// Rule 3 (Roadmap/README.md): time only through the clock interface.
describe('clock boundary (ESLint)', () => {
  it('forbids reading the system time in server, core and web code', async () => {
    for (const file of [
      'apps/server/src/probe.ts',
      'packages/core/src/probe.ts',
      'apps/web/src/probe.ts',
      'tools/audit/probe.ts',
    ]) {
      expect(await clockErrors(file, 'export const a = Date.now();\n'), file).toBe(1);
      expect(await clockErrors(file, 'export const b = new Date();\n'), file).toBe(1);
    }
  });

  it('allows dates built from a given value and the one system clock file', async () => {
    expect(
      await clockErrors('apps/server/src/probe.ts', "export const c = new Date('2026-12-08');\n"),
    ).toBe(0);
    expect(
      await clockErrors(
        'apps/server/src/clock/system-clock.ts',
        'export const d = new Date();\nexport const e = Date.now();\n',
      ),
    ).toBe(0);
  });
});
