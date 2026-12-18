import { describe, expect, it } from 'vitest';
import {
  agentActivityTile,
  FIRM_KINDS,
  onTimePermille,
  reorderQuantity,
  RULE_MARKUP_PERMILLE,
  rulePrice,
} from '@industryfour/core';

// Task_28: the tile "Tätigkeit der Agenten" counts the agents of the company by
// their status (docs/design/screens/leitstand.html, tile `agenten`).

describe('the tile "Tätigkeit der Agenten"', () => {
  it('counts the agents by status', () => {
    expect(
      agentActivityTile([
        'working',
        'resting',
        'working',
        'waiting_approval',
        'stopped',
        'resting',
      ]),
    ).toEqual({ working: 2, waitingApproval: 1, resting: 2, stopped: 1, total: 6 });
  });

  it('is empty without agents', () => {
    expect(agentActivityTile([])).toEqual({
      working: 0,
      waitingApproval: 0,
      resting: 0,
      stopped: 0,
      total: 0,
    });
  });
});

// Task_28: the comparison firms. The rules decide by fixed numbers; the tile
// "Vergleichsfirma" shows delivery reliability as a share of on-time deliveries.
describe('the rules of the comparison firm', () => {
  it('prices a product at its unit cost times 1.25', () => {
    expect(RULE_MARKUP_PERMILLE).toBe(1250);
    expect(rulePrice(3600)).toBe(4500);
    expect(rulePrice(14_001)).toBe(17_501);
  });

  it('reorders up to twice the minimum, at least the minimum', () => {
    expect(reorderQuantity(39, 40)).toBe(41);
    expect(reorderQuantity(0, 600)).toBe(1200);
    expect(reorderQuantity(590, 600)).toBe(610);
    expect(reorderQuantity(900, 600)).toBe(600);
  });
});

describe('the tile "Vergleichsfirma"', () => {
  it('shows delivery reliability as on-time deliveries per thousand, none without deliveries', () => {
    expect(onTimePermille(0, 0)).toBe(null);
    expect(onTimePermille(4, 3)).toBe(750);
    expect(onTimePermille(3, 2)).toBe(667);
  });

  it('knows the three kinds of firm in the order of the table', () => {
    expect(FIRM_KINDS).toEqual(['agents', 'rules', 'idle']);
  });
});
