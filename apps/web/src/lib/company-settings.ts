import type { CanvasPoint } from '@industryfour/core';

/**
 * Task_41: the settings of the company. They open over the canvas (the pages
 * stay as the way back and for deep links) and can come to the canvas as a
 * node `setting:<code>` with lines to the positions they concern. Only for
 * the display; every change runs the same actions with the same checks.
 */
export const COMPANY_SETTINGS = [
  { code: 'models', path: '/settings/models', permissions: ['model_settings.update'] },
  { code: 'budgets', path: '/costs', permissions: ['cost.read'] },
  { code: 'approvals', path: '/approvals/standing', permissions: null },
  {
    code: 'inbox',
    path: '/settings/inbox',
    permissions: ['inbox.configure', 'decision_settings.update'],
  },
  { code: 'simulation', path: '/control-room', permissions: null },
] as const;

export type SettingCode = (typeof COMPANY_SETTINGS)[number]['code'];

const CODES = COMPANY_SETTINGS.map((entry) => entry.code) as readonly string[];

export function settingOfPath(path: string): SettingCode | null {
  return COMPANY_SETTINGS.find((entry) => entry.path === path)?.code ?? null;
}

export function settingPath(code: SettingCode): string {
  return COMPANY_SETTINGS.find((entry) => entry.code === code)!.path;
}

/** Settings the viewer sees on the company node: one of the permissions, or open to all. */
export function visibleSettings(grants: readonly { permission: string }[]): SettingCode[] {
  const held = new Set(grants.map((grant) => grant.permission));
  return COMPANY_SETTINGS.filter(
    (entry) =>
      entry.permissions === null ||
      (entry.permissions as readonly string[]).some((permission) => held.has(permission)),
  ).map((entry) => entry.code);
}

export const settingKey = (code: SettingCode) => `setting:${code}`;

export interface SettingNode {
  key: string;
  code: SettingCode;
  x: number;
  y: number;
}

/** Setting nodes stored in the arrangement that the viewer may open. */
export function settingNodesOf(
  positions: ReadonlyMap<string, CanvasPoint>,
  visible: readonly SettingCode[],
): SettingNode[] {
  const nodes: SettingNode[] = [];
  for (const [key, point] of positions) {
    if (!key.startsWith('setting:')) continue;
    const code = key.slice('setting:'.length);
    if (!CODES.includes(code) || !visible.includes(code as SettingCode)) continue;
    nodes.push({ key, code: code as SettingCode, x: point.x, y: point.y });
  }
  return nodes;
}

/** Positions a setting node draws a line to: models to active agents, budgets to budget holders. */
export function settingLinks(
  code: SettingCode,
  actors: readonly { id: string; kind: 'human' | 'agent'; status: string }[],
  withBudget: ReadonlySet<string>,
): string[] {
  if (code === 'models') {
    return actors
      .filter((actor) => actor.kind === 'agent' && actor.status === 'active')
      .map((actor) => actor.id);
  }
  if (code === 'budgets')
    return actors.filter((actor) => withBudget.has(actor.id)).map((actor) => actor.id);
  return [];
}
