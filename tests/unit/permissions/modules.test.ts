import { describe, expect, it } from 'vitest';
import {
  ACCESS_LEVELS,
  accessGrants,
  HUMAN_ONLY_PERMISSIONS,
  levelOf,
  levelsOf,
  MODULE_CODES,
  MODULES,
  moduleOf,
  modulePermissions,
  PERMISSIONS,
} from '@industryfour/core';

// Task_34: modules bundle single permissions into levels. Checked is still
// every single permission; the level only groups them.

describe('the module catalog', () => {
  it('has the modules of the design, personnel included', () => {
    expect(MODULE_CODES).toEqual([
      'chat',
      'tasks',
      'inbox',
      'sales',
      'stock',
      'ledger',
      'machines',
      'projects',
      'personnel',
    ]);
    expect(MODULES.map((module) => module.code)).toEqual(MODULE_CODES);
  });

  it('puts every single permission into at most one module, and only known ones', () => {
    const seen = new Map<string, string>();
    for (const module of MODULES) {
      for (const permission of modulePermissions(module.code)) {
        expect(PERMISSIONS as readonly string[]).toContain(permission);
        expect(seen.get(permission), `${permission} in ${module.code}`).toBeUndefined();
        seen.set(permission, module.code);
      }
    }
  });

  it('finds the module of a permission; rights without a module have none', () => {
    expect(moduleOf('machine.read')).toBe('machines');
    expect(moduleOf('stock.correct')).toBe('stock');
    expect(moduleOf('audit.read')).toBeNull();
  });

  it('has ascending levels: each one holds the one below', () => {
    for (const module of MODULES) {
      const levels = levelsOf(module.code);
      expect(levels[0]).toBe('view');
      for (let i = 1; i < levels.length; i++) {
        const lower = accessGrants(module.code, levels[i - 1]!).map((g) => g.permission);
        const upper = accessGrants(module.code, levels[i]!).map((g) => g.permission);
        for (const permission of lower) expect(upper).toContain(permission);
      }
    }
  });

  it('offers editing only where a module has rights to edit', () => {
    expect(levelsOf('chat')).toEqual(['view']);
    expect(levelsOf('machines')).toEqual([...ACCESS_LEVELS]);
  });

  it('gives "Ansehen" of machines machine.read and nothing else', () => {
    expect(accessGrants('machines', 'view')).toEqual([
      { permission: 'machine.read', level: 'full' },
    ]);
  });

  it('gives "Bearbeiten" of machines also faults and maintenance, not production orders', () => {
    expect(accessGrants('machines', 'edit').map((g) => g.permission)).toEqual([
      'machine.read',
      'machine_fault.report',
      'machine_maintenance.request',
    ]);
  });

  it('lets "Bearbeiten mit Freigabe" read fully and edit only with approval', () => {
    expect(accessGrants('machines', 'edit_approval')).toEqual([
      { permission: 'machine.read', level: 'full' },
      { permission: 'machine_fault.report', level: 'with_approval' },
      { permission: 'machine_maintenance.request', level: 'with_approval' },
    ]);
  });

  it('keeps correcting the stock out of every level (only as a single right)', () => {
    for (const level of levelsOf('stock')) {
      expect(accessGrants('stock', level).map((g) => g.permission)).not.toContain('stock.correct');
    }
  });

  it('never bundles a right only humans may hold into a level', () => {
    for (const module of MODULES) {
      for (const level of levelsOf(module.code)) {
        for (const grant of accessGrants(module.code, level)) {
          expect(HUMAN_ONLY_PERMISSIONS as readonly string[]).not.toContain(grant.permission);
        }
      }
    }
  });
});

describe('the level of a set of rights', () => {
  it('is none without a right of the module', () => {
    expect(levelOf('machines', [{ permission: 'audit.read' }])).toBe('none');
  });

  it('is the level whose rights are exactly there', () => {
    expect(levelOf('machines', [{ permission: 'machine.read' }])).toBe('view');
    expect(levelOf('machines', accessGrants('machines', 'edit'))).toBe('edit');
    expect(levelOf('machines', accessGrants('machines', 'edit_approval'))).toBe('edit_approval');
  });

  it('ignores rights of other modules', () => {
    expect(
      levelOf('machines', [{ permission: 'machine.read' }, { permission: 'stock.read' }]),
    ).toBe('view');
  });

  it('is "custom" when the rights fit no level', () => {
    expect(levelOf('machines', [{ permission: 'machine_fault.report' }])).toBe('custom');
    expect(
      levelOf('machines', [
        { permission: 'machine.read' },
        { permission: 'production_order.create' },
      ]),
    ).toBe('custom');
  });
});
