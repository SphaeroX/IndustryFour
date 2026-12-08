/**
 * Operating mode of a tenant. Chosen once when the tenant is created and never
 * changed afterwards (a tenant is never simulation and live at the same time).
 */
export const OPERATING_MODES = ['simulation', 'live'] as const;
export type OperatingMode = (typeof OPERATING_MODES)[number];

/** Version 1 only offers the simulation; the live mode exists but is locked. */
export const SELECTABLE_OPERATING_MODES: readonly OperatingMode[] = ['simulation'];

export function isOperatingMode(value: string): value is OperatingMode {
  return (OPERATING_MODES as readonly string[]).includes(value);
}
