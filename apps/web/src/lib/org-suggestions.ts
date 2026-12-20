import {
  MODULE_CODES,
  snapToGrid,
  type CanvasPoint,
  type ModuleCode,
  type OrgChartNodeView,
} from '@industryfour/core';
import { moveTargets, type Placed } from './org-layout.ts';

/**
 * Task_40: what the open point below a position suggests, and the module views
 * attached to a person. Pure, so the rights are checked without a browser.
 */

export interface PortSuggestions {
  /** Positions that may report to this one (as a drawn line would allow). */
  positions: string[];
  /** Codes of catalog templates to hire below it. */
  templates: string[];
  /** "Neue Person" below it. */
  newPerson: boolean;
}

export function portSuggestions(
  root: OrgChartNodeView,
  supervisorId: string,
  options: {
    mayMove: (actorId: string) => boolean;
    templates: readonly string[];
    mayCreate: boolean;
  },
): PortSuggestions {
  const inactive = new Set<string>();
  (function walk(node: OrgChartNodeView) {
    if (node.status !== 'active') inactive.add(node.id);
    for (const child of node.children ?? []) walk(child);
  })(root);
  return {
    positions: moveTargets(root, supervisorId).filter(
      (id) => !inactive.has(id) && options.mayMove(id),
    ),
    templates: options.mayCreate ? [...options.templates] : [],
    newPerson: options.mayCreate,
  };
}

/** Key of the view of `module` attached to the person `actorId`. */
export function viewKey(actorId: string, module: ModuleCode | string): string {
  return `view:${actorId}.${module}`;
}

export interface ModuleViewNode {
  key: string;
  actorId: string;
  module: ModuleCode;
  x: number;
  y: number;
}

/** The module views among the stored places: a known person and a module of the catalog. */
export function moduleViewsOf(
  positions: ReadonlyMap<string, CanvasPoint>,
  actorIds: ReadonlySet<string>,
): ModuleViewNode[] {
  const views: ModuleViewNode[] = [];
  for (const [key, point] of positions) {
    const match = /^view:(.+)\.([a-z_]+)$/.exec(key);
    if (!match) continue;
    const [, actorId, module] = match as unknown as [string, string, string];
    if (!actorIds.has(actorId) || !(MODULE_CODES as readonly string[]).includes(module)) continue;
    views.push({ key, actorId, module: module as ModuleCode, x: point.x, y: point.y });
  }
  return views;
}

/** Where a new view of a person goes: right of the node, below the views it has. */
export function nextViewSpot(node: Placed, existing: number): CanvasPoint {
  return snapToGrid({ x: node.x + node.width + 40, y: node.y + existing * 56 });
}
