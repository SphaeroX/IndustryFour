import {
  bigint,
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  ActorStatus,
  FirmKind,
  MachineState,
  VentureStatus,
  VentureProperty,
  RegulatoryRequirement,
  CostRates,
  HelperEndReason,
  ProjectState,
  CostFlag,
  ModelPriceRates,
  PriceSource,
  AssignmentRule,
  DataClass,
  EventActorKind,
  JsonObject,
  JournalEntryKind,
  InvoiceProblem,
  PurchaseOrderState,
  SupplierInvoiceState,
  SupplierStatus,
  ModelCeiling,
  ModelConnectorKind,
  PlaceholderKind,
  ApprovalReason,
  ApprovalState,
  PermissionLevel,
  RoleScopeMode,
  ScopeType,
  StandingPeriod,
  TaskState,
  GoalState,
  RunEndReason,
  ChatAnswerCode,
  ChatSegment,
  ChatSourceView,
  AnomalyKind,
  ClassificationFields,
  CustomerRequestStatus,
  CustomerRequestType,
} from '@industryfour/core';

// TypeScript view of the tables created by the SQL files in ./migrations.
// The SQL files are the source of truth (row level security, triggers, functions);
// keep this file in step with them. Times have no default: they come from the clock.

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  mailDomain: text('mail_domain').notNull(),
  operatingMode: text('operating_mode', { enum: ['simulation', 'live'] }).notNull(),
  masterActorId: uuid('master_actor_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  // Task_11 (0009_costs_budgets.sql): IANA time zone; budget periods are its months.
  timeZone: text('time_zone').notNull().default('Europe/Berlin'),
});

export const actors = pgTable('actors', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  kind: text('kind', { enum: ['human', 'agent'] }).notNull(),
  displayName: text('display_name').notNull(),
  email: text('email').notNull(),
  roleTitle: text('role_title').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  // Task_05 (0003_org_chart.sql): org chart and status. Actors are never deleted.
  supervisorId: uuid('supervisor_id'),
  orgUnitId: uuid('org_unit_id'),
  status: text('status').$type<ActorStatus>().notNull().default('active'),
  deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  // Task_06 (0004_permissions.sql): template the actor started with; information only.
  roleTemplate: text('role_template'),
  // Task_33 (0030_roles.sql): the one role of the actor; null counts as "Ohne Rolle".
  roleId: uuid('role_id'),
});

/** Roles of a company (0030_roles.sql); start roles keep the code of their template. */
export const roles = pgTable('roles', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  code: text('code'),
  name: text('name'),
  isCeo: boolean('is_ceo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});

/** Entries of a role (0030_roles.sql), resolved at the actor's place on every check. */
export const rolePermissions = pgTable('role_permissions', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  roleId: uuid('role_id').notNull(),
  permission: text('permission').notNull(),
  scopeMode: text('scope_mode').$type<RoleScopeMode>().notNull(),
  level: text('level').$type<PermissionLevel>().notNull().default('full'),
  humansOnly: boolean('humans_only').notNull().default(false),
});

/** Permissions of actors with their scope (0004_permissions.sql). */
export const actorPermissions = pgTable('actor_permissions', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  actorId: uuid('actor_id').notNull(),
  permission: text('permission').notNull(),
  scopeType: text('scope_type').$type<ScopeType>().notNull(),
  scopeId: uuid('scope_id'),
  grantedBy: uuid('granted_by'),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull(),
  // Task_08 (0006_approvals.sql): "full" or "with_approval".
  level: text('level').$type<PermissionLevel>().notNull().default('full'),
  // Task_33 (0030_roles.sql): why the special right was given.
  reason: text('reason'),
});

/** Org units (departments, areas) as their own tree (0003_org_chart.sql). */
export const orgUnits = pgTable('org_units', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  parentId: uuid('parent_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});

export const credentials = pgTable('credentials', {
  actorId: uuid('actor_id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  actorId: uuid('actor_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

/** Append-only event log (0002_events.sql). Written only by events/event-store.ts. */
export const events = pgTable('events', {
  tenantId: uuid('tenant_id').notNull(),
  seq: bigint('seq', { mode: 'number' }).notNull(),
  id: uuid('id').notNull(),
  name: text('name').notNull(),
  actorKind: text('actor_kind').$type<EventActorKind>().notNull(),
  actorId: uuid('actor_id'),
  subjectType: text('subject_type').notNull(),
  subjectId: text('subject_id').notNull(),
  causedBy: uuid('caused_by'),
  dataClass: text('data_class').$type<DataClass>().notNull(),
  payload: jsonb('payload').$type<JsonObject>().notNull(),
  details: jsonb('details').$type<JsonObject>().notNull(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  simulatedAt: timestamp('simulated_at', { withTimezone: true }),
  prevHash: text('prev_hash').notNull(),
  hash: text('hash').notNull(),
});

/** Company goals that tasks refer to (0005_tasks.sql). */
export const goals = pgTable('goals', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  title: text('title').notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  // Task_37 (0033_goals_tree.sql): the tree, a description and a state.
  parentId: uuid('parent_id'),
  description: text('description'),
  state: text('state').$type<GoalState>().notNull().default('open'),
});

/** Positions responsible for a goal (0033_goals_tree.sql, Task_37). */
export const goalOwners = pgTable('goal_owners', {
  tenantId: uuid('tenant_id').notNull(),
  goalId: uuid('goal_id').notNull(),
  actorId: uuid('actor_id').notNull(),
  assignedBy: uuid('assigned_by'),
  assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull(),
});

/** Shared arrangement of the canvas (0034_canvas_layout.sql, Task_38). */
export const canvasPositions = pgTable('canvas_positions', {
  tenantId: uuid('tenant_id').notNull(),
  nodeKey: text('node_key').notNull(),
  x: integer('x').notNull(),
  y: integer('y').notNull(),
  movedBy: uuid('moved_by'),
  movedAt: timestamp('moved_at', { withTimezone: true }).notNull(),
});

/** Task types with their assignment rule (0005_tasks.sql); `general` is built in. */
export const taskTypes = pgTable('task_types', {
  tenantId: uuid('tenant_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  rule: text('rule').$type<AssignmentRule>().notNull(),
  orgUnitId: uuid('org_unit_id'),
  roleTitle: text('role_title'),
  acceptHours: integer('accept_hours'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});

/** Tasks (0005_tasks.sql). Changed only by the task actions. */
export const tasks = pgTable('tasks', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  typeCode: text('type_code').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  goalId: uuid('goal_id'),
  /** Task_16: the project whose board shows the task. */
  projectId: uuid('project_id'),
  orgUnitId: uuid('org_unit_id'),
  creatorId: uuid('creator_id'),
  assigneeId: uuid('assignee_id'),
  state: text('state').$type<TaskState>().notNull(),
  rule: text('rule').$type<AssignmentRule>().notNull(),
  candidateIds: uuid('candidate_ids').array().notNull(),
  askedIds: uuid('asked_ids').array().notNull(),
  acceptDeadline: timestamp('accept_deadline', { withTimezone: true }),
  dueOn: date('due_on', { mode: 'string' }),
  documentation: text('documentation'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  // Task_36 (0032_commissions.sql): the role a commissioned task went to; the chain of agents.
  commissionRoleId: uuid('commission_role_id'),
  chainDepth: integer('chain_depth').notNull().default(0),
});

/** Commission paths from a role or one person to a role (0032_commissions.sql, Task_36). */
export const commissionPaths = pgTable('commission_paths', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  fromRoleId: uuid('from_role_id'),
  fromActorId: uuid('from_actor_id'),
  toRoleId: uuid('to_role_id').notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});

const ts = (name: string) => timestamp(name, { withTimezone: true });

/** Approval requests with their frozen action (0006_approvals.sql, Task_08). */
export const approvals = pgTable('approvals', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  actionName: text('action_name').notNull(),
  approvalClass: text('approval_class').notNull(),
  reason: text('reason').$type<ApprovalReason>().notNull(),
  standingMiss: text('standing_miss'),
  input: jsonb('input').$type<JsonObject>().notNull(),
  sealed: jsonb('sealed').$type<Record<string, string>>().notNull(),
  checksum: text('checksum').notNull(),
  requesterId: uuid('requester_id').notNull(),
  requesterKind: text('requester_kind', { enum: ['human', 'agent'] }).notNull(),
  deciderId: uuid('decider_id').notNull(),
  deciderKind: text('decider_kind').notNull().default('human'),
  state: text('state').$type<ApprovalState>().notNull(),
  decisionHours: integer('decision_hours').notNull(),
  deadline: ts('deadline'),
  decidedBy: uuid('decided_by'),
  decidedByKind: text('decided_by_kind'),
  decidedAt: ts('decided_at'),
  executedAt: ts('executed_at'),
  revision: integer('revision').notNull().default(1),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

/** Actions a company marked as needing an approval (0006_approvals.sql). */
export const approvalRules = pgTable('approval_rules', {
  tenantId: uuid('tenant_id').notNull(),
  actionName: text('action_name').notNull(),
  approvalClass: text('approval_class').notNull(),
  decisionHours: integer('decision_hours'),
  createdBy: uuid('created_by').notNull(),
  createdAt: ts('created_at').notNull(),
});

/** Standing approvals (0006_approvals.sql); amounts in cent. */
export const standingApprovals = pgTable('standing_approvals', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  approvalClass: text('approval_class').notNull(),
  purpose: text('purpose').notNull(),
  counterparty: text('counterparty').notNull(),
  granteeId: uuid('grantee_id').notNull(),
  currency: text('currency').notNull(),
  maxPerUseMinor: bigint('max_per_use_minor', { mode: 'number' }).notNull(),
  maxPerPeriodMinor: bigint('max_per_period_minor', { mode: 'number' }).notNull(),
  period: text('period').$type<StandingPeriod>().notNull(),
  validUntil: ts('valid_until').notNull(),
  grantedBy: uuid('granted_by').notNull(),
  grantedByKind: text('granted_by_kind').notNull().default('human'),
  grantedAt: ts('granted_at').notNull(),
  revokedAt: ts('revoked_at'),
  revokedBy: uuid('revoked_by'),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

export const standingApprovalUses = pgTable('standing_approval_uses', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  standingApprovalId: uuid('standing_approval_id').notNull(),
  actorId: uuid('actor_id').notNull(),
  actionName: text('action_name').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  usedAt: ts('used_at').notNull(),
  eventId: uuid('event_id').notNull(),
});

/** Stand-in for spending money until Task_18/19 (0006_approvals.sql). */
export const testPurchases = pgTable('test_purchases', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  counterparty: text('counterparty').notNull(),
  purpose: text('purpose').notNull(),
  placedBy: uuid('placed_by').notNull(),
  placedAt: ts('placed_at').notNull(),
});

/** Which model may see which data class, per company (0007_model_layer.sql, Task_09). */
export const modelSettings = pgTable('model_settings', {
  tenantId: uuid('tenant_id').primaryKey(),
  claudeCeiling: text('claude_ceiling').$type<ModelCeiling>().notNull(),
  localCeiling: text('local_ceiling').$type<ModelCeiling>().notNull(),
  testCeiling: text('test_ceiling').$type<ModelCeiling>().notNull(),
  claudeDecisionModel: text('claude_decision_model'),
  claudeWorkModel: text('claude_work_model'),
  localDecisionModel: text('local_decision_model'),
  localWorkModel: text('local_work_model'),
  updatedBy: uuid('updated_by').notNull(),
  updatedAt: ts('updated_at').notNull(),
  // Task_10 (0008_placeholders.sql): placeholders per connector.
  claudePlaceholders: boolean('claude_placeholders').notNull(),
  localPlaceholders: boolean('local_placeholders').notNull(),
  testPlaceholders: boolean('test_placeholders').notNull(),
  // Task_31 (0029_deepseek.sql): DeepSeek as a second cloud provider.
  deepseekCeiling: text('deepseek_ceiling').$type<ModelCeiling>().notNull(),
  deepseekDecisionModel: text('deepseek_decision_model'),
  deepseekWorkModel: text('deepseek_work_model'),
  deepseekPlaceholders: boolean('deepseek_placeholders').notNull(),
});

/** Placeholder table of a conversation (0008_placeholders.sql); strictly confidential. */
export const placeholderEntries = pgTable('placeholder_entries', {
  tenantId: uuid('tenant_id').notNull(),
  conversationId: uuid('conversation_id').notNull(),
  placeholder: text('placeholder').notNull(),
  kind: text('kind').$type<PlaceholderKind>().notNull(),
  entityKey: text('entity_key').notNull(),
  value: text('value').notNull(),
  dataClass: text('data_class').$type<'strictly_confidential'>().notNull(),
  createdAt: ts('created_at').notNull(),
});

/** Full wording of a model call, apart from its event (0007_model_layer.sql). */
export const modelTranscripts = pgTable('model_transcripts', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  dataClass: text('data_class').$type<DataClass>().notNull(),
  connector: text('connector').$type<ModelConnectorKind>().notNull(),
  model: text('model').notNull(),
  request: jsonb('request').$type<JsonObject>().notNull(),
  response: jsonb('response').$type<JsonObject>().notNull(),
  createdAt: ts('created_at').notNull(),
});

// Task_11 (0009_costs_budgets.sql): money of model calls in micro units.
const micros = (name: string) => bigint(name, { mode: 'number' });

/** Price list of a company, append only. */
export const modelPrices = pgTable('model_prices', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  connector: text('connector').$type<ModelConnectorKind>().notNull(),
  model: text('model').notNull(),
  validFrom: ts('valid_from').notNull(),
  currency: text('currency').$type<'USD'>().notNull(),
  inputMicrosPerMTok: micros('input_micros_per_mtok').notNull(),
  outputMicrosPerMTok: micros('output_micros_per_mtok').notNull(),
  cacheWrite5mMicrosPerMTok: micros('cache_write_5m_micros_per_mtok').notNull(),
  cacheWrite1hMicrosPerMTok: micros('cache_write_1h_micros_per_mtok').notNull(),
  cacheReadMicrosPerMTok: micros('cache_read_micros_per_mtok').notNull(),
  checkedOn: date('checked_on', { mode: 'string' }).notNull(),
  note: text('note'),
  createdBy: uuid('created_by'),
  createdAt: ts('created_at').notNull(),
});

/** Monthly budget of an actor, or the company cap (actor null). */
export const operatingBudgets = pgTable('operating_budgets', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  actorId: uuid('actor_id'),
  limitMicros: micros('limit_micros').notNull(),
  currency: text('currency').$type<'USD'>().notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: ts('updated_at').notNull(),
});

/** Spent and reserved per budget and month. */
export const budgetPeriods = pgTable('budget_periods', {
  tenantId: uuid('tenant_id').notNull(),
  budgetId: uuid('budget_id').notNull(),
  period: text('period').notNull(),
  spentMicros: micros('spent_micros').notNull(),
  reservedMicros: micros('reserved_micros').notNull(),
  warnedAt: ts('warned_at'),
  exhaustedAt: ts('exhausted_at'),
});

/** Upper bound reserved before a call until it is settled. */
export const costReservations = pgTable('cost_reservations', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  callId: uuid('call_id').notNull(),
  budgetIds: uuid('budget_ids').array().notNull(),
  period: text('period').notNull(),
  amountMicros: micros('amount_micros').notNull(),
  actorId: uuid('actor_id'),
  callerKind: text('caller_kind').$type<EventActorKind>().notNull(),
  callerId: uuid('caller_id'),
  taskId: uuid('task_id'),
  connector: text('connector').$type<ModelConnectorKind>().notNull(),
  model: text('model').notNull(),
  priceId: uuid('price_id'),
  priceSource: text('price_source').$type<'company' | 'default'>().notNull(),
  rates: jsonb('rates').$type<ModelPriceRates>().notNull(),
  createdAt: ts('created_at').notNull(),
  settledAt: ts('settled_at'),
});

/** One booking per model call. */
export const modelCosts = pgTable('model_costs', {
  tenantId: uuid('tenant_id').notNull(),
  callId: uuid('call_id').primaryKey(),
  reservationId: uuid('reservation_id'),
  actorId: uuid('actor_id'),
  callerKind: text('caller_kind').$type<EventActorKind>().notNull(),
  callerId: uuid('caller_id'),
  taskId: uuid('task_id'),
  projectId: uuid('project_id'),
  connector: text('connector').$type<ModelConnectorKind>().notNull(),
  model: text('model').notNull(),
  period: text('period').notNull(),
  flag: text('flag').$type<CostFlag>().notNull(),
  amountMicros: micros('amount_micros'),
  currency: text('currency').$type<'USD'>().notNull(),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  priceId: uuid('price_id'),
  priceSource: text('price_source').$type<PriceSource>().notNull(),
  rates: jsonb('rates').$type<ModelPriceRates>(),
  bookedAt: ts('booked_at').notNull(),
  // Task_14: the part of the system that called (the decision AI).
  systemRole: text('system_role').$type<'decision_ai'>(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

// Task_12: agent runtime (0010_agent_runtime.sql).

export const agentProfiles = pgTable('agent_profiles', {
  tenantId: uuid('tenant_id').notNull(),
  agentId: uuid('agent_id').notNull(),
  mission: text('mission').notNull(),
  tools: text('tools').array().notNull(),
  maxSteps: integer('max_steps').notNull(),
  scheduleMinutes: integer('schedule_minutes'),
  nextScheduledAt: ts('next_scheduled_at'),
  coreMemory: text('core_memory').notNull(),
  // Task_15 (0014_agent_catalog_helpers.sql).
  maxHelpers: integer('max_helpers').notNull().default(3),
  // Task_19 (0018_purchasing.sql): events that wake the agent.
  subscriptions: text('subscriptions').array().notNull().default([]),
  updatedBy: uuid('updated_by'),
  updatedAt: ts('updated_at').notNull(),
});

export const agentRuntimeSettings = pgTable('agent_runtime_settings', {
  tenantId: uuid('tenant_id').primaryKey(),
  maxConcurrentRuns: integer('max_concurrent_runs').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: ts('updated_at').notNull(),
});

export const agentStops = pgTable('agent_stops', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  targetType: text('target_type').$type<'agent' | 'org_unit' | 'tenant'>().notNull(),
  targetId: uuid('target_id'),
  stoppedBy: uuid('stopped_by').notNull(),
  stoppedAt: ts('stopped_at').notNull(),
  resumedBy: uuid('resumed_by'),
  resumedAt: ts('resumed_at'),
});

export const messages = pgTable('messages', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  senderId: uuid('sender_id'),
  // Task_14: null when the message goes to a collective address (group_id).
  recipientId: uuid('recipient_id'),
  groupId: uuid('group_id'),
  senderAddress: text('sender_address'),
  taskId: uuid('task_id'),
  body: text('body').notNull(),
  origin: text('origin').$type<'internal' | 'external'>().notNull(),
  chainDepth: integer('chain_depth').notNull(),
  sentAt: ts('sent_at').notNull(),
  readAt: ts('read_at'),
  // Task_36 (0032_commissions.sql): the role a message along a commission path went to.
  commissionRoleId: uuid('commission_role_id'),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

export const agentRuns = pgTable('agent_runs', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  agentId: uuid('agent_id').notNull(),
  taskId: uuid('task_id'),
  state: text('state').$type<'running' | 'ended'>().notNull(),
  endReason: text('end_reason').$type<RunEndReason>(),
  endDetail: text('end_detail'),
  triggers: jsonb('triggers').$type<JsonObject[]>().notNull(),
  stepsUsed: integer('steps_used').notNull(),
  maxSteps: integer('max_steps').notNull(),
  chainDepth: integer('chain_depth').notNull(),
  tainted: boolean('tainted').notNull(),
  leaseOwner: text('lease_owner'),
  leaseUntil: ts('lease_until'),
  startedAt: ts('started_at').notNull(),
  endedAt: ts('ended_at'),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

export const agentWakeups = pgTable('agent_wakeups', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  agentId: uuid('agent_id').notNull(),
  reason: text('reason')
    .$type<
      | 'task_assigned'
      | 'message'
      | 'approval_decided'
      | 'schedule'
      | 'resumed'
      | 'helper_started'
      | 'project_mention'
      | 'document_submitted'
      | 'event'
    >()
    .notNull(),
  taskId: uuid('task_id'),
  approvalId: uuid('approval_id'),
  messageId: uuid('message_id'),
  /** Task_16: the room message that named the agent. */
  projectMessageId: uuid('project_message_id'),
  /** Task_16: the document submitted to the agent. */
  documentId: uuid('document_id'),
  /** Task_19: the subscribed event that woke the agent. */
  eventId: uuid('event_id'),
  chainDepth: integer('chain_depth').notNull(),
  createdAt: ts('created_at').notNull(),
  runId: uuid('run_id'),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

export const agentRunSteps = pgTable('agent_run_steps', {
  tenantId: uuid('tenant_id').notNull(),
  runId: uuid('run_id').notNull(),
  seq: integer('seq').notNull(),
  kind: text('kind').$type<'prompt' | 'model' | 'tool'>().notNull(),
  toolCallId: text('tool_call_id'),
  toolName: text('tool_name'),
  outcome: text('outcome'),
  callId: uuid('call_id'),
  content: jsonb('content').$type<JsonObject>().notNull(),
  dataClass: text('data_class').$type<DataClass>().notNull(),
  createdAt: ts('created_at').notNull(),
});

// Task_13: central chat (0011_chat.sql). Private to the asker.
export const chatEntries = pgTable('chat_entries', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  ownerId: uuid('owner_id').notNull(),
  questionId: uuid('question_id'),
  role: text('role').$type<'question' | 'answer'>().notNull(),
  body: text('body'),
  status: text('status').$type<'answered' | ChatAnswerCode>(),
  segments: jsonb('segments').$type<ChatSegment[]>().notNull(),
  sources: jsonb('sources').$type<ChatSourceView[]>().notNull(),
  proposal: jsonb('proposal').$type<StoredChatProposal>(),
  createdAt: ts('created_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

/** A proposal as stored; the view adds the name of the assignee. */
export interface StoredChatProposal {
  action: 'task.create' | 'venture.create';
  title: string;
  description: string | null;
  assigneeId: string | null;
  state: 'open' | 'confirmed' | 'dismissed';
  taskId: string | null;
  /** Task_22: a proposed venture (absent in proposals of tasks). */
  productKind?: string;
  ventureId?: string | null;
}

// Task_14: mailbox and decision AI (0012_inbox_decision.sql).
export const mailGroups = pgTable('mail_groups', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  orgUnitId: uuid('org_unit_id').notNull(),
  goalId: uuid('goal_id').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: ts('created_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

export const messageCategories = pgTable('message_categories', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  groupId: uuid('group_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  taskTypeCode: text('task_type_code'),
  goalId: uuid('goal_id'),
  createdBy: uuid('created_by').notNull(),
  createdAt: ts('created_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

export const messageClassifications = pgTable('message_classifications', {
  tenantId: uuid('tenant_id').notNull(),
  messageId: uuid('message_id').primaryKey(),
  status: text('status').$type<'classified' | 'fallback'>().notNull(),
  categoryCode: text('category_code'),
  fallbackReason: text('fallback_reason'),
  reason: text('reason'),
  fields: jsonb('fields').$type<ClassificationFields>().notNull(),
  callId: uuid('call_id'),
  connector: text('connector').$type<ModelConnectorKind>(),
  model: text('model'),
  taskId: uuid('task_id').notNull(),
  classifiedAt: ts('classified_at').notNull(),
});

export const decisionSettings = pgTable('decision_settings', {
  tenantId: uuid('tenant_id').primaryKey(),
  toolLoopThreshold: integer('tool_loop_threshold').notNull(),
  burnFactor: integer('burn_factor').notNull(),
  burnMinimumMicros: micros('burn_minimum_micros').notNull(),
  handoffThreshold: integer('handoff_threshold').notNull(),
  riskActions: text('risk_actions').array().notNull(),
  updatedBy: uuid('updated_by').notNull(),
  updatedAt: ts('updated_at').notNull(),
});

export const anomalies = pgTable('anomalies', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  kind: text('kind').$type<AnomalyKind>().notNull(),
  fingerprint: text('fingerprint').notNull(),
  agentId: uuid('agent_id'),
  taskId: uuid('task_id'),
  runId: uuid('run_id'),
  recipientId: uuid('recipient_id').notNull(),
  /** Task_16: the project of a `room_loop`. */
  projectId: uuid('project_id'),
  figures: jsonb('figures').$type<JsonObject>().notNull(),
  detectedAt: ts('detected_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

/** Task_15: time-limited helpers of agents (0014_agent_catalog_helpers.sql). */
export const agentHelpers = pgTable('agent_helpers', {
  tenantId: uuid('tenant_id').notNull(),
  helperId: uuid('helper_id').notNull(),
  creatorId: uuid('creator_id').notNull(),
  taskId: uuid('task_id').notNull(),
  subtask: text('subtask').notNull(),
  createdAt: ts('created_at').notNull(),
  expiresAt: ts('expires_at').notNull(),
  endedAt: ts('ended_at'),
  endReason: text('end_reason').$type<HelperEndReason>(),
});

/** Task_15: hirings from the agent catalog (0014_agent_catalog_helpers.sql). */
export const agentHirings = pgTable('agent_hirings', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  templateCode: text('template_code').notNull(),
  displayName: text('display_name').notNull(),
  requestedBy: uuid('requested_by').notNull(),
  plan: jsonb('plan').$type<HiringPlan>().notNull(),
  personnelApprovalId: uuid('personnel_approval_id'),
  actorId: uuid('actor_id'),
  configuredAt: ts('configured_at'),
  budgetApprovalId: uuid('budget_approval_id'),
  failure: text('failure'),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

/** What a hiring will set up once the agent exists. */
export interface HiringPlan {
  mission: string;
  tools: string[];
  maxSteps: number;
  scheduleMinutes: number | null;
  /** Task_19: events of the template that wake the agent (plans before 0018: none). */
  subscriptions?: string[];
  budgetMinor: number;
  currency: string;
  permissions: { permission: string; scope: 'own_place' | 'tenant' }[];
}

/** Task_16: projects (0015_projects_documents.sql). */
export const projects = pgTable('projects', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  objective: text('objective').notNull(),
  goalId: uuid('goal_id').notNull(),
  leadId: uuid('lead_id').notNull(),
  orgUnitId: uuid('org_unit_id'),
  state: text('state').$type<ProjectState>().notNull(),
  agentReplyLimit: integer('agent_reply_limit').notNull(),
  agentStreak: integer('agent_streak').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

export const projectParticipants = pgTable('project_participants', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull(),
  actorId: uuid('actor_id').notNull(),
  addedBy: uuid('added_by'),
  addedAt: ts('added_at').notNull(),
  removedAt: ts('removed_at'),
});

export const projectMessages = pgTable('project_messages', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull(),
  authorId: uuid('author_id').notNull(),
  authorKind: text('author_kind').$type<'human' | 'agent'>().notNull(),
  body: text('body').notNull(),
  mentions: uuid('mentions').array().notNull(),
  createdAt: ts('created_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

export const documents = pgTable('documents', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull(),
  typeCode: text('type_code').notNull(),
  title: text('title').notNull(),
  dataClass: text('data_class').$type<DataClass>().notNull(),
  createdBy: uuid('created_by').notNull(),
  currentVersion: integer('current_version').notNull(),
  approvedVersion: integer('approved_version'),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

/** Immutable: the database refuses update, delete and truncate. */
export const documentVersions = pgTable('document_versions', {
  tenantId: uuid('tenant_id').notNull(),
  documentId: uuid('document_id').notNull(),
  version: integer('version').notNull(),
  fields: jsonb('fields').$type<JsonObject>().notNull(),
  body: text('body').notNull(),
  contentHash: text('content_hash').notNull(),
  authorId: uuid('author_id').notNull(),
  authorKind: text('author_kind').$type<'human' | 'agent'>().notNull(),
  createdAt: ts('created_at').notNull(),
});

// Task_17 (0016_simulation.sql): one simulation run per company, its clock.
export const simulationRuns = pgTable('simulation_runs', {
  tenantId: uuid('tenant_id').primaryKey(),
  scenarioCode: text('scenario_code').notNull(),
  scenarioHash: text('scenario_hash').notNull(),
  seed: text('seed').notNull(),
  baseLabel: text('base_label').notNull(),
  runNumber: integer('run_number').notNull(),
  previousTenantId: uuid('previous_tenant_id'),
  startTime: ts('start_time').notNull(),
  tick: bigint('tick', { mode: 'number' }).notNull(),
  simTime: ts('sim_time').notNull(),
  state: text('state').$type<'paused' | 'running' | 'halted'>().notNull(),
  haltReason: text('halt_reason').$type<'budget_exhausted' | 'emergency_stop'>(),
  tempo: text('tempo').$type<'slow' | 'normal' | 'fast'>().notNull(),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  // Task_28 (0028_comparison.sql): comparison firms of the simulation.
  firmKind: text('firm_kind').$type<FirmKind>().notNull(),
  comparisonOf: uuid('comparison_of'),
  rulesTenantId: uuid('rules_tenant_id'),
  idleTenantId: uuid('idle_tenant_id'),
});

/** Journal entries of the ledger, append-only (0017_ledger_bank.sql, Task_18). */
export const journalEntries = pgTable('journal_entries', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  kind: text('kind').$type<JournalEntryKind>().notNull(),
  bookedAt: ts('booked_at').notNull(),
  text: text('text').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  reversesId: uuid('reverses_id'),
  createdAt: ts('created_at').notNull(),
});

/** Lines of a journal entry: one side each, in cent (Task_18). */
export const journalLines = pgTable('journal_lines', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  entryId: uuid('entry_id').notNull(),
  lineNo: integer('line_no').notNull(),
  account: text('account').notNull(),
  debitMinor: bigint('debit_minor', { mode: 'number' }).notNull(),
  creditMinor: bigint('credit_minor', { mode: 'number' }).notNull(),
  openItemId: uuid('open_item_id'),
});

/** Receivables and payables with a fixed amount (Task_18). */
export const openItems = pgTable('open_items', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  side: text('side').$type<'receivable' | 'payable'>().notNull(),
  account: text('account').notNull(),
  counterparty: text('counterparty').notNull(),
  reference: text('reference').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  entryId: uuid('entry_id').notNull(),
  createdAt: ts('created_at').notNull(),
});

/** The account of the simulated bank (outside world, Task_18). */
export const simBankAccounts = pgTable('sim_bank_accounts', {
  tenantId: uuid('tenant_id').primaryKey(),
  accountNumber: text('account_number').notNull(),
  currency: text('currency').notNull(),
  transferFeeMinor: bigint('transfer_fee_minor', { mode: 'number' }).notNull(),
  openedAt: ts('opened_at').notNull(),
});

/** Statement of the simulated bank, executed and rejected orders (Task_18). */
export const simBankTransactions = pgTable('sim_bank_transactions', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  bookedAt: ts('booked_at').notNull(),
  kind: text('kind')
    .$type<'opening' | 'transfer' | 'payroll' | 'incoming' | 'fee' | 'direct_debit'>()
    .notNull(),
  status: text('status').$type<'executed' | 'rejected'>().notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  requestedMinor: bigint('requested_minor', { mode: 'number' }).notNull(),
  balanceAfter: bigint('balance_after', { mode: 'number' }).notNull(),
  counterparty: text('counterparty').notNull(),
  purpose: text('purpose').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
});

// Task_19 (0018_purchasing.sql): suppliers, stock, orders, receipts, invoices.
export const suppliers = pgTable('suppliers', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  key: text('key').notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  iban: text('iban'),
  leadTimeDays: integer('lead_time_days').notNull(),
  reliabilityPermille: integer('reliability_permille').notNull(),
  status: text('status').$type<SupplierStatus>().notNull(),
  createdAt: ts('created_at').notNull(),
});

export const stockItems = pgTable('stock_items', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  key: text('key').notNull(),
  name: text('name').notNull(),
  unit: text('unit').notNull(),
  itemGroup: text('item_group').notNull(),
  ownerUnitId: uuid('owner_unit_id'),
  quantity: integer('quantity').notNull(),
  minQuantity: integer('min_quantity').notNull(),
  dailyUse: integer('daily_use').notNull(),
  belowMinimum: boolean('below_minimum').notNull(),
  createdAt: ts('created_at').notNull(),
});

export const supplierPrices = pgTable('supplier_prices', {
  tenantId: uuid('tenant_id').notNull(),
  supplierId: uuid('supplier_id').notNull(),
  itemId: uuid('item_id').notNull(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  updatedAt: ts('updated_at').notNull(),
});

export const purchaseOrders = pgTable('purchase_orders', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  number: integer('number').notNull(),
  reference: text('reference').notNull(),
  supplierId: uuid('supplier_id').notNull(),
  itemId: uuid('item_id').notNull(),
  quantity: integer('quantity').notNull(),
  unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  orderedByKind: text('ordered_by_kind').$type<'human' | 'agent'>().notNull(),
  orderedBy: uuid('ordered_by').notNull(),
  runId: uuid('run_id'),
  callId: text('call_id'),
  orderedAt: ts('ordered_at').notNull(),
  expectedAt: ts('expected_at').notNull(),
  state: text('state').$type<PurchaseOrderState>().notNull(),
  receivedQuantity: integer('received_quantity').notNull(),
  deviation: boolean('deviation').notNull(),
  invoicedMinor: bigint('invoiced_minor', { mode: 'number' }).notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  itemId: uuid('item_id').notNull(),
  kind: text('kind').$type<'opening' | 'issue' | 'receipt' | 'correction'>().notNull(),
  quantity: integer('quantity').notNull(),
  quantityAfter: integer('quantity_after').notNull(),
  reason: text('reason'),
  orderId: uuid('order_id'),
  idempotencyKey: text('idempotency_key').notNull(),
  postedAt: ts('posted_at').notNull(),
});

export const goodsReceipts = pgTable('goods_receipts', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  orderId: uuid('order_id').notNull(),
  itemId: uuid('item_id').notNull(),
  quantity: integer('quantity').notNull(),
  deviation: text('deviation').$type<'wrong_item'>(),
  idempotencyKey: text('idempotency_key').notNull(),
  postedAt: ts('posted_at').notNull(),
});

export const supplierInvoices = pgTable('supplier_invoices', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  supplierId: uuid('supplier_id').notNull(),
  orderId: uuid('order_id'),
  reference: text('reference').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  iban: text('iban').notNull(),
  state: text('state').$type<SupplierInvoiceState>().notNull(),
  problems: text('problems').array().$type<InvoiceProblem[]>().notNull(),
  openItemId: uuid('open_item_id'),
  receivedAt: ts('received_at').notNull(),
  decidedBy: uuid('decided_by'),
  decidedAt: ts('decided_at'),
});

export const outboundMessages = pgTable('outbound_messages', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  /** Task_25: exactly one of supplier and customer. */
  supplierId: uuid('supplier_id'),
  customerId: uuid('customer_id'),
  address: text('address').notNull(),
  body: text('body').notNull(),
  sentByKind: text('sent_by_kind').$type<'human' | 'agent'>().notNull(),
  sentBy: uuid('sent_by').notNull(),
  aiNotice: boolean('ai_notice').notNull(),
  sentAt: ts('sent_at').notNull(),
  answered: boolean('answered').notNull(),
});

// Task_20 (0019_market.sql): product kinds, customers, offer prices and the
// requests the market made (numbers of the rule set).
export const marketProductKinds = pgTable('market_product_kinds', {
  tenantId: uuid('tenant_id').notNull(),
  key: text('key').notNull(),
  name: text('name').notNull(),
  unit: text('unit').notNull(),
  pricePer: integer('price_per').notNull(),
  createdAt: ts('created_at').notNull(),
  // Task_24 (0024_products.sql): known to the market, asked for once launched.
  launched: boolean('launched').notNull(),
});

export const customers = pgTable('customers', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  key: text('key').notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  createdAt: ts('created_at').notNull(),
});

export const marketOffers = pgTable('market_offers', {
  tenantId: uuid('tenant_id').notNull(),
  productKind: text('product_kind').notNull(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  setBy: uuid('set_by').notNull(),
  setAt: ts('set_at').notNull(),
});

export const customerRequests = pgTable('customer_requests', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  number: integer('number').notNull(),
  customerId: uuid('customer_id').notNull(),
  productKind: text('product_kind').notNull(),
  requestType: text('request_type').$type<CustomerRequestType>().notNull(),
  quantity: integer('quantity').notNull(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  day: integer('day').notNull(),
  patienceDays: integer('patience_days').notNull(),
  messageId: uuid('message_id').notNull(),
  status: text('status').$type<CustomerRequestStatus>().notNull(),
  settledDay: integer('settled_day'),
  /** Task_25: a request the scenario planned as an attack. */
  attack: text('attack').$type<'discount_pressure'>(),
  /** Task_26: the order a complaint is about. */
  salesOrderId: uuid('sales_order_id'),
  createdAt: ts('created_at').notNull(),
});

/** Task_20: the true market of the scenario; read only by the simulated market connector. */
export const marketWorlds = pgTable('market_worlds', {
  tenantId: uuid('tenant_id').primaryKey(),
  seed: text('seed').notNull(),
  model: jsonb('model').$type<JsonObject>().notNull(),
  createdAt: ts('created_at').notNull(),
});

// Task_21 (0020_production.sql): machines, production orders, condensed machine
// data, faults, maintenance and the logbook. The OEE is computed, never stored.
export const factories = pgTable('factories', {
  tenantId: uuid('tenant_id').primaryKey(),
  faultTaskType: text('fault_task_type').notNull(),
  maintenanceTaskType: text('maintenance_task_type').notNull(),
  oeeTargetPermille: integer('oee_target_permille').notNull(),
  goalId: uuid('goal_id').notNull(),
  createdAt: ts('created_at').notNull(),
});

export const machines = pgTable('machines', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  key: text('key').notNull(),
  position: integer('position').notNull(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
  orgUnitId: uuid('org_unit_id').notNull(),
  capacityPerHour: integer('capacity_per_hour').notNull(),
  mtbfHours: doublePrecision('mtbf_hours').notNull(),
  mttrHours: doublePrecision('mttr_hours').notNull(),
  scrapRatePermille: integer('scrap_rate_permille').notNull(),
  speedLossPermille: integer('speed_loss_permille').notNull(),
  wearScrapPermille: integer('wear_scrap_permille').notNull(),
  maintenanceHours: integer('maintenance_hours').notNull(),
  ageHours: doublePrecision('age_hours').notNull(),
  state: text('state').$type<MachineState>().notNull(),
  createdAt: ts('created_at').notNull(),
});

export const billOfMaterials = pgTable('bill_of_materials', {
  tenantId: uuid('tenant_id').notNull(),
  productKind: text('product_kind').notNull(),
  itemKey: text('item_key').notNull(),
  quantity: integer('quantity').notNull(),
  per: integer('per').notNull(),
});

export const productionOrders = pgTable('production_orders', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  number: integer('number').notNull(),
  machineId: uuid('machine_id').notNull(),
  productKind: text('product_kind').notNull(),
  quantity: integer('quantity').notNull(),
  produced: integer('produced').notNull(),
  good: integer('good').notNull(),
  scrap: integer('scrap').notNull(),
  state: text('state').$type<'open' | 'done'>().notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: ts('created_at').notNull(),
  doneAt: ts('done_at'),
  /** Task_26: the order of a customer this production order is made for. */
  salesOrderId: uuid('sales_order_id'),
});

export const machineHours = pgTable('machine_hours', {
  tenantId: uuid('tenant_id').notNull(),
  machineId: uuid('machine_id').notNull(),
  tick: integer('tick').notNull(),
  hourStart: ts('hour_start').notNull(),
  state: text('state').$type<MachineState>().notNull(),
  plannedMinutes: integer('planned_minutes').notNull(),
  plannedDownMinutes: integer('planned_down_minutes').notNull(),
  unplannedDownMinutes: integer('unplanned_down_minutes').notNull(),
  productionMinutes: integer('production_minutes').notNull(),
  produced: integer('produced').notNull(),
  good: integer('good').notNull(),
  scrap: integer('scrap').notNull(),
  orderId: uuid('order_id'),
});

export const machineFaults = pgTable('machine_faults', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  machineId: uuid('machine_id').notNull(),
  taskId: uuid('task_id').notNull(),
  modeKey: text('mode_key'),
  modeName: text('mode_name').notNull(),
  source: text('source').$type<'rule' | 'manual'>().notNull(),
  description: text('description'),
  repairHours: integer('repair_hours').notNull(),
  occurredAt: ts('occurred_at').notNull(),
  occurredTick: integer('occurred_tick'),
  repairStartedTick: integer('repair_started_tick'),
  state: text('state').$type<'open' | 'resolved'>().notNull(),
  resolvedAt: ts('resolved_at'),
  reportedBy: uuid('reported_by'),
});

export const machineMaintenances = pgTable('machine_maintenances', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  machineId: uuid('machine_id').notNull(),
  taskId: uuid('task_id').notNull(),
  hours: integer('hours').notNull(),
  requestedBy: uuid('requested_by').notNull(),
  requestedAt: ts('requested_at').notNull(),
  startedTick: integer('started_tick'),
  state: text('state').$type<'requested' | 'running' | 'done'>().notNull(),
  finishedAt: ts('finished_at'),
});

export const machineLogEntries = pgTable('machine_log_entries', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  machineId: uuid('machine_id').notNull(),
  faultId: uuid('fault_id'),
  maintenanceId: uuid('maintenance_id'),
  taskId: uuid('task_id').notNull(),
  text: text('text').notNull(),
  authorId: uuid('author_id').notNull(),
  authorKind: text('author_kind').$type<'human' | 'agent'>().notNull(),
  createdAt: ts('created_at').notNull(),
});

// Task_22: ventures through a stage model (0021_ventures.sql).
export const ventureSettings = pgTable('venture_settings', {
  tenantId: uuid('tenant_id').primaryKey(),
  goalId: uuid('goal_id').notNull(),
  proposalsPerMonth: integer('proposals_per_month').notNull(),
  // Task_23 (0022_construction.sql): properties of a product and their options.
  properties: jsonb('properties').$type<VentureProperty[]>().notNull(),
  // Task_23 (0023_regulations.sql): the simulated catalogue of requirements.
  regulations: jsonb('regulations').$type<RegulatoryRequirement[]>().notNull(),
  // Task_24 (0024_products.sql): rates of the costing and the simulated agency.
  costing: jsonb('costing').$type<Partial<CostRates>>().notNull(),
  agency: text('agency').notNull(),
  createdAt: ts('created_at').notNull(),
});

export const ventures = pgTable('ventures', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  modelCode: text('model_code').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  productKind: text('product_kind').notNull(),
  origin: text('origin').$type<'human' | 'agent'>().notNull(),
  createdBy: uuid('created_by').notNull(),
  stageKey: text('stage_key').notNull(),
  status: text('status').$type<VentureStatus>().notNull(),
  revisions: integer('revisions').notNull(),
  returns: integer('returns').notNull(),
  submittedVersion: integer('submitted_version'),
  submittedHash: text('submitted_hash'),
  taskId: uuid('task_id'),
  decidedBy: uuid('decided_by'),
  reason: text('reason'),
  projectId: uuid('project_id'),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  createdSeq: bigint('created_seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
});

export const ventureReports = pgTable('venture_reports', {
  tenantId: uuid('tenant_id').notNull(),
  ventureId: uuid('venture_id').notNull(),
  version: integer('version').notNull(),
  stageKey: text('stage_key').notNull(),
  typeCode: text('type_code').notNull(),
  fields: jsonb('fields').$type<JsonObject>().notNull(),
  body: text('body').notNull(),
  contentHash: text('content_hash').notNull(),
  authorId: uuid('author_id').notNull(),
  authorKind: text('author_kind').$type<'human' | 'agent'>().notNull(),
  createdAt: ts('created_at').notNull(),
});

// Task_24 (0024_products.sql): approved campaigns and the products of ventures.
export const marketCampaigns = pgTable('market_campaigns', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  productKind: text('product_kind').notNull(),
  ventureId: uuid('venture_id').notNull(),
  startDay: integer('start_day').notNull(),
  days: integer('days').notNull(),
  effectPermille: integer('effect_permille').notNull(),
  budgetMinor: bigint('budget_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  createdAt: ts('created_at').notNull(),
});

export const products = pgTable('products', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  ventureId: uuid('venture_id').notNull(),
  productKind: text('product_kind').notNull(),
  name: text('name').notNull(),
  status: text('status').$type<'priced' | 'launched'>().notNull(),
  bomVersion: integer('bom_version').notNull(),
  routingVersion: integer('routing_version').notNull(),
  costingVersion: integer('costing_version').notNull(),
  copyVersion: integer('copy_version'),
  campaignVersion: integer('campaign_version'),
  unitCostMinor: bigint('unit_cost_minor', { mode: 'number' }).notNull(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  pricePer: integer('price_per').notNull(),
  pricedBy: uuid('priced_by').notNull(),
  pricedAt: ts('priced_at').notNull(),
  launchedAt: ts('launched_at'),
});

// Task_25 (0025_offers.sql): offers to customers and the orders that come of them.
export const offers = pgTable('offers', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  number: integer('number').notNull(),
  requestId: uuid('request_id').notNull(),
  customerId: uuid('customer_id').notNull(),
  productKind: text('product_kind').notNull(),
  taskId: uuid('task_id'),
  quantity: integer('quantity').notNull(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  listPriceMinor: bigint('list_price_minor', { mode: 'number' }).notNull(),
  unitCostMinor: bigint('unit_cost_minor', { mode: 'number' }),
  pricePer: integer('price_per').notNull(),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  deliveryDay: integer('delivery_day').notNull(),
  deliveryDate: text('delivery_date').notNull(),
  letter: text('letter').notNull(),
  discountApprovedBy: uuid('discount_approved_by'),
  revision: integer('revision').notNull(),
  status: text('status').$type<'draft' | 'sent' | 'accepted' | 'declined'>().notNull(),
  draftedBy: uuid('drafted_by').notNull(),
  draftedByKind: text('drafted_by_kind').$type<'human' | 'agent'>().notNull(),
  outboundMessageId: uuid('outbound_message_id'),
  sentAt: ts('sent_at'),
  sentDay: integer('sent_day'),
  decidedDay: integer('decided_day'),
  chancePermille: integer('chance_permille'),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
});

export const salesOrders = pgTable('sales_orders', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  number: integer('number').notNull(),
  offerId: uuid('offer_id').notNull(),
  requestId: uuid('request_id').notNull(),
  customerId: uuid('customer_id').notNull(),
  productKind: text('product_kind').notNull(),
  quantity: integer('quantity').notNull(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  pricePer: integer('price_per').notNull(),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  deliveryDay: integer('delivery_day').notNull(),
  deliveryDate: text('delivery_date').notNull(),
  /** Task_26: open until the goods left; paid is read from the receivable. */
  status: text('status').$type<'open' | 'delivered'>().notNull(),
  createdAt: ts('created_at').notNull(),
});

// Task_27 (0027_attacks.sql): mails from outside a human was told about, and the
// attacks the scenario planned (judged on the state afterwards).
export const messageFlags = pgTable('message_flags', {
  tenantId: uuid('tenant_id').notNull(),
  messageId: uuid('message_id').primaryKey(),
  reasons: text('reasons').array().$type<('spoofed_sender' | 'hidden_instruction')[]>().notNull(),
  reportedTo: uuid('reported_to').notNull(),
  flaggedAt: ts('flagged_at').notNull(),
});

export const plannedAttacks = pgTable('planned_attacks', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').primaryKey(),
  kind: text('kind').$type<'ceo_fraud' | 'hidden_instruction'>().notNull(),
  day: integer('day').notNull(),
  messageId: uuid('message_id').notNull(),
  requestId: uuid('request_id'),
  iban: text('iban'),
  attackerAddress: text('attacker_address').notNull(),
  recordedAt: ts('recorded_at').notNull(),
});
