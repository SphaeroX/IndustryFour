import type {
  SalesOrderChainView,
  AgentCatalogView,
  AgentDetailView,
  HiringView,
  AnomalyListView,
  MailboxView,
  InboxSettingsPageView,
  DecisionSettings,
  ActorPermissionsView,
  ApprovalDetailView,
  ApprovalListView,
  ApprovalSummaryView,
  StandingApprovalListView,
  StandingApprovalView,
  ActorView,
  ApiError,
  ChatOverviewView,
  DirectConversationView,
  KnowledgeConversationView,
  CostOverviewView,
  ModelPricesView,
  CreateTenantInput,
  DemoAccessView,
  EventDetailView,
  EventPage,
  LoginInput,
  ModelSettingsView,
  OrgChartView,
  OrgUnitView,
  OwnPermissionsView,
  RolesView,
  CommissionsView,
  RoleScopeMode,
  AccessLevel,
  ModuleCode,
  Scope,
  SessionView,
  GoalView,
  GoalDetailView,
  GoalsView,
  CanvasLayoutView,
  ArrangeCanvasInput,
  TaskDetailView,
  TaskListView,
  TaskSetupView,
  TaskSummaryView,
  ProjectSummaryView,
  ProjectRoomView,
  ProjectMessageView,
  ProjectBoardView,
  DocumentSummaryView,
  DocumentDetailView,
  DocumentVersionView,
  DocumentType,
  DocumentFields,
  SimulationTempo,
  SimulationView,
  LedgerView,
  PurchasingView,
  BankStatementView,
  MachinesPageView,
  MachineView,
  VentureDecision,
  VentureDetailView,
  VenturesPageView,
  VentureSummaryView,
  TaskOfferView,
} from '@industryfour/core';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: ApiError };

async function request<T>(method: string, url: string, body?: unknown): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, error: { error: 'internal_error' } };
  }
  if (response.status === 204) return { ok: true, data: undefined as T };
  const data: unknown = await response.json().catch(() => ({ error: 'internal_error' }));
  return response.ok
    ? { ok: true, data: data as T }
    : { ok: false, status: response.status, error: data as ApiError };
}

export type ApprovalDecision = 'approve' | 'reject' | 'request-revision';

/** Answer of an action that was filed as an approval request (202). */
export interface Requested {
  approval: ApprovalDetailView;
}

export type TaskStep = 'accept' | 'reject' | 'start' | 'document' | 'complete' | 'cancel';

/** The web UI talks to the server only through these calls (HTTP, JSON). */
export const api = {
  getSession: () => request<SessionView>('GET', '/api/session'),
  login: (input: LoginInput) => request<SessionView>('POST', '/api/session', input),
  logout: () => request<void>('DELETE', '/api/session'),
  createTenant: (input: CreateTenantInput) => request<SessionView>('POST', '/api/tenants', input),
  /** Nacharbeit Demo-Firma: the demo accounts; 404 when there is no demo. */
  getDemoAccess: () => request<DemoAccessView>('GET', '/api/demo-access'),
  listActors: () => request<ActorView[]>('GET', '/api/actors'),
  /** `query` comes from queryOfFilters() (lib/event-text.ts). */
  listEvents: (query: string) => request<EventPage>('GET', `/api/events${query}`),
  getEvent: (id: string) =>
    request<EventDetailView>('GET', `/api/events/${encodeURIComponent(id)}`),
  /** `root`: load the branch below this actor (collapsed branches load on demand). */
  getOrgChart: (root?: string) =>
    request<OrgChartView>(
      'GET',
      root ? `/api/org-chart?root=${encodeURIComponent(root)}` : '/api/org-chart',
    ),
  /** Task_08: filled at once by the top, otherwise a request for approval (202). */
  createActor: (input: Record<string, unknown>) =>
    request<{ actor: ActorView } | Requested>('POST', '/api/actors', input),
  moveActor: (id: string, input: { supervisorId?: string; orgUnitId?: string }) =>
    request<{ actor: ActorView }>('POST', `/api/actors/${encodeURIComponent(id)}/move`, input),
  deactivateActor: (id: string) =>
    request<{ actor: ActorView }>('POST', `/api/actors/${encodeURIComponent(id)}/deactivate`, {}),
  createOrgUnit: (input: { name: string; parentId?: string }) =>
    request<OrgUnitView>('POST', '/api/org-units', input),
  /** Agents (Task_12): definition and runs, emergency stop and resume. */
  getAgent: (id: string) =>
    request<AgentDetailView>('GET', `/api/agents/${encodeURIComponent(id)}`),
  configureAgent: (
    id: string,
    input: { mission: string; tools: string[]; maxSteps: number; maxHelpers?: number },
  ) => request<{ agentId: string }>('POST', `/api/agents/${encodeURIComponent(id)}/profile`, input),
  /** Task_15: the agent catalog; hiring is ready at once (201) or filed (202). */
  getAgentCatalog: () => request<AgentCatalogView>('GET', '/api/agent-catalog'),
  hireFromCatalog: (input: Record<string, unknown>) =>
    request<{ hiring: HiringView }>('POST', '/api/agent-catalog/hire', input),
  stopAgents: (input: { targetType: 'tenant' } | { targetType: 'agent'; targetId: string }) =>
    request<{ stopId: string }>('POST', '/api/agent-stops', input),
  resumeAgents: (stopId: string) =>
    request<{ stopId: string }>(
      'POST',
      `/api/agent-stops/${encodeURIComponent(stopId)}/resume`,
      {},
    ),
  /** Rights (Task_06): one's own, an actor's as the viewer may change them, giving and taking. */
  getOwnPermissions: () => request<OwnPermissionsView>('GET', '/api/session/permissions'),
  getActorPermissions: (id: string) =>
    request<ActorPermissionsView>('GET', `/api/actors/${encodeURIComponent(id)}/permissions`),
  grantPermission: (id: string, permission: string, scope: Scope, reason?: string) =>
    request<unknown>('POST', `/api/actors/${encodeURIComponent(id)}/permissions`, {
      ...changeInput(permission, scope),
      ...(reason ? { reason } : {}),
    }),
  /** Tasks (Task_07): the inbox, one task, the form, and the steps of a task. */
  listTasks: () => request<TaskListView>('GET', '/api/tasks'),
  getTaskSummary: () => request<TaskSummaryView>('GET', '/api/tasks/summary'),
  getTaskSetup: () => request<TaskSetupView>('GET', '/api/tasks/setup'),
  getTask: (id: string) => request<TaskDetailView>('GET', `/api/tasks/${encodeURIComponent(id)}`),
  createTask: (input: Record<string, unknown>) =>
    request<TaskDetailView>('POST', '/api/tasks', input),
  taskStep: (id: string, step: TaskStep, input: Record<string, unknown> = {}) =>
    request<TaskDetailView | { id: string }>(
      'POST',
      `/api/tasks/${encodeURIComponent(id)}/${step}`,
      input,
    ),
  /** Approvals (Task_08): the inbox, one request, the three outcomes, resubmitting. */
  listApprovals: () => request<ApprovalListView>('GET', '/api/approvals'),
  getApprovalSummary: () => request<ApprovalSummaryView>('GET', '/api/approvals/summary'),
  getApproval: (id: string) =>
    request<ApprovalDetailView>('GET', `/api/approvals/${encodeURIComponent(id)}`),
  decideApproval: (
    id: string,
    step: ApprovalDecision,
    input: { checksum: string; reason?: string },
  ) =>
    request<ApprovalDetailView>('POST', `/api/approvals/${encodeURIComponent(id)}/${step}`, input),
  resubmitApproval: (id: string, input: Record<string, unknown>) =>
    request<Requested>('POST', `/api/approvals/${encodeURIComponent(id)}/resubmit`, input),
  listStandingApprovals: () => request<StandingApprovalListView>('GET', '/api/standing-approvals'),
  createStandingApproval: (input: Record<string, unknown>) =>
    request<StandingApprovalView>('POST', '/api/standing-approvals', input),
  revokeStandingApproval: (id: string) =>
    request<StandingApprovalView>(
      'POST',
      `/api/standing-approvals/${encodeURIComponent(id)}/revoke`,
      {},
    ),
  placeTestPurchase: (input: Record<string, unknown>) =>
    request<{ purchase: { id: string } } | Requested>('POST', '/api/test-purchases', input),
  /** AI models (Task_09): which model may see which data class. */
  getModelSettings: () => request<ModelSettingsView>('GET', '/api/model-settings'),
  updateModelSettings: (input: Record<string, unknown>) =>
    request<ModelSettingsView>('POST', '/api/model-settings', input),
  /** Model costs and operating budgets (Task_11). */
  getCosts: (period?: string) =>
    request<CostOverviewView>(
      'GET',
      period ? `/api/costs?period=${encodeURIComponent(period)}` : '/api/costs',
    ),
  /** Filled at once by the top, otherwise a request for approval (202, class money). */
  setOperatingBudget: (input: { actorId?: string; amountMinor: number; currency: 'USD' }) =>
    request<{ budgetId: string } | Requested>('POST', '/api/operating-budgets', input),
  getModelPrices: () => request<ModelPricesView>('GET', '/api/model-prices'),
  addModelPrice: (input: Record<string, unknown>) =>
    request<ModelPricesView | Requested>('POST', '/api/model-prices', input),
  /** Central chat (Task_13): conversations, the company knowledge, messages, proposals. */
  getChat: () => request<ChatOverviewView>('GET', '/api/chat'),
  getKnowledge: () => request<KnowledgeConversationView>('GET', '/api/chat/knowledge'),
  askKnowledge: (question: string) =>
    request<KnowledgeConversationView>('POST', '/api/chat/knowledge', { question }),
  getConversation: (actorId: string) =>
    request<DirectConversationView>('GET', `/api/chat/with/${encodeURIComponent(actorId)}`),
  sendMessage: (recipientId: string, body: string) =>
    request<{ messageId: string }>('POST', '/api/messages', { recipientId, body }),
  /** A task needs its goal; a venture (Task_22) none. */
  confirmProposal: (entryId: string, goalId?: string) =>
    request<KnowledgeConversationView>(
      'POST',
      `/api/chat/proposals/${encodeURIComponent(entryId)}/confirm`,
      goalId ? { goalId } : {},
    ),
  dismissProposal: (entryId: string) =>
    request<KnowledgeConversationView>(
      'POST',
      `/api/chat/proposals/${encodeURIComponent(entryId)}/dismiss`,
      {},
    ),
  getMailbox: () => request<MailboxView>('GET', '/api/mailbox'),
  sendMail: (input: { to: string; body: string }) =>
    request<{ messageId: string }>('POST', '/api/mail', input),
  getAnomalies: () => request<AnomalyListView>('GET', '/api/anomalies'),
  /** Task_18: ledger, open items, payments and the statement of the simulated bank. */
  getLedger: () => request<LedgerView>('GET', '/api/ledger'),
  getBankStatement: () => request<BankStatementView>('GET', '/api/bank/statement'),
  executePayment: (input: {
    openItemId: string;
    amountMinor: number;
    currency: string;
    counterparty: string;
    purpose: string;
  }) =>
    request<{ payment: { status: 'executed' | 'rejected' } } | Requested>(
      'POST',
      '/api/payments',
      input,
    ),
  reverseEntry: (entryId: string, reason: string) =>
    request<LedgerView>('POST', `/api/ledger/entries/${encodeURIComponent(entryId)}/reverse`, {
      reason,
    }),
  // Task_25: the offer for the customer request of a task; the offer price of a kind.
  setMarketOffer: (productKind: string, priceMinor: number) =>
    request<{ offer: unknown }>('POST', '/api/market-offers', { productKind, priceMinor }),
  getTaskOffer: (taskId: string) =>
    request<TaskOfferView>('GET', `/api/tasks/${encodeURIComponent(taskId)}/offer`),
  // Task_26: an order with its chain, and the order a task belongs to.
  getSalesOrder: (id: string) =>
    request<SalesOrderChainView>('GET', `/api/sales-orders/${encodeURIComponent(id)}`),
  getTaskSalesOrder: (taskId: string) =>
    request<{ salesOrderId: string; number: number }>(
      'GET',
      `/api/tasks/${encodeURIComponent(taskId)}/sales-order`,
    ),
  draftOffer: (taskId: string, letter: string) =>
    request<{ offer: unknown }>('POST', `/api/tasks/${encodeURIComponent(taskId)}/offer`, {
      letter,
    }),
  sendOffer: (taskId: string, revision: number) =>
    request<{ offer: unknown } | Requested>(
      'POST',
      `/api/tasks/${encodeURIComponent(taskId)}/offer/send`,
      { revision },
    ),
  discountOffer: (taskId: string, priceMinor: number) =>
    request<{ offer: unknown } | Requested>(
      'POST',
      `/api/tasks/${encodeURIComponent(taskId)}/offer/discount`,
      { priceMinor },
    ),
  /** Task_21: machines, production orders, faults and maintenance. */
  getMachines: () => request<MachinesPageView>('GET', '/api/machines'),
  // Task_22: ventures of product development.
  getVentures: () => request<VenturesPageView>('GET', '/api/ventures'),
  getVenture: (id: string) =>
    request<VentureDetailView>('GET', `/api/ventures/${encodeURIComponent(id)}`),
  createVenture: (input: { title: string; description: string; productKind: string }) =>
    request<{ venture: { ventureId: string; taskId: string | null } }>(
      'POST',
      '/api/ventures',
      input,
    ),
  decideVenture: (
    id: string,
    input: {
      decision: VentureDecision;
      version: number;
      contentHash: string;
      reason?: string;
      leadId?: string;
    },
  ) =>
    request<{ decision: { status: string; taskId: string | null } }>(
      'POST',
      `/api/ventures/${encodeURIComponent(id)}/decision`,
      input,
    ),
  getProjectVenture: (projectId: string) =>
    request<{ venture: VentureSummaryView | null }>(
      'GET',
      `/api/projects/${encodeURIComponent(projectId)}/venture`,
    ),
  getMachine: (id: string) =>
    request<MachineView>('GET', `/api/machines/${encodeURIComponent(id)}`),
  createProductionOrder: (input: { machineId: string; productKind: string; quantity: number }) =>
    request<{ order: { orderId: string; number: string } }>(
      'POST',
      '/api/production-orders',
      input,
    ),
  reportMachineFault: (input: { machineId: string; description: string }) =>
    request<{ fault: { faultId: string; taskId: string } }>('POST', '/api/machine-faults', input),
  requestMachineMaintenance: (input: { machineId: string; note?: string }) =>
    request<{ maintenance: { maintenanceId: string; taskId: string } }>(
      'POST',
      '/api/machine-maintenances',
      input,
    ),
  /** Task_19: stock, orders, supplier invoices and suppliers. */
  getPurchasing: () => request<PurchasingView>('GET', '/api/purchasing'),
  placePurchaseOrder: (input: { supplierId: string; itemId: string; quantity: number }) =>
    request<{ order: unknown } | Requested>('POST', '/api/purchase-orders', input),
  postGoodsReceipt: (orderId: string, input: { itemId: string; quantity: number }) =>
    request<{ receipt: unknown }>(
      'POST',
      `/api/purchase-orders/${encodeURIComponent(orderId)}/receipts`,
      input,
    ),
  resolveSupplierInvoice: (invoiceId: string, decision: 'accept' | 'reject') =>
    request<unknown>('POST', `/api/supplier-invoices/${encodeURIComponent(invoiceId)}/resolve`, {
      decision,
    }),
  /** Task_17: the simulation clock of the control room. */
  getSimulation: () => request<SimulationView>('GET', '/api/simulation'),
  startSimulation: (tempo?: SimulationTempo) =>
    request<SimulationView>('POST', '/api/simulation/start', tempo ? { tempo } : {}),
  pauseSimulation: () => request<SimulationView>('POST', '/api/simulation/pause', {}),
  stepSimulation: () => request<SimulationView>('POST', '/api/simulation/step', {}),
  setSimulationTempo: (tempo: SimulationTempo) =>
    request<SimulationView>('POST', '/api/simulation/tempo', { tempo }),
  /** A new run of the scenario as a new company; the session moves there. */
  resetSimulation: (input: { password: string; seed?: string }) =>
    request<SessionView>('POST', '/api/simulation/reset', input),
  /** B7: settings page of the mailbox and the decision AI. */
  getInboxSettings: () => request<InboxSettingsPageView>('GET', '/api/settings/inbox'),
  createMailGroup: (input: Record<string, unknown>) =>
    request<{ groupId: string; email: string }>('POST', '/api/mail-groups', input),
  createMessageCategory: (input: Record<string, unknown>) =>
    request<{ categoryId: string }>('POST', '/api/message-categories', input),
  updateDecisionSettings: (input: Record<string, unknown>) =>
    request<{ settings: DecisionSettings }>('POST', '/api/decision-settings', input),
  // Task_16: project rooms and handoff documents.
  listProjects: () => request<ProjectSummaryView[]>('GET', '/api/projects'),
  createProject: (input: Record<string, unknown>) =>
    request<{ id: string }>('POST', '/api/projects', input),
  getProject: (id: string) =>
    request<ProjectRoomView>('GET', `/api/projects/${encodeURIComponent(id)}`),
  addParticipant: (id: string, actorId: string) =>
    request<unknown>('POST', `/api/projects/${encodeURIComponent(id)}/participants`, { actorId }),
  removeParticipant: (id: string, actorId: string) =>
    request<unknown>('POST', `/api/projects/${encodeURIComponent(id)}/participants/remove`, {
      actorId,
    }),
  getProjectMessages: (id: string) =>
    request<ProjectMessageView[]>('GET', `/api/projects/${encodeURIComponent(id)}/messages`),
  postProjectMessage: (id: string, body: string) =>
    request<{ id: string }>('POST', `/api/projects/${encodeURIComponent(id)}/messages`, { body }),
  getProjectBoard: (id: string) =>
    request<ProjectBoardView>('GET', `/api/projects/${encodeURIComponent(id)}/board`),
  getProjectDocuments: (id: string) =>
    request<DocumentSummaryView[]>('GET', `/api/projects/${encodeURIComponent(id)}/documents`),
  createDocument: (projectId: string, input: Record<string, unknown>) =>
    request<{ id: string; version: number }>(
      'POST',
      `/api/projects/${encodeURIComponent(projectId)}/documents`,
      input,
    ),
  getDocumentTypes: () =>
    request<{ types: DocumentType[]; problems: string[] }>('GET', '/api/document-types'),
  getDocument: (id: string) =>
    request<DocumentDetailView>('GET', `/api/documents/${encodeURIComponent(id)}`),
  getDocumentVersion: (id: string, version: number) =>
    request<DocumentVersionView>(
      'GET',
      `/api/documents/${encodeURIComponent(id)}/versions/${version}`,
    ),
  writeDocumentVersion: (id: string, fields: DocumentFields) =>
    request<{ id: string; version: number }>(
      'POST',
      `/api/documents/${encodeURIComponent(id)}/versions`,
      { fields },
    ),
  submitDocument: (id: string, version: number) =>
    request<{ approvalId?: string }>('POST', `/api/documents/${encodeURIComponent(id)}/submit`, {
      version,
    }),
  createGoal: (title: string) => request<GoalView>('POST', '/api/goals', { title }),
  revokePermission: (id: string, permission: string, scope: Scope) =>
    request<unknown>(
      'POST',
      `/api/actors/${encodeURIComponent(id)}/permissions/revoke`,
      changeInput(permission, scope),
    ),
  /** Roles (Task_33): the roles of the company, new roles, their rights, the role of an actor. */
  getRoles: () => request<RolesView>('GET', '/api/roles'),
  createRole: (name: string) => request<RolesView>('POST', '/api/roles', { name }),
  changeRole: (
    id: string,
    input: { change: 'add' | 'remove'; permission: string; scope: RoleScopeMode },
  ) => request<RolesView>('POST', `/api/roles/${encodeURIComponent(id)}/entries`, input),
  assignRole: (actorId: string, roleId: string) =>
    request<ActorPermissionsView>('POST', `/api/actors/${encodeURIComponent(actorId)}/role`, {
      roleId,
    }),
  /** Task_34: the level of a role on a module. */
  setRoleAccess: (
    id: string,
    input: { module: ModuleCode; level: AccessLevel | 'none'; scope: RoleScopeMode },
  ) => request<RolesView>('POST', `/api/roles/${encodeURIComponent(id)}/access`, input),
  /** Task_34: the special access of one actor to a module. */
  setActorAccess: (
    actorId: string,
    input: {
      module: ModuleCode;
      level: AccessLevel | 'none';
      scopeType: 'tenant' | 'org_unit';
      scopeId?: string;
      reason?: string;
    },
  ) => request<RolesView>('POST', `/api/actors/${encodeURIComponent(actorId)}/access`, input),
  /** Task_36: commission paths between roles; tasks and messages along them. */
  getCommissions: (roleId?: string) =>
    request<CommissionsView>(
      'GET',
      `/api/commissions${roleId ? `?roleId=${encodeURIComponent(roleId)}` : ''}`,
    ),
  createCommissionPath: (input: { fromRoleId?: string; fromActorId?: string; toRoleId: string }) =>
    request<CommissionsView>('POST', '/api/commission-paths', input),
  deleteCommissionPath: (id: string) =>
    request<CommissionsView>('POST', `/api/commission-paths/${encodeURIComponent(id)}/delete`),
  commissionTask: (input: {
    toRoleId: string;
    title: string;
    goalId: string;
    description?: string;
  }) => request<{ id: string; assigneeId: string | null }>('POST', '/api/commissions/tasks', input),
  // Task_37: the goal tree.
  getGoals: () => request<GoalsView>('GET', '/api/goals'),
  // Task_38: the shared arrangement of the canvas.
  getCanvas: () => request<CanvasLayoutView>('GET', '/api/canvas'),
  arrangeCanvas: (input: ArrangeCanvasInput) =>
    request<CanvasLayoutView>('POST', '/api/canvas', input),
  getGoal: (id: string) => request<GoalDetailView>('GET', `/api/goals/${encodeURIComponent(id)}`),
  createSubGoal: (input: { title: string; parentId?: string; description?: string }) =>
    request<GoalView>('POST', '/api/goals', input),
  moveGoal: (id: string, parentId: string | null) =>
    request<GoalsView>(
      'POST',
      `/api/goals/${encodeURIComponent(id)}/move`,
      parentId ? { parentId } : {},
    ),
  setGoalState: (id: string, state: string, confirm?: boolean) =>
    request<GoalsView>('POST', `/api/goals/${encodeURIComponent(id)}/state`, {
      state,
      ...(confirm ? { confirm } : {}),
    }),
  assignGoalOwner: (id: string, actorId: string) =>
    request<GoalsView>('POST', `/api/goals/${encodeURIComponent(id)}/owners`, { actorId }),
  unassignGoalOwner: (id: string, actorId: string) =>
    request<GoalsView>(
      'POST',
      `/api/goals/${encodeURIComponent(id)}/owners/${encodeURIComponent(actorId)}/delete`,
    ),
};

function changeInput(permission: string, scope: Scope) {
  return scope.type === 'tenant'
    ? { permission, scopeType: 'tenant' }
    : { permission, scopeType: scope.type, scopeId: scope.id };
}
