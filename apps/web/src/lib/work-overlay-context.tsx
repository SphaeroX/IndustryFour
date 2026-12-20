import { createContext, useContext } from 'react';
import type { WorkCode } from './work-overlay.ts';

/** Task_42: opens a target of the bar "Arbeit" over the canvas (no-op outside the app shell). */
export const WorkOverlayContext = createContext<{ open: (code: WorkCode) => void }>({
  open: () => undefined,
});

export const useWorkOverlay = () => useContext(WorkOverlayContext);
