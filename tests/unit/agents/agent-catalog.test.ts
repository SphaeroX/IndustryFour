import { mkdtemp, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  missionPromise,
  parseAgentTemplate,
  PERMISSIONS,
  ROLE_TEMPLATE_CODES,
  SELECTABLE_AGENT_TOOLS,
} from '@industryfour/core';
import {
  AGENT_TEMPLATES_DIR,
  loadAgentCatalog,
} from '../../../apps/server/src/agent-catalog/template-files.ts';

// Task_15: the agent catalog is read from template files with a checked format.

// Task_43 (by order of the user, scenario from idea to sales): five templates
// joined the nine standard agents: hr-lead, it, manufacturing, production-lead
// and sales-lead (docs/research/Task_43-idee-bis-vertrieb.md, gap L1).
const STANDARD = [
  'accounting',
  'consultant',
  'design-engineering',
  'hr-lead',
  'it',
  'maintenance',
  'manufacturing',
  'market-research',
  'marketing',
  'process-engineering',
  'production-lead',
  'project-lead',
  'sales',
  'sales-lead',
];

let temp: string | null = null;
afterEach(async () => {
  if (temp) await rm(temp, { recursive: true, force: true });
  temp = null;
});

async function folderWith(files: Record<string, string>, copy: string[] = []): Promise<string> {
  temp = await mkdtemp(join(tmpdir(), 'agent-templates-'));
  for (const name of copy) await copyFile(join(AGENT_TEMPLATES_DIR, name), join(temp, name));
  for (const [name, text] of Object.entries(files)) await writeFile(join(temp, name), text);
  return temp;
}

describe('the template files of the catalog', () => {
  it('are the standard agents, all valid, in German and English', async () => {
    const catalog = await loadAgentCatalog();
    expect(catalog.problems).toEqual([]);
    expect(catalog.templates.map((template) => template.code).sort()).toEqual(STANDARD);
    for (const template of catalog.templates) {
      for (const field of ['name', 'summary', 'roleTitle', 'mission'] as const) {
        expect(template[field].de, `${template.code} ${field}`).not.toBe('');
        expect(template[field].en, `${template.code} ${field}`).not.toBe('');
      }
    }
  });

  it('name only selectable tools, known role templates and permissions', async () => {
    const { templates } = await loadAgentCatalog();
    for (const template of templates) {
      expect(ROLE_TEMPLATE_CODES, template.code).toContain(template.roleTemplate);
      for (const tool of template.tools) {
        expect(SELECTABLE_AGENT_TOOLS as readonly string[], `${template.code} ${tool}`).toContain(
          tool,
        );
      }
      for (const entry of template.permissions) {
        expect(PERMISSIONS as readonly string[], template.code).toContain(entry.permission);
      }
      expect(template.budget.amountMinor, template.code).toBeGreaterThan(0);
    }
  });

  it('write missions that promise nothing only rights can secure', async () => {
    const { templates } = await loadAgentCatalog();
    for (const template of templates) {
      expect(missionPromise(template.mission.de), template.code).toBeNull();
      expect(missionPromise(template.mission.en), template.code).toBeNull();
    }
    // The check itself catches such sentences.
    expect(missionPromise('Du darfst nie Geld ausgeben.')).not.toBeNull();
    expect(missionPromise('You must never order anything.')).not.toBeNull();
  });

  it('give the consultant read tools only and no write permission', async () => {
    const { templates } = await loadAgentCatalog();
    const consultant = templates.find((template) => template.code === 'consultant')!;
    expect(consultant.roleTemplate).toBe('consultant');
    expect(consultant.tools.sort()).toEqual([
      'knowledge.figure',
      'knowledge.search',
      'message.read',
    ]);
    expect(consultant.permissions.map((entry) => entry.permission).sort()).toEqual([
      'cost.read',
      'message.read',
    ]);
  });

  it('give market research the tool "Marktdaten abrufen" with its right (Task_20)', async () => {
    const { templates } = await loadAgentCatalog();
    const research = templates.find((template) => template.code === 'market-research')!;
    expect(research.tools).toContain('market_data.read');
    expect(research.permissions).toContainEqual({ permission: 'market.research', scope: 'tenant' });
  });
});

describe('a template file', () => {
  it('that is added appears in the catalog without a code change', async () => {
    const sales = JSON.parse(await readFile(join(AGENT_TEMPLATES_DIR, 'sales.json'), 'utf8'));
    const dir = await folderWith(
      {
        'quality.json': JSON.stringify({
          ...sales,
          code: 'quality',
          name: { de: 'Qualität', en: 'Quality' },
        }),
      },
      ['sales.json'],
    );
    const catalog = await loadAgentCatalog(dir);
    expect(catalog.problems).toEqual([]);
    expect(catalog.templates.map((template) => template.code)).toEqual(['quality', 'sales']);
  });

  it('that is malformed is left out with an understandable message', async () => {
    const sales = JSON.parse(await readFile(join(AGENT_TEMPLATES_DIR, 'sales.json'), 'utf8'));
    const dir = await folderWith(
      {
        'broken.json': '{ "format": 1, "code": ',
        'self-change.json': JSON.stringify({
          ...sales,
          code: 'self-change',
          tools: ['task.view', 'agent.configure'],
        }),
        'promise.json': JSON.stringify({
          ...sales,
          code: 'promise',
          mission: { de: 'Du darfst kein Geld ausgeben.', en: 'You may not spend money.' },
        }),
        'no-english.json': JSON.stringify({ ...sales, code: 'no-english', name: { de: 'Nur' } }),
        'wrong-name.json': JSON.stringify({ ...sales, code: 'other' }),
      },
      ['sales.json'],
    );
    const catalog = await loadAgentCatalog(dir);
    expect(catalog.templates.map((template) => template.code)).toEqual(['sales']);
    expect(catalog.problems).toEqual([
      expect.stringMatching(/^broken\.json: is not valid JSON/),
      'no-english.json: "name.en" is missing or empty',
      expect.stringMatching(
        /^promise\.json: "mission\.de" promises what only rights and approvals can secure/,
      ),
      expect.stringMatching(
        /^self-change\.json: "tools" contains "agent\.configure", which is not a selectable agent tool/,
      ),
      'wrong-name.json: "code" is "other", but the file must be named other.json',
    ]);
  });

  it('is checked field by field', () => {
    expect(parseAgentTemplate([], 'x.json')).toEqual({
      ok: false,
      message: 'x.json: the file is not a JSON object',
    });
    expect(parseAgentTemplate({ format: 2 }, 'x.json')).toMatchObject({
      ok: false,
      message: expect.stringContaining('"format" must be 1'),
    });
    expect(parseAgentTemplate({ format: 1, code: 'ok', extra: 1 }, 'x.json')).toMatchObject({
      message: 'x.json: "extra" is not a field of the template format',
    });
  });
});
