import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAgentTemplate, type AgentTemplate } from '@industryfour/core';

/**
 * Reads the agent catalog from its folder (Task_15): every `<code>.json` is a
 * template; files ending in `.schema.json` are help for editors. Read on every
 * request, so a new file appears without a code change or restart. A broken
 * file does not stop the others: it is left out with an understandable reason.
 */
export const AGENT_TEMPLATES_DIR = fileURLToPath(
  new URL('../../agent-templates/', import.meta.url),
);

export interface LoadedCatalog {
  templates: AgentTemplate[];
  problems: string[];
}

export async function loadAgentCatalog(dir: string = AGENT_TEMPLATES_DIR): Promise<LoadedCatalog> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return { templates: [], problems: [`The template folder ${dir} cannot be read`] };
  }
  const templates: AgentTemplate[] = [];
  const problems: string[] = [];
  for (const file of names
    .filter((n) => n.endsWith('.json') && !n.endsWith('.schema.json'))
    .sort()) {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(join(dir, file), 'utf8'));
    } catch (error) {
      problems.push(`${file}: is not valid JSON (${(error as Error).message})`);
      continue;
    }
    const parsed = parseAgentTemplate(raw, file);
    if (!parsed.ok) {
      problems.push(parsed.message);
      continue;
    }
    if (`${parsed.template.code}.json` !== file) {
      problems.push(
        `${file}: "code" is "${parsed.template.code}", but the file must be named ${parsed.template.code}.json`,
      );
      continue;
    }
    templates.push(parsed.template);
  }
  return { templates, problems };
}
