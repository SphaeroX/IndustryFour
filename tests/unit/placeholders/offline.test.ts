import dns from 'node:dns';
import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDetector, pseudonymizeText, restorePlaceholders } from '@industryfour/core';
import { CASES, GLOSSARY } from '../../fixtures/placeholders/corpus.ts';

// Task_10: the detection must work without a network connection. Sending the
// text to a cloud service for detection would send exactly what is protected.

const PLACEHOLDER_SRC = fileURLToPath(
  new URL('../../../packages/core/src/placeholders/', import.meta.url),
);

afterEach(() => vi.restoreAllMocks());

describe('placeholders: no network', () => {
  it('detects, replaces and restores with every way to the network blocked', () => {
    const blocked = () => {
      throw new Error('network is blocked in this test');
    };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(blocked);
    const connectSpy = vi.spyOn(net, 'connect').mockImplementation(blocked);
    const socketSpy = vi.spyOn(net, 'createConnection').mockImplementation(blocked);
    const lookupSpy = vi.spyOn(dns, 'lookup').mockImplementation(blocked);

    const detector = createDetector(GLOSSARY);
    for (const corpusCase of CASES) {
      const { text, table } = pseudonymizeText(corpusCase.text, detector, []);
      expect(restorePlaceholders(text, table).ok).toBe(true);
    }
    for (const spy of [fetchSpy, connectSpy, socketSpy, lookupSpy]) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it('is built from the language alone: no package, no node module in the detection', () => {
    const files = readdirSync(PLACEHOLDER_SRC).filter((name) => name.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const source = readFileSync(join(PLACEHOLDER_SRC, name), 'utf8');
      const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map(([, path]) => path!);
      expect(imports.filter((path) => !path.startsWith('.'))).toEqual([]);
      expect(source).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket/);
    }
  });
});
