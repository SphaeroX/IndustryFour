import {
  Bot,
  CircleDollarSign,
  FileCheck,
  Gauge,
  MailCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { CanvasPoint } from '@industryfour/core';
import { useI18n } from '../i18n/i18n.tsx';
import type { ChartLayout } from '../lib/org-layout.ts';
import { settingNodesOf, type SettingCode } from '../lib/company-settings.ts';
import { ControlRoomPage } from './control-room-page.tsx';
import { CostsPage } from './costs-page.tsx';
import { InboxSettingsPage } from './inbox-settings-page.tsx';
import { ModelSettingsPage } from './model-settings-page.tsx';
import { sideLink } from './org-modules.tsx';
import { StandingApprovalsPage } from './standing-approvals-page.tsx';

export const SETTING_ICONS: Record<SettingCode, LucideIcon> = {
  models: Bot,
  budgets: CircleDollarSign,
  approvals: FileCheck,
  inbox: MailCheck,
  simulation: Gauge,
};

/** The building block of each setting: the content of its page, the same actions and checks. */
function settingContent(code: SettingCode): ReactNode {
  switch (code) {
    case 'models':
      return <ModelSettingsPage />;
    case 'budgets':
      return <CostsPage />;
    case 'approvals':
      return <StandingApprovalsPage />;
    case 'inbox':
      return <InboxSettingsPage />;
    case 'simulation':
      return <ControlRoomPage />;
  }
}

/**
 * Task_41/Task_42: a large popup over the canvas. Escape, "Schließen" or a
 * click beside it lead back to the canvas as it was; the canvas stays mounted
 * behind it.
 */
export function CanvasDialog(props: { label: string; onClose: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const close = useRef<HTMLButtonElement>(null);
  const onClose = useRef(props.onClose);
  onClose.current = props.onClose;
  // Listens with the first drawing: a later effect would miss a quick Escape.
  useLayoutEffect(() => {
    const key = (event: KeyboardEvent) => {
      // A menu or a field inside handles its own Escape first.
      if (event.key === 'Escape' && !event.defaultPrevented) onClose.current();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => before?.focus?.();
  }, []);
  return (
    <div
      className="org-settings-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <div className="org-settings-dialog" role="dialog" aria-modal="true" aria-label={props.label}>
        <button
          ref={close}
          type="button"
          className="btn btn-secondary btn-sm org-settings-close"
          onClick={props.onClose}
        >
          <X className="icon" aria-hidden="true" />
          {t('org.settings.close')}
        </button>
        <div className="org-settings-body">{props.children}</div>
      </div>
    </div>
  );
}

/** Task_41: a setting of the company over the canvas; the address of the canvas stays. */
export function SettingsDialog(props: { code: SettingCode; onClose: () => void }) {
  const { t } = useI18n();
  const name = t(`org.company.${props.code}` as 'org.company.models');
  return (
    <CanvasDialog label={t('org.settings.dialog', { name })} onClose={props.onClose}>
      {settingContent(props.code)}
    </CanvasDialog>
  );
}

export const SETTING_WIDTH = 200;
export const SETTING_HEIGHT = 52;

/**
 * Task_41: settings brought to the canvas: a node `setting:<code>` with a line
 * to each position it concerns (models: active agents; budgets: positions
 * with a budget). Only display; a click opens the popup.
 */
export function SettingNodes(props: {
  positions: ReadonlyMap<string, CanvasPoint>;
  visible: readonly SettingCode[];
  chart: ChartLayout;
  links: (code: SettingCode) => string[];
  place: (key: string, x: number, y: number) => CanvasPoint;
  onOpen: (code: SettingCode) => void;
}) {
  const { t } = useI18n();
  const nodes = settingNodesOf(props.positions, props.visible);
  if (nodes.length === 0) return null;
  const items = nodes.map((node) => ({ ...node, at: props.place(node.key, node.x, node.y) }));
  return (
    <>
      <svg className="org-settinglinks" aria-hidden="true">
        {items.flatMap((item) =>
          props.links(item.code).flatMap((actorId) => {
            const target = props.chart.nodes.get(actorId);
            if (!target) return [];
            const leftOf = target.x >= item.at.x;
            return [
              <path
                key={`${item.key}-${actorId}`}
                className="org-settinglink"
                d={sideLink(
                  {
                    x: leftOf ? item.at.x + SETTING_WIDTH : item.at.x,
                    y: item.at.y + SETTING_HEIGHT / 2,
                  },
                  {
                    x: leftOf ? target.x : target.x + target.width,
                    y: target.y + target.height / 2,
                  },
                )}
              />,
            ];
          }),
        )}
      </svg>
      {items.map((item) => {
        const Icon = SETTING_ICONS[item.code];
        return (
          <button
            key={item.key}
            type="button"
            className="org-node org-setting"
            data-place={item.key}
            style={{
              left: item.at.x,
              top: item.at.y,
              width: SETTING_WIDTH,
              height: SETTING_HEIGHT,
            }}
            onClick={() => props.onOpen(item.code)}
          >
            <span className="org-module-icon org-module-icon-sm" aria-hidden="true">
              <Icon className="icon" />
            </span>
            <span className="org-module-text">
              <span className="org-module-title">
                {t(`org.company.${item.code}` as 'org.company.models')}
              </span>
              <span className="org-view-of">
                {t(`org.company.${item.code}.sub` as 'org.company.models.sub')}
              </span>
            </span>
          </button>
        );
      })}
    </>
  );
}
