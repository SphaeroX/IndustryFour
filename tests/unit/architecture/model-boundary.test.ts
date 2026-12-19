import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Task_09, the data-protection promise: no part of the application talks to a
// model provider except the connectors of the model layer. This check reads
// every source file of the application and fails on a provider address, a
// provider endpoint, a provider library, a provider key or an outbound `fetch`
// anywhere else. The counter-test below proves that it finds each of them.
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SOURCE_DIRS = ['apps', 'packages', 'scripts', 'tools'];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', '.vite']);
const SOURCE_FILE = /\.(ts|tsx|js|mjs|cjs|jsx)$/;

/** The only folder that may contact a provider. */
const CONNECTORS = 'apps/server/src/models/connectors/';
/** The only file that reads keys from the environment. */
const KEY_READER = 'apps/server/src/models/connectors/connector-config.ts';
/** Who may import the connectors: the model layer and the composition root. */
const MAY_IMPORT_CONNECTORS = /^apps\/server\/src\/(models\/|app\.ts$)/;

interface Finding {
  file: string;
  rule: string;
  match: string;
}

const RULES: { rule: string; pattern: RegExp; allowed: (file: string) => boolean }[] = [
  {
    rule: 'provider address',
    pattern:
      /\b(api\.anthropic\.com|api\.deepseek\.com|api\.openai\.com|generativelanguage\.googleapis\.com|api\.mistral\.ai|api\.cohere\.(ai|com)|openrouter\.ai|api\.groq\.com|api\.together\.xyz)\b/gi,
    allowed: (file) => file.startsWith(CONNECTORS),
  },
  {
    rule: 'provider endpoint',
    pattern: /\/v1\/messages\b|\/chat\/completions\b|\/v1\/completions\b|\/api\/generate\b/g,
    allowed: (file) => file.startsWith(CONNECTORS),
  },
  {
    rule: 'local model port',
    pattern: /:11434\b/g,
    allowed: (file) => file.startsWith(CONNECTORS),
  },
  {
    rule: 'provider library',
    pattern:
      /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"](@anthropic-ai\/[^'"]*|openai|ollama|@google\/generative-ai|@google\/genai|@mistralai\/[^'"]*|cohere-ai|langchain|@langchain\/[^'"]*|ai|@ai-sdk\/[^'"]*)['"]/g,
    allowed: () => false,
  },
  {
    rule: 'provider key',
    // Reading a key from the environment; a mention in a text or comment is fine.
    pattern:
      /\benv\s*(?:\.\s*|\[\s*['"])(ANTHROPIC_API_KEY|OPENAI_API_KEY|LOCAL_MODEL_API_KEY|CLAUDE_API_KEY)\b/g,
    allowed: (file) => file === KEY_READER,
  },
  {
    rule: 'outbound fetch in the server',
    pattern: /\bfetch\s*\(/g,
    allowed: (file) => !file.startsWith('apps/server/') || file.startsWith(CONNECTORS),
  },
  {
    rule: 'connector import',
    pattern: /from\s+['"][^'"]*models\/connectors\/[^'"]*['"]/g,
    allowed: (file) => MAY_IMPORT_CONNECTORS.test(file),
  },
];

/** All violations of the model boundary in one file (path relative to the repository). */
function boundaryFindings(file: string, source: string): Finding[] {
  return RULES.flatMap(({ rule, pattern, allowed }) =>
    allowed(file)
      ? []
      : [...source.matchAll(pattern)].map((match) => ({ file, rule, match: match[0] })),
  );
}

const PROVIDER_PACKAGES =
  /^(@anthropic-ai\/.*|openai|ollama|@google\/generative-ai|@google\/genai|@mistralai\/.*|cohere-ai|langchain|@langchain\/.*|ai|@ai-sdk\/.*)$/;

function files(dir: string, match: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP_DIRS.has(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path, match);
    return match.test(entry.name) ? [path] : [];
  });
}

const rel = (path: string) => relative(ROOT, path).replaceAll('\\', '/');

describe('model boundary: only the model layer talks to a model provider', () => {
  it('finds no provider address, endpoint, library, key or fetch outside the connectors', () => {
    const sources = SOURCE_DIRS.flatMap((dir) => files(join(ROOT, dir), SOURCE_FILE));
    expect(sources.length).toBeGreaterThan(50);
    const findings = sources.flatMap((path) =>
      boundaryFindings(rel(path), readFileSync(path, 'utf8')),
    );
    expect(findings).toEqual([]);
  });

  it('depends on no provider library in any package.json', () => {
    const manifests = [
      join(ROOT, 'package.json'),
      ...SOURCE_DIRS.flatMap((dir) => files(join(ROOT, dir), /^package\.json$/)),
    ];
    const names = manifests.flatMap((path) => {
      const manifest = JSON.parse(readFileSync(path, 'utf8')) as Record<
        string,
        Record<string, string> | undefined
      >;
      return [
        'dependencies',
        'devDependencies',
        'optionalDependencies',
        'peerDependencies',
      ].flatMap((field) => Object.keys(manifest[field] ?? {}));
    });
    expect(names.filter((name) => PROVIDER_PACKAGES.test(name))).toEqual([]);
  });

  it('really contains the connectors it protects', () => {
    const connectors = files(join(ROOT, CONNECTORS), SOURCE_FILE).map(rel);
    expect(connectors).toEqual(
      expect.arrayContaining([
        `${CONNECTORS}claude.ts`,
        `${CONNECTORS}local.ts`,
        `${CONNECTORS}http.ts`,
        KEY_READER,
      ]),
    );
  });
});

describe('model boundary: counter-test (the check finds what it must find)', () => {
  it('flags every kind of provider contact outside the model layer', () => {
    const source = [
      "import Anthropic from '@anthropic-ai/sdk';",
      "import OpenAI from 'openai';",
      "const ollama = await import('ollama');",
      "await fetch('https://api.anthropic.com/v1/messages', {});",
      "const local = 'http://127.0.0.1:11434/v1/chat/completions';",
      'const key = process.env.ANTHROPIC_API_KEY;',
      "import { createClaudeConnector } from '../models/connectors/claude.ts';",
    ].join('\n');
    const rules = boundaryFindings('apps/server/src/tasks/sneaky.ts', source).map(
      (finding) => finding.rule,
    );
    expect(new Set(rules)).toEqual(
      new Set([
        'provider library',
        'provider address',
        'provider endpoint',
        'local model port',
        'provider key',
        'outbound fetch in the server',
        'connector import',
      ]),
    );
  });

  it('flags provider addresses in the browser app and in packages/core too', () => {
    expect(
      boundaryFindings(
        'apps/web/src/pages/x.tsx',
        "fetch('https://api.openai.com/v1/chat/completions')",
      ),
    ).toHaveLength(2);
    expect(
      boundaryFindings('packages/core/src/x.ts', "const url = 'https://api.anthropic.com';"),
    ).toHaveLength(1);
    // Task_31: DeepSeek is a provider too.
    expect(
      boundaryFindings('apps/server/src/chat/x.ts', "const url = 'https://api.deepseek.com';"),
    ).toHaveLength(1);
  });

  it('allows the same inside the connectors and nothing more', () => {
    const inside = "await fetch(`${base}/v1/messages`, { headers: { 'x-api-key': key } });";
    expect(boundaryFindings(`${CONNECTORS}claude.ts`, inside)).toEqual([]);
    // The key is read in one file only, and no library is allowed even there.
    expect(
      boundaryFindings(`${CONNECTORS}claude.ts`, 'process.env.ANTHROPIC_API_KEY'),
    ).toHaveLength(1);
    expect(
      boundaryFindings(`${CONNECTORS}claude.ts`, "import x from '@anthropic-ai/sdk';"),
    ).toHaveLength(1);
    // The web client may call its own API with fetch.
    expect(boundaryFindings('apps/web/src/api/client.ts', "await fetch('/api/session')")).toEqual(
      [],
    );
  });
});
