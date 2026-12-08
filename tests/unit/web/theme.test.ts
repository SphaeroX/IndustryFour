import { describe, expect, it } from 'vitest';
import { pickInitialTheme, toggledTheme } from '../../../apps/web/src/lib/theme.ts';

describe('theme', () => {
  it('prefers the stored choice, then the system setting', () => {
    expect(pickInitialTheme('dark', false)).toBe('dark');
    expect(pickInitialTheme('light', true)).toBe('light');
    expect(pickInitialTheme(null, true)).toBe('dark');
    expect(pickInitialTheme('blue', false)).toBe('light');
  });

  it('toggles between light and dark', () => {
    expect(toggledTheme('light')).toBe('dark');
    expect(toggledTheme('dark')).toBe('light');
  });
});
