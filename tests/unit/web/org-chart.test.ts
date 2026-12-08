import { describe, expect, it } from 'vitest';
import type { ActorView, OrgChartNodeView } from '@industryfour/core';
import { de, type MessageKey } from '../../../apps/web/src/i18n/messages.de.ts';
import { format, type Params } from '../../../apps/web/src/i18n/translate.ts';
import {
  countPositions,
  replaceSubtree,
  summaryText,
} from '../../../apps/web/src/lib/org-chart.ts';

const t = (key: MessageKey, params?: Params) => format(de[key], params);

function actor(
  id: string,
  kind: ActorView['kind'],
  status: ActorView['status'] = 'active',
): ActorView {
  return {
    id,
    kind,
    status,
    displayName: id,
    email: `${id}@firma.sim`,
    roleTitle: 'Rolle',
    supervisorId: null,
    orgUnitId: null,
  };
}

function node(id: string, children: OrgChartNodeView[] | null, childCount = 0): OrgChartNodeView {
  return { ...actor(id, 'human'), childCount: children?.length ?? childCount, children };
}

describe('countPositions', () => {
  it('counts only active actors, split into humans and agents', () => {
    const counts = countPositions([
      actor('a', 'human'),
      actor('b', 'agent'),
      actor('c', 'agent'),
      actor('d', 'human', 'deactivated'),
    ]);
    expect(counts).toEqual({ positions: 3, humans: 1, agents: 2 });
  });
});

describe('summaryText', () => {
  it('names positions, humans and agents with plural forms', () => {
    expect(summaryText(t, { positions: 5, humans: 2, agents: 3 })).toBe(
      '5 Stellen · 2 Menschen, 3 KI-Agenten',
    );
    expect(summaryText(t, { positions: 2, humans: 1, agents: 1 })).toBe(
      '2 Stellen · 1 Mensch, 1 KI-Agent',
    );
  });

  it('says "nur du" when the company has a single position', () => {
    expect(summaryText(t, { positions: 1, humans: 1, agents: 0 })).toBe('1 Stelle · nur du');
  });
});

describe('replaceSubtree', () => {
  it('puts a loaded branch in place of the node with the same id', () => {
    const tree = node('top', [node('a', null, 2), node('b', [])]);
    const loaded = node('a', [node('a1', []), node('a2', [])]);
    const next = replaceSubtree(tree, loaded);
    expect(next.children?.[0]?.children?.map((child) => child.id)).toEqual(['a1', 'a2']);
    expect(next.children?.[1]).toBe(tree.children?.[1]);
    expect(tree.children?.[0]?.children).toBeNull();
  });

  it('leaves the tree unchanged when the id is not in it', () => {
    const tree = node('top', [node('a', [])]);
    expect(replaceSubtree(tree, node('x', []))).toBe(tree);
  });
});
