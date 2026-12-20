import { LayoutGrid, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { effectivePositions, type CanvasLayoutView, type CanvasPoint } from '@industryfour/core';
import { api } from '../api/client.ts';
import { useI18n } from '../i18n/i18n.tsx';
import { readOwnView, writeOwnView } from '../lib/canvas-own-view.ts';

/**
 * Task_38: the arrangement of the canvas for one viewer. Who holds
 * `canvas.arrange` moves nodes in the shared arrangement (an event each);
 * everybody else moves them in the own view, kept in the browser. "Anordnen"
 * forgets the shared positions (after a question), "Gemeinsame Anordnung"
 * forgets the own view.
 */
export function useCanvasArrangement(tenantId: string, actorId: string) {
  const { t } = useI18n();
  const [layout, setLayout] = useState<CanvasLayoutView>({ shared: {}, mayArrange: false });
  const [own, setOwn] = useState<Record<string, CanvasPoint>>({});
  const [asking, setAsking] = useState(false);

  const storage = typeof window === 'undefined' ? null : window.localStorage;

  const load = useCallback(async () => {
    const reply = await api.getCanvas();
    if (reply.ok) setLayout(reply.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (storage && tenantId && actorId) setOwn(readOwnView(storage, tenantId, actorId));
  }, [storage, tenantId, actorId]);

  const saveOwn = useCallback(
    (next: Record<string, CanvasPoint>) => {
      setOwn(next);
      if (storage && tenantId && actorId) writeOwnView(storage, tenantId, actorId, next);
    },
    [storage, tenantId, actorId],
  );

  const positions = useMemo(() => effectivePositions(layout.shared, own), [layout.shared, own]);

  const onPlace = useCallback(
    (key: string, point: CanvasPoint) => {
      if (!layout.mayArrange) {
        saveOwn({ ...own, [key]: point });
        return;
      }
      // At once on the page; the answer of the server replaces it.
      setLayout((current) => ({ ...current, shared: { ...current.shared, [key]: point } }));
      if (key in own) {
        saveOwn(Object.fromEntries(Object.entries(own).filter(([other]) => other !== key)));
      }
      void api.arrangeCanvas({ key, x: point.x, y: point.y }).then((reply) => {
        if (reply.ok) setLayout(reply.data);
        else void load();
      });
    },
    [layout.mayArrange, own, saveOwn, load],
  );

  /** Task_40: takes a node out (a module view): shared with the right, else from the own view. */
  const remove = useCallback(
    (key: string) => {
      if (key in own) {
        saveOwn(Object.fromEntries(Object.entries(own).filter(([other]) => other !== key)));
      }
      if (!layout.mayArrange || !(key in layout.shared)) return;
      setLayout((current) => ({
        ...current,
        shared: Object.fromEntries(
          Object.entries(current.shared).filter(([other]) => other !== key),
        ),
      }));
      void api.arrangeCanvas({ key, remove: true }).then((reply) => {
        if (reply.ok) setLayout(reply.data);
        else void load();
      });
    },
    [layout.mayArrange, layout.shared, own, saveOwn, load],
  );

  const arrangeAll = useCallback(() => {
    setAsking(false);
    setLayout((current) => ({ ...current, shared: {} }));
    void api.arrangeCanvas({ clear: true }).then((reply) => {
      if (reply.ok) setLayout(reply.data);
      else void load();
    });
  }, [load]);

  const hasShared = Object.keys(layout.shared).length > 0;
  const hasOwn = Object.keys(own).length > 0;
  let tools: ReactNode = null;
  if (asking) {
    tools = (
      <span className="org-arrange-ask" role="group" aria-label={t('canvas.arrange.ask')}>
        <span className="org-arrange-ask-text">{t('canvas.arrange.ask')}</span>
        <button type="button" className="btn btn-primary btn-sm" onClick={arrangeAll}>
          {t('canvas.arrange.confirm')}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAsking(false)}>
          {t('canvas.arrange.cancel')}
        </button>
      </span>
    );
  } else if ((layout.mayArrange && hasShared) || hasOwn) {
    tools = (
      <>
        {layout.mayArrange && hasShared ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setAsking(true)}
          >
            <LayoutGrid className="icon" aria-hidden="true" />
            {t('canvas.arrange')}
          </button>
        ) : null}
        {hasOwn ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => saveOwn({})}>
            <Undo2 className="icon" aria-hidden="true" />
            {t('canvas.shared')}
          </button>
        ) : null}
      </>
    );
  }
  return { positions, onPlace, remove, tools, mayArrange: layout.mayArrange };
}
