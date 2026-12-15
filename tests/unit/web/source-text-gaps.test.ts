import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FALLBACK_REASONS, FIGURE_METRICS, manualClock, TASK_STATES } from '@industryfour/core';
import { allowAll } from '../../../apps/server/src/actions/catalog.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';
import { en } from '../../../apps/web/src/i18n/messages.en.ts';

// Gap test (Nachprüfung der Demo-Firma, Befund 1): every event the server can
// record may come back as a source of a chat answer, with its name as title.
// Each needs a text in both languages, as do task states and figures.

const SERVER = join(import.meta.dirname, '../../../apps/server/src');

function serverFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return serverFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

/** Events written straight through `appendEvent`, outside the catalog. */
function directEventNames(): string[] {
  const names: string[] = [];
  for (const file of serverFiles(SERVER)) {
    if (file.endsWith('event-store.ts') || file.endsWith('catalog.ts')) continue;
    const source = readFileSync(file, 'utf8');
    for (const call of source.matchAll(/appendEvent\([^{]*\{\s*name:\s*([^,\n]+)/g)) {
      const literal = /^'([a-z_]+\.[a-z_]+)'$/.exec(call[1]!.trim());
      expect(literal, `${file}: event name must be a literal`).not.toBeNull();
      names.push(literal![1]!);
    }
  }
  return names;
}

function serverEventNames(): string[] {
  const catalog = buildActionCatalog({
    clock: manualClock('2026-12-15T08:00:00.000Z'),
    authorize: allowAll,
  });
  const declared = catalog.describe().flatMap((action) => action.events);
  return [...new Set([...declared, ...directEventNames()])].sort();
}

const both = { de: de as Record<string, string>, en: en as Record<string, string> };

describe('texts for chat sources', () => {
  it('finds the events of the catalog and the ones written directly', () => {
    const names = serverEventNames();
    expect(names).toContain('task.created');
    expect(names).toContain('actor.logged_in');
    expect(names).toContain('knowledge.searched');
  });

  it('has a kind text for every event the server can record', () => {
    for (const [language, messages] of Object.entries(both)) {
      const missing = serverEventNames().filter((name) => !(`event.kind.${name}` in messages));
      expect(missing, language).toEqual([]);
    }
  });

  it('has a text for every task state and every figure', () => {
    for (const [language, messages] of Object.entries(both)) {
      for (const state of TASK_STATES)
        expect(messages, language).toHaveProperty([`tasks.state.${state}`]);
      for (const figure of FIGURE_METRICS)
        expect(messages, language).toHaveProperty([`chat.figure.${figure}`]);
    }
  });

  it('has a text for every reason a message lands with the fallback person', () => {
    for (const [language, messages] of Object.entries(both)) {
      for (const reason of FALLBACK_REASONS) {
        expect(messages, language).toHaveProperty([`mail.fallback.${reason}`]);
      }
    }
  });
});
