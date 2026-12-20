import type { ActorView, OrgChartNodeView } from '@industryfour/core';
import type { MessageKey } from '../i18n/messages.de.ts';
import type { Params } from '../i18n/translate.ts';

type Translate = (key: MessageKey, params?: Params) => string;

export interface PositionCounts {
  positions: number;
  humans: number;
  agents: number;
}

/** Active actors only: every actor is one position in the org chart. */
export function countPositions(actors: readonly ActorView[]): PositionCounts {
  const active = actors.filter((actor) => actor.status === 'active');
  const humans = active.filter((actor) => actor.kind === 'human').length;
  return { positions: active.length, humans, agents: active.length - humans };
}

export function plural(count: number): 'one' | 'other' {
  return count === 1 ? 'one' : 'other';
}

/** "5 Stellen · 2 Menschen, 3 KI-Agenten" (design: subtitle of the org chart). */
export function summaryText(t: Translate, counts: PositionCounts): string {
  if (counts.positions === 1) return t('org.summary.onlyYou');
  return t('org.summary', {
    positions: t(`org.count.positions.${plural(counts.positions)}`, { count: counts.positions }),
    humans: t(`org.count.humans.${plural(counts.humans)}`, { count: counts.humans }),
    agents: t(`org.count.agents.${plural(counts.agents)}`, { count: counts.agents }),
  });
}

/** Puts a branch loaded with `?root=<id>` in place of the node with that id. */
export function replaceSubtree(
  tree: OrgChartNodeView,
  subtree: OrgChartNodeView,
): OrgChartNodeView {
  if (tree.id === subtree.id) return subtree;
  if (!tree.children) return tree;
  let changed = false;
  const children = tree.children.map((child) => {
    const next = replaceSubtree(child, subtree);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...tree, children } : tree;
}
