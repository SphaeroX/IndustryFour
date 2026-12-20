import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { filterMenu, type MenuEntry, type MenuEntryId } from '../lib/canvas-menu.ts';

/**
 * Task_39: the context menu of the canvas. Opens where it was asked for (the
 * point inside the stage), searchable, with the keyboard: arrows move, Enter
 * chooses (from the search: the first hit), Escape closes. A click elsewhere
 * closes it as well.
 */
export interface CanvasMenuProps {
  /** Point inside `.org-stage` (pixels from its top left). */
  at: { x: number; y: number };
  /** Opens upwards from `at` (asked for from the bar at the bottom of the canvas). */
  above?: boolean;
  title: string;
  entries: readonly MenuEntry[];
  onChoose: (id: MenuEntryId) => void;
  onClose: () => void;
}

export function CanvasMenu({ at, above, title, entries, onChoose, onClose }: CanvasMenuProps) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const labelled = useMemo(
    () =>
      entries.map((entry) => ({
        ...entry,
        label: t(`canvas.menu.${entry.id.replace(/-/g, '_')}` as 'canvas.menu.open'),
      })),
    [entries, t],
  );
  const shown = filterMenu(labelled, text);
  const searchable = labelled.length > 3;

  useEffect(() => {
    const first = searchable
      ? searchRef.current
      : ref.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus({ preventScroll: true });
  }, [searchable]);

  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [onClose]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = index < 0 ? (step > 0 ? 0 : items.length - 1) : index + step;
      if (next < 0 && searchable) searchRef.current?.focus();
      else items[Math.max(0, Math.min(items.length - 1, next))]?.focus();
    } else if (event.key === 'Enter' && document.activeElement === searchRef.current) {
      event.preventDefault();
      if (shown[0]) onChoose(shown[0].id);
    }
  }

  return (
    <div
      ref={ref}
      className="org-menu"
      role="menu"
      aria-label={title}
      style={{ left: at.x, top: at.y, ...(above ? { transform: 'translateY(-100%)' } : {}) }}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="org-menu-title">{title}</div>
      {searchable ? (
        <label className="org-menu-search">
          <Search className="icon icon-sm" aria-hidden="true" />
          <span className="sr-only">{t('canvas.menu.search')}</span>
          <input
            ref={searchRef}
            type="search"
            value={text}
            placeholder={t('canvas.menu.search')}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
      ) : null}
      {shown.map((entry) => (
        <button
          key={entry.id}
          type="button"
          role="menuitem"
          className="org-menu-item"
          onClick={() => onChoose(entry.id)}
        >
          {entry.label}
        </button>
      ))}
      {shown.length === 0 ? <p className="org-menu-empty muted">{t('canvas.menu.none')}</p> : null}
    </div>
  );
}
