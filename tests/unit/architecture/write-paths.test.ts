import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Task_04: every change to business data runs through an action of the
// catalogue, and every event through appendEvent(). This check finds each
// write in the server code and compares it with the allowed places.
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SERVER_SRC = join(ROOT, 'apps/server/src');

const TABLES = [
  ...readFileSync(join(SERVER_SRC, 'db/schema.ts'), 'utf8').matchAll(
    /export const (\w+) = pgTable\('(\w+)'/g,
  ),
].map(([, variable, table]) => ({ variable: variable!, table: table! }));

interface Write {
  file: string;
  table: string;
}

/** All writes in one source file: Drizzle calls on a table and raw SQL. */
function writesIn(file: string, source: string): Write[] {
  return TABLES.flatMap(({ variable, table }) => {
    const drizzle = new RegExp(`\\.(insert|update|delete)\\(\\s*${variable}\\s*\\)`, 'g');
    const raw = new RegExp(`\\b(insert\\s+into|update|delete\\s+from)\\s+${table}\\b`, 'gi');
    return [...source.matchAll(drizzle), ...source.matchAll(raw)].map(() => ({ file, table }));
  });
}

/** Where a write to a table may stand (paths relative to apps/server/src). */
function isAllowed({ file, table }: Write): boolean {
  if (table === 'events') return file === 'events/event-store.ts';
  // Sessions are technical state, not business data (documented exception).
  if (table === 'sessions') return file === 'auth/sessions.ts';
  return /^[a-z-]+\/actions\/[a-z-]+\.ts$/.test(file);
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

describe('write paths of the server', () => {
  it('changes business data only in actions and events only in the event store', () => {
    const writes = sourceFiles(SERVER_SRC).flatMap((path) =>
      writesIn(relative(SERVER_SRC, path).replaceAll('\\', '/'), readFileSync(path, 'utf8')),
    );
    expect(writes.length).toBeGreaterThan(0);
    expect(writes.filter((write) => !isAllowed(write))).toEqual([]);
  });

  it('knows every table of the schema', () => {
    expect(TABLES.map(({ table }) => table)).toEqual(
      expect.arrayContaining(['tenants', 'actors', 'credentials', 'sessions', 'events']),
    );
  });

  it('notices a direct write outside an action (counter-test)', () => {
    const probe = [
      'await db.insert(actors).values(row);',
      'await tx.update(tenants).set({ name });',
      "await client.query('delete from credentials where actor_id = $1', [id]);",
      'await sql`insert into events (id) values (${id})`;',
    ].join('\n');
    const writes = writesIn('tenants/tenant-repository.ts', probe);
    expect(writes.map(({ table }) => table).sort()).toEqual([
      'actors',
      'credentials',
      'events',
      'tenants',
    ]);
    expect(writes.filter(isAllowed)).toEqual([]);
  });

  it('allows the event store, the session file and action files', () => {
    expect(isAllowed({ file: 'events/event-store.ts', table: 'events' })).toBe(true);
    expect(isAllowed({ file: 'tenants/actions/create-tenant.ts', table: 'events' })).toBe(false);
    expect(isAllowed({ file: 'auth/sessions.ts', table: 'sessions' })).toBe(true);
    expect(isAllowed({ file: 'actors/actions/create-actor.ts', table: 'credentials' })).toBe(true);
  });

  it('ignores hash updates and HTTP routes that only share a method name', () => {
    expect(
      writesIn(
        'auth/sessions.ts',
        "createHash('sha256').update(token);\napp.delete('/api/session', handler);",
      ),
    ).toEqual([]);
  });
});
