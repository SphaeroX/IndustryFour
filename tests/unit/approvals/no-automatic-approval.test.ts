import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Task_28 (root AGENTS.md: money and staff are always decided by a human): no
// product code grants a single approval in place of a human, not even for the
// simulation or a comparison firm. The rule firm makes do with standing
// approvals. Only these places name the action `approval.approve`; each runs
// it as a human or forbids it:
const ALLOWED: Record<string, string> = {
  // Defines the action; it refuses anyone but the human decider named in the request.
  'apps/server/src/approvals/actions/decide-approval.ts': 'definition',
  // The button of the person signed in (decider from the session, never from the body).
  'apps/server/src/app.ts': 'route of the signed-in human',
  // Seed of the demo company (Nacharbeit Demo-Firma): its history is decided by the
  // demo's human top, as the demo story says; never in a company of a user.
  'apps/server/src/demo/demo-tenant.ts': 'history of the demo company',
  // Names it only to forbid it: no agent ever gets the tool.
  'packages/core/src/agents/agent-runtime.ts': 'forbidden tools of agents',
};

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('no automatic approval in the product', () => {
  it('calls `approval.approve` only where a human decides', () => {
    const callers = [...sources(join(ROOT, 'apps')), ...sources(join(ROOT, 'packages'))]
      .filter((path) => readFileSync(path, 'utf8').includes("'approval.approve'"))
      .map((path) => relative(ROOT, path).replaceAll('\\', '/'))
      .sort();
    expect(callers).toEqual(Object.keys(ALLOWED).sort());
  });

  it('has no rule that decides approvals ("always", "from an amount", "never")', () => {
    const offenders = [...sources(join(ROOT, 'apps')), ...sources(join(ROOT, 'packages'))]
      .filter((path) =>
        /auto[-_ ]?approv|approveAutomatically|autoDecide/i.test(readFileSync(path, 'utf8')),
      )
      .map((path) => relative(ROOT, path).replaceAll('\\', '/'));
    expect(offenders).toEqual([]);
  });
});
