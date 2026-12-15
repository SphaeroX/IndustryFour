import {
  Factory,
  FileCheck,
  Folder,
  Gauge,
  House,
  Info,
  ListChecks,
  Menu,
  MessageSquare,
  Moon,
  Network,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import type { SessionView } from '@industryfour/core';
import { useI18n } from '../i18n/i18n.tsx';
import type { MessageKey } from '../i18n/messages.de.ts';
import { api } from '../api/client.ts';
import { APPROVALS_CHANGED_EVENT, TASKS_CHANGED_EVENT } from '../lib/task-count.ts';
import { useTheme } from '../lib/use-theme.ts';
import { AccountMenu } from './account-menu.tsx';
import { PageErrorBoundary } from './page-error-boundary.tsx';
import { Wordmark } from './wordmark.tsx';

interface NavTarget {
  to: string;
  label: MessageKey;
  icon: LucideIcon;
}

const MAIN: NavTarget[] = [
  { to: '/', label: 'nav.overview', icon: House },
  { to: '/chat', label: 'nav.chat', icon: MessageSquare },
  { to: '/tasks', label: 'nav.tasks', icon: ListChecks },
  { to: '/approvals', label: 'nav.approvals', icon: FileCheck },
];
const COMPANY: NavTarget[] = [
  { to: '/organization', label: 'nav.organization', icon: Network },
  { to: '/project-rooms', label: 'nav.projectRooms', icon: Folder },
  { to: '/control-room', label: 'nav.controlRoom', icon: Gauge },
];
/** Phone: at most five targets (design "Navigation"). */
const PHONE: NavTarget[] = [
  { to: '/', label: 'nav.start', icon: House },
  { to: '/chat', label: 'nav.chat', icon: MessageSquare },
  { to: '/tasks', label: 'nav.tasks', icon: ListChecks },
  { to: '/approvals', label: 'nav.approvals', icon: FileCheck },
  { to: '/organization', label: 'nav.more', icon: Menu },
];

function NavItem({
  target,
  count,
  tone = 'neutral',
}: {
  target: NavTarget;
  count?: number;
  /** Approvals wait for a decision: the accent counter of the design. */
  tone?: 'neutral' | 'accent';
}) {
  const { t } = useI18n();
  const Icon = target.icon;
  return (
    <NavLink to={target.to} end={target.to === '/'} className="nav-item">
      <Icon className="icon" aria-hidden="true" />
      <span className="nav-label">{t(target.label)}</span>
      {count ? (
        <span
          className={tone === 'accent' ? 'count' : 'count count-neutral'}
          aria-label={t('nav.openCount', { count })}
        >
          {count}
        </span>
      ) : null}
    </NavLink>
  );
}

/** An open count of the logged-in actor; reloads on navigation and after changes. */
function useOpenCount(
  event: string,
  load: () => Promise<{ ok: true; data: { open: number } } | { ok: false }>,
): number {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(0);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const changed = () => setVersion((value) => value + 1);
    window.addEventListener(event, changed);
    return () => window.removeEventListener(event, changed);
  }, [event]);
  useEffect(() => {
    let current = true;
    void load().then((result) => {
      if (current && result.ok) setOpen(result.data.open);
    });
    return () => {
      current = false;
    };
  }, [pathname, version, load]);
  return open;
}

/** Open tasks assigned to the logged-in actor (Task_07). */
const useOpenTasks = () => useOpenCount(TASKS_CHANGED_EVENT, api.getTaskSummary);
/** Pending requests the logged-in actor decides (Task_08). */
export const useOpenApprovals = () => useOpenCount(APPROVALS_CHANGED_EVENT, api.getApprovalSummary);

function ModeChip() {
  const { t } = useI18n();
  return (
    <span className="mode-chip">
      <Info className="icon icon-sm" aria-hidden="true" />
      {t('mode.simulation')}
    </span>
  );
}

function ThemeToggle() {
  const { t } = useI18n();
  const { toggle } = useTheme();
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon theme-toggle"
      aria-label={t('theme.toggle')}
      onClick={toggle}
    >
      <Moon className="icon ico-moon" aria-hidden="true" />
      <Sun className="icon ico-sun" aria-hidden="true" />
    </button>
  );
}

interface AppShellProps {
  session: SessionView;
  onLogout: () => void;
  children: ReactNode;
}

/** Ground structure: side navigation (from 1024px), top bar, bottom bar on phones. */
export function AppShell({ session, onLogout, children }: AppShellProps) {
  const { t } = useI18n();
  const simulation = session.tenant.operatingMode === 'simulation';
  const openTasks = useOpenTasks();
  const openApprovals = useOpenApprovals();
  const { pathname } = useLocation();
  return (
    <div className="app">
      <div className="shell">
        <aside className="shell-side">
          <nav className="sidenav sidenav-app" aria-label={t('nav.main')}>
            <div className="sidenav-brand">
              <Wordmark />
              {simulation ? <ModeChip /> : null}
            </div>
            {MAIN.map((target) => (
              <NavItem
                key={target.to}
                target={target}
                count={
                  target.to === '/tasks'
                    ? openTasks
                    : target.to === '/approvals'
                      ? openApprovals
                      : undefined
                }
                tone={target.to === '/approvals' ? 'accent' : 'neutral'}
              />
            ))}
            <span className="nav-section">{t('nav.section.company')}</span>
            {COMPANY.map((target) => (
              <NavItem key={target.to} target={target} />
            ))}
          </nav>
        </aside>
        <div className="shell-main">
          <header className="topbar">
            <div className="topbar-firm">
              <Factory className="icon" aria-hidden="true" />
              <span className="firm-name">{session.tenant.name}</span>
              {simulation ? <ModeChip /> : null}
            </div>
            <div className="topbar-actions">
              <ThemeToggle />
              <AccountMenu actor={session.actor} onLogout={onLogout} />
            </div>
          </header>
          <main className="page">
            <PageErrorBoundary resetKey={pathname}>{children}</PageErrorBoundary>
          </main>
          <nav className="bottomnav bottomnav-app" aria-label={t('nav.mainPhone')}>
            {PHONE.map((target) => (
              <NavItem
                key={target.label}
                target={target}
                count={target.to === '/approvals' ? openApprovals : undefined}
                tone="accent"
              />
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
