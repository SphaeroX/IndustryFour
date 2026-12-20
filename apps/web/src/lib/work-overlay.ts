/**
 * Task_42: the work of a person opens over the canvas (bar "Arbeit"): the
 * overview, tasks, approvals, chat and inbox. The address changes as before
 * (a task, an approval stay linkable); while it belongs to the target the
 * popup stays, any other address leaves the canvas for that page.
 */
export const WORK_TARGETS = [
  { code: 'overview', path: '/' },
  { code: 'tasks', path: '/tasks' },
  { code: 'approvals', path: '/approvals' },
  { code: 'chat', path: '/chat' },
  { code: 'mail', path: '/mail' },
] as const;

export type WorkCode = (typeof WORK_TARGETS)[number]['code'];

export function workOfPath(pathname: string): WorkCode | null {
  if (pathname === '/') return 'overview';
  if (pathname === '/approvals/standing') return null;
  for (const target of WORK_TARGETS) {
    if (target.path === '/') continue;
    if (pathname === target.path || pathname.startsWith(`${target.path}/`)) return target.code;
  }
  return null;
}
