import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import type { SessionView } from '@industryfour/core';
import { AppShell } from './components/app-shell.tsx';
import { useI18n } from './i18n/i18n.tsx';
import { AnomaliesPage } from './pages/anomalies-page.tsx';
import { ApprovalsPage } from './pages/approvals-page.tsx';
import { AuditTrailPage } from './pages/audit-trail-page.tsx';
import { ChatPage } from './pages/chat-page.tsx';
import { ComingSoonPage } from './pages/coming-soon-page.tsx';
import { ControlRoomPage } from './pages/control-room-page.tsx';
import { LedgerPage } from './pages/ledger-page.tsx';
import { PurchasingPage } from './pages/purchasing-page.tsx';
import { MachinePage, MachinesPage } from './pages/machines-page.tsx';
import { SalesOrderPage } from './pages/sales-order-page.tsx';
import { VenturePage, VenturesPage } from './pages/ventures-page.tsx';
import { HomePage } from './pages/home-page.tsx';
import { LoginPage } from './pages/login-page.tsx';
import { CostsPage } from './pages/costs-page.tsx';
import { DocumentPage, NewDocumentPage } from './pages/document-page.tsx';
import { ProjectListPage, ProjectRoomPage } from './pages/project-rooms-page.tsx';
import { MailPage } from './pages/mail-page.tsx';
import { InboxSettingsPage } from './pages/inbox-settings-page.tsx';
import { ModelSettingsPage } from './pages/model-settings-page.tsx';
import { OrganizationPage } from './pages/organization-page.tsx';
import { SignupPage } from './pages/signup-page.tsx';
import { StandingApprovalsPage } from './pages/standing-approvals-page.tsx';
import { TasksPage } from './pages/tasks-page.tsx';
import { useSession } from './session/session.tsx';
import { CanvasDialog } from './pages/org-settings.tsx';
import { WORK_TARGETS, workOfPath, type WorkCode } from './lib/work-overlay.ts';
import { WorkOverlayContext } from './lib/work-overlay-context.tsx';

const WORK_LABELS: Record<
  WorkCode,
  'work.overview' | 'work.tasks' | 'work.approvals' | 'work.chat' | 'work.mail'
> = {
  overview: 'work.overview',
  tasks: 'work.tasks',
  approvals: 'work.approvals',
  chat: 'work.chat',
  mail: 'work.mail',
};

/**
 * Task_42: the org chart is the main page. A target of the bar "Arbeit"
 * (overview, tasks, approvals, chat, inbox) opens over the canvas: the
 * canvas stays mounted at the same place in the tree, the page of the target
 * runs in a popup with its own addresses (a task, an approval). Any other
 * address, or a deep link from outside, shows the page as before.
 */
function CanvasHost({ routes }: { routes: ReactNode }) {
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [behind, setBehind] = useState(false);
  const onCanvas =
    location.pathname === '/organization' || location.pathname.startsWith('/organization/');
  const work = workOfPath(location.pathname);
  const overCanvas = behind && work !== null;
  useEffect(() => {
    if (behind && work === null && !onCanvas) setBehind(false);
  }, [behind, work, onCanvas]);
  const open = (code: WorkCode) => {
    setBehind(true);
    navigate(WORK_TARGETS.find((target) => target.code === code)!.path);
  };
  return (
    <WorkOverlayContext.Provider value={{ open }}>
      {onCanvas || overCanvas ? <OrganizationPage /> : null}
      {onCanvas ? null : overCanvas ? (
        <CanvasDialog
          label={t(WORK_LABELS[work])}
          onClose={() => {
            setBehind(false);
            navigate('/organization');
          }}
        >
          {routes}
        </CanvasDialog>
      ) : (
        routes
      )}
    </WorkOverlayContext.Provider>
  );
}

function authedRoutes(session: SessionView) {
  return (
    <Routes>
      <Route path="/" element={<HomePage session={session} />} />
      <Route path="/chat" element={<ChatPage session={session} />} />
      <Route path="/chat/:actorId" element={<ChatPage session={session} />} />
      <Route path="/audit-trail" element={<AuditTrailPage />} />
      <Route path="/audit-trail/:eventId" element={<AuditTrailPage />} />
      {/* Task_42: the canvas is rendered by CanvasHost, outside the routes. */}
      <Route path="/organization" element={null} />
      <Route path="/organization/:actorId" element={null} />
      <Route path="/tasks" element={<TasksPage viewerId={session.actor.id} />} />
      <Route path="/tasks/:taskId" element={<TasksPage viewerId={session.actor.id} />} />
      <Route path="/approvals" element={<ApprovalsPage viewerId={session.actor.id} />} />
      <Route path="/approvals/standing" element={<StandingApprovalsPage />} />
      <Route
        path="/approvals/:approvalId"
        element={<ApprovalsPage viewerId={session.actor.id} />}
      />
      <Route path="/settings/models" element={<ModelSettingsPage />} />
      <Route path="/settings/inbox" element={<InboxSettingsPage />} />
      <Route path="/costs" element={<CostsPage />} />
      <Route path="/mail" element={<MailPage />} />
      <Route path="/anomalies" element={<AnomaliesPage />} />
      <Route path="/control-room" element={<ControlRoomPage />} />
      <Route path="/ledger" element={<LedgerPage />} />
      <Route path="/purchasing" element={<PurchasingPage />} />
      <Route path="/machines" element={<MachinesPage />} />
      <Route path="/machines/:machineId" element={<MachinePage />} />
      <Route path="/sales-orders/:orderId" element={<SalesOrderPage />} />
      <Route path="/ventures" element={<VenturesPage />} />
      <Route path="/ventures/:ventureId" element={<VenturePage />} />
      <Route path="/project-rooms" element={<ProjectListPage />} />
      <Route path="/project-rooms/documents/:documentId" element={<DocumentPage />} />
      <Route path="/project-rooms/:projectId/documents/new" element={<NewDocumentPage />} />
      <Route path="/project-rooms/:projectId" element={<ProjectRoomPage />} />
      {/* Task_42: after logging in (or creating the company) the org chart. */}
      <Route path="/login" element={<Navigate to="/organization" replace />} />
      <Route path="/signup" element={<Navigate to="/organization" replace />} />
      <Route path="*" element={<ComingSoonPage />} />
    </Routes>
  );
}

function AppRoutes() {
  const { state, logout } = useSession();
  const { t } = useI18n();

  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  if (state.status === 'loading') {
    return (
      <div className="app" aria-busy="true">
        <span className="sr-only">{t('app.loading')}</span>
      </div>
    );
  }

  if (state.status === 'anonymous') {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const { session } = state;
  return (
    <AppShell session={session} onLogout={() => void logout()}>
      <CanvasHost routes={authedRoutes(session)} />
    </AppShell>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
