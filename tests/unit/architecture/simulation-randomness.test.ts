import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: ROOT });
const RULES = ['no-restricted-properties', 'no-restricted-imports'];

async function randomErrors(filePath: string, code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: ROOT + filePath });
  return (result?.messages ?? []).filter((message) => RULES.includes(message.ruleId ?? '')).length;
}

// Task_17: the outside world of the simulation draws only from the seeded
// streams (streamFor), never from the system's randomness or a stopwatch;
// otherwise the same seed would not give the same run.
describe('randomness boundary of the simulation (ESLint)', () => {
  const files = ['packages/core/src/simulation/probe.ts', 'apps/server/src/simulation/probe.ts'];

  it('forbids system randomness and the stopwatch in the simulation code', async () => {
    for (const file of files) {
      expect(await randomErrors(file, 'export const a = Math.random();\n'), file).toBe(1);
      expect(
        await randomErrors(file, 'export const b = crypto.getRandomValues(new Uint8Array(4));\n'),
        file,
      ).toBe(1);
      expect(await randomErrors(file, 'export const c = performance.now();\n'), file).toBe(1);
    }
    expect(
      await randomErrors(
        'apps/server/src/simulation/probe.ts',
        "import { randomInt } from 'node:crypto';\nexport const d = randomInt(6);\n",
      ),
    ).toBe(1);
  });

  it('allows a hash in the simulation and randomness elsewhere (counter-check)', async () => {
    expect(
      await randomErrors(
        'apps/server/src/simulation/probe.ts',
        "import { createHash } from 'node:crypto';\nexport const e = createHash('sha256');\n",
      ),
    ).toBe(0);
    expect(
      await randomErrors('apps/server/src/agents/probe.ts', 'export const f = Math.random();\n'),
    ).toBe(0);
  });
});
