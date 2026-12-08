import { useCallback, useState } from 'react';
import { readStored, writeStored } from './storage.ts';
import { pickInitialTheme, THEME_STORAGE_KEY, toggledTheme, type Theme } from './theme.ts';

export function initialTheme(): Theme {
  return pickInitialTheme(
    readStored(THEME_STORAGE_KEY),
    window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  );
}

/** Light and dark swap only token values: `data-theme` on <html> (docs/design.md). */
export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme);
}

export function useTheme(): { theme: Theme; toggle: () => void } {
  const [theme, setTheme] = useState<Theme>(
    () => (document.documentElement.getAttribute('data-theme') as Theme | null) ?? initialTheme(),
  );
  const toggle = useCallback(() => {
    setTheme((current) => {
      const next = toggledTheme(current);
      applyTheme(next);
      writeStored(THEME_STORAGE_KEY, next);
      return next;
    });
  }, []);
  return { theme, toggle };
}
