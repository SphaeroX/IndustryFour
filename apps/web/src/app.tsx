import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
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
      <Routes>
        <Route path="/" element={<HomePage session={session} />} />
        <Route path="/chat" element={<ChatPage session={session} />} />
        <Route path="/chat/:actorId" element={<ChatPage session={session} />} />
        <Route path="/audit-trail" element={<AuditTrailPage />} />
        <Route path="/audit-trail/:eventId" element={<AuditTrailPage />} />
        <Route path="/organization" element={<OrganizationPage />} />
        <Route path="/organization/:actorId" element={<OrganizationPage />} />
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
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/signup" element={<Navigate to="/" replace />} />
        <Route path="*" element={<ComingSoonPage />} />
      </Routes>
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
