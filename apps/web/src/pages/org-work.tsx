import { FileCheck, House, ListChecks, Mail, MessageSquare, type LucideIcon } from 'lucide-react';
import { useI18n } from '../i18n/i18n.tsx';
import { useOpenApprovals, useOpenTasks } from '../components/app-shell.tsx';
import { WORK_TARGETS, type WorkCode } from '../lib/work-overlay.ts';
import { useWorkOverlay } from '../lib/work-overlay-context.tsx';

const ICONS: Record<WorkCode, LucideIcon> = {
  overview: House,
  tasks: ListChecks,
  approvals: FileCheck,
  chat: MessageSquare,
  mail: Mail,
};

/**
 * Task_42: the bar "Arbeit" on the canvas, top left: overview, tasks (open
 * ones), approvals (waiting for the viewer, accent counter), chat and inbox.
 * Each opens over the canvas; the canvas stays behind it.
 */
export function WorkBar() {
  const { t } = useI18n();
  const { open } = useWorkOverlay();
  const tasks = useOpenTasks();
  const approvals = useOpenApprovals();
  const counts: Partial<Record<WorkCode, number>> = { tasks, approvals };
  return (
    <div className="org-work" role="toolbar" aria-label={t('work.bar')}>
      {WORK_TARGETS.map((target) => {
        const Icon = ICONS[target.code];
        const count = counts[target.code];
        return (
          <button
            key={target.code}
            type="button"
            className="btn btn-ghost btn-sm org-work-item"
            onClick={() => open(target.code)}
          >
            <Icon className="icon" aria-hidden="true" />
            {t(`work.${target.code}`)}
            {count ? (
              <span
                className={target.code === 'approvals' ? 'count' : 'count count-neutral'}
                aria-label={t('nav.openCount', { count })}
              >
                {count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
