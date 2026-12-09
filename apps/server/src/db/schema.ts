import { bigint, date, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type {
  ActorStatus,
  AssignmentRule,
  DataClass,
  EventActorKind,
  JsonObject,
  ScopeType,
  TaskState,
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
  goalId: uuid('goal_id').notNull(),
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
});
