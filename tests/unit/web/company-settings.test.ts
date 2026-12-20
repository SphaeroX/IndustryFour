import { describe, expect, it } from 'vitest';
import {
  COMPANY_SETTINGS,
  settingKey,
  settingLinks,
  settingOfPath,
  settingNodesOf,
  visibleSettings,
} from '../../../apps/web/src/lib/company-settings.ts';

// Task_41: the settings of the company open over the canvas; each can come to
// the canvas as a node with lines to the positions it concerns.

const grants = (...permissions: string[]) => permissions.map((permission) => ({ permission }));

describe('company settings', () => {
  it('the catalog: models, budgets, standing approvals, inbox, simulation with their pages', () => {
    expect(COMPANY_SETTINGS.map((entry) => entry.code)).toEqual([
      'models',
      'budgets',
      'approvals',
      'inbox',
      'simulation',
    ]);
    expect(settingOfPath('/settings/models')).toBe('models');
    expect(settingOfPath('/costs')).toBe('budgets');
    expect(settingOfPath('/elsewhere')).toBeNull();
  });

  it('without the right an entry is missing, as on the company node so far', () => {
    expect(visibleSettings(grants())).toEqual(['approvals', 'simulation']);
    expect(visibleSettings(grants('model_settings.update', 'cost.read'))).toEqual([
      'models',
      'budgets',
      'approvals',
      'simulation',
    ]);
    expect(visibleSettings(grants('decision_settings.update'))).toContain('inbox');
  });

  it('a setting on the canvas is a node setting:<code>; unknown codes are ignored', () => {
    expect(settingKey('models')).toBe('setting:models');
    const positions = new Map([
      ['setting:models', { x: 8, y: 16 }],
      ['setting:nonsense', { x: 0, y: 0 }],
      ['actor:a', { x: 0, y: 0 }],
    ]);
    expect(settingNodesOf(positions, ['models', 'budgets'])).toEqual([
      { key: 'setting:models', code: 'models', x: 8, y: 16 },
    ]);
    // Not visible to the viewer: not drawn.
    expect(settingNodesOf(positions, ['budgets'])).toEqual([]);
  });

  it('lines: models to every active agent, budgets to positions with a budget', () => {
    const actors = [
      { id: 'a1', kind: 'agent' as const, status: 'active' as const },
      { id: 'a2', kind: 'agent' as const, status: 'inactive' as const },
      { id: 'h1', kind: 'human' as const, status: 'active' as const },
    ];
    const budgets = new Set(['h1']);
    expect(settingLinks('models', actors, budgets)).toEqual(['a1']);
    expect(settingLinks('budgets', actors, budgets)).toEqual(['h1']);
    expect(settingLinks('approvals', actors, budgets)).toEqual([]);
  });
});
