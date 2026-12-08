import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// TypeScript view of the tables created by the SQL files in ./migrations.
// The SQL files are the source of truth (row level security, triggers, functions);
// keep this file in step with them.

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  mailDomain: text('mail_domain').notNull(),
  operatingMode: text('operating_mode', { enum: ['simulation', 'live'] }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const actors = pgTable('actors', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  kind: text('kind', { enum: ['human', 'agent'] }).notNull(),
  displayName: text('display_name').notNull(),
  email: text('email').notNull(),
  roleTitle: text('role_title').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const credentials = pgTable('credentials', {
  actorId: uuid('actor_id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  actorId: uuid('actor_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
