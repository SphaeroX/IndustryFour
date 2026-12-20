import { describe, expect, it } from 'vitest';
import {
  arrangeCanvasInputSchema,
  canvasNodeKey,
  effectivePositions,
  snapToGrid,
  CANVAS_GRID,
} from '@industryfour/core';

// Task_38: the shared arrangement of the canvas and the own view of a person.

describe('canvas node keys', () => {
  it('a node is named by its kind and id; the company has a fixed key', () => {
    expect(canvasNodeKey('actor', 'a1')).toBe('actor:a1');
    expect(canvasNodeKey('goal', 'g1')).toBe('goal:g1');
    expect(canvasNodeKey('company')).toBe('company');
  });
});

describe('effective positions', () => {
  it('the own view wins over the shared arrangement, the rest stays shared', () => {
    const shared = { 'actor:a': { x: 10, y: 20 }, 'goal:g': { x: 30, y: 40 } };
    const own = { 'goal:g': { x: 300, y: 400 } };
    const result = effectivePositions(shared, own);
    expect(result.get('actor:a')).toEqual({ x: 10, y: 20 });
    expect(result.get('goal:g')).toEqual({ x: 300, y: 400 });
    expect(result.size).toBe(2);
  });
});

describe('grid', () => {
  it('positions snap to the grid and never go below zero', () => {
    expect(CANVAS_GRID).toBe(8);
    expect(snapToGrid({ x: 13, y: 20 })).toEqual({ x: 16, y: 24 });
    expect(snapToGrid({ x: -30, y: 3 })).toEqual({ x: 0, y: 0 });
  });
});

describe('arrange input', () => {
  const ok = (input: unknown) => arrangeCanvasInputSchema.parse(input).ok;

  it('accepts one node of a known kind with whole numbers', () => {
    expect(ok({ key: 'company', x: 0, y: 0 })).toBe(true);
    expect(ok({ key: 'actor:4f1c2e9a-0000-4000-8000-000000000001', x: 240, y: 160 })).toBe(true);
    expect(ok({ key: 'module:tasks', x: 900, y: 80 })).toBe(true);
  });

  it('refuses unknown kinds, fractions, negative and huge values', () => {
    for (const input of [
      { key: 'printer:1', x: 0, y: 0 },
      { key: 'actor:a', x: 1.5, y: 0 },
      { key: 'actor:a', x: -8, y: 0 },
      { key: 'actor:a', x: 0, y: 200_000 },
      { key: 'actor:a', x: 0 },
      {},
    ]) {
      expect(ok(input), JSON.stringify(input)).toBe(false);
    }
  });

  it('clearing alone is allowed (back to the automatic arrangement)', () => {
    expect(ok({ clear: true })).toBe(true);
  });

  it('Task_40: a module view of a person is a node; removing one needs only its key', () => {
    expect(ok({ key: 'view:4f1c2e9a-0000-4000-8000-000000000001.tasks', x: 8, y: 8 })).toBe(true);
    expect(ok({ key: 'view:4f1c2e9a-0000-4000-8000-000000000001.tasks', remove: true })).toBe(true);
    expect(ok({ remove: true })).toBe(false);
  });

  it('Task_41: a setting of the company is a node setting:<code>', () => {
    expect(ok({ key: 'setting:models', x: 8, y: 8 })).toBe(true);
    expect(ok({ key: 'setting:models', remove: true })).toBe(true);
    expect(ok({ key: 'setting:Models!', x: 8, y: 8 })).toBe(false);
  });
});
