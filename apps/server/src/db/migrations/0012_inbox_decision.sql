-- Task_14: mailbox and decision AI. Collective addresses, categories, the
-- stored classification of each message to a collective address, the company
-- settings of the decision AI and the anomalies the system found. Written only
-- through actions of the catalog (Grundregel 15).

-- Collective addresses (Sammeladressen) of an org unit, e.g. vertrieb@firma.sim.
-- An address is never handed out twice: actors and groups share one namespace
-- (checked by the actions that create them).
create table mail_groups (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  name text not null check (length(name) between 1 and 100),
  email text not null check (length(email) between 3 and 200),
  org_unit_id uuid not null,
  -- The company goal the tasks made from its messages serve (one is required).
  goal_id uuid not null,
  created_by uuid not null,
  created_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, id),
  unique (tenant_id, email),
  foreign key (tenant_id, org_unit_id) references org_units (tenant_id, id),
  foreign key (tenant_id, goal_id) references goals (tenant_id, id),
  foreign key (tenant_id, created_by) references actors (tenant_id, id)
);

-- Messages go to one actor or to one collective address, never to both.
alter table messages alter column recipient_id drop not null;
alter table messages add column group_id uuid;
alter table messages add column sender_address text
  check (sender_address is null or length(sender_address) between 3 and 200);
alter table messages add constraint messages_group_fk
  foreign key (tenant_id, group_id) references mail_groups (tenant_id, id);
alter table messages add constraint messages_one_recipient
  check ((recipient_id is null) <> (group_id is null));
create index messages_group on messages (tenant_id, group_id, created_seq)
  where group_id is not null;
create index messages_task on messages (tenant_id, task_id) where task_id is not null;

-- Categories (company setting) of a collective address: which task type and
-- goal a classified message gets. New categories need no change of code.
create table message_categories (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  group_id uuid not null,
  code text not null check (code ~ '^[a-z][a-z0-9_]{1,39}$'),
  name text not null check (length(name) between 1 and 100),
  description text not null check (length(description) <= 500),
  -- Null: the built-in type `general`.
  task_type_code text,
  -- Null: the goal of the collective address.
  goal_id uuid,
  created_by uuid not null,
  created_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, group_id, code),
  foreign key (tenant_id, group_id) references mail_groups (tenant_id, id),
  foreign key (tenant_id, task_type_code) references task_types (tenant_id, code),
  foreign key (tenant_id, goal_id) references goals (tenant_id, id),
  foreign key (tenant_id, created_by) references actors (tenant_id, id)
);

-- How a message to a collective address was routed: classified (category,
-- one-line reason, model) or handed to a human (fallback, with the cause).
-- Written once; never changed.
create table message_classifications (
  tenant_id uuid not null references tenants (id),
  message_id uuid primary key references messages (id),
  status text not null check (status in ('classified', 'fallback')),
  category_code text check (category_code ~ '^[a-z][a-z0-9_]{1,39}$'),
  fallback_reason text check (fallback_reason ~ '^[a-z][a-z0-9_]{1,39}$'),
  reason text check (length(reason) <= 200),
  fields jsonb not null default '{}',
  call_id uuid,
  connector text,
  model text,
  task_id uuid not null,
  classified_at timestamptz not null,
  check ((status = 'classified') = (category_code is not null)),
  check ((status = 'fallback') = (fallback_reason is not null)),
  foreign key (tenant_id, task_id) references tasks (tenant_id, id)
);

-- Company settings of the decision AI (missing row: the defaults).
create table decision_settings (
  tenant_id uuid primary key references tenants (id),
  tool_loop_threshold integer not null check (tool_loop_threshold between 2 and 50),
  burn_factor integer not null check (burn_factor between 2 and 100),
  burn_minimum_micros bigint not null check (burn_minimum_micros >= 0),
  handoff_threshold integer not null check (handoff_threshold between 2 and 50),
  risk_actions text[] not null default '{}',
  updated_by uuid not null,
  updated_at timestamptz not null,
  foreign key (tenant_id, updated_by) references actors (tenant_id, id)
);

-- Anomalies found by the system. Reported to a human only (the next human in
-- the line); one report per fingerprint.
create table anomalies (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  kind text not null check (kind in ('tool_loop', 'budget_burn', 'handoffs')),
  fingerprint text not null check (length(fingerprint) between 1 and 200),
  agent_id uuid,
  task_id uuid,
  run_id uuid,
  recipient_id uuid not null,
  recipient_kind text not null default 'human' check (recipient_kind = 'human'),
  figures jsonb not null,
  detected_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, fingerprint),
  foreign key (tenant_id, recipient_id, recipient_kind) references actors (tenant_id, id, kind),
  foreign key (tenant_id, agent_id) references actors (tenant_id, id)
);
create index anomalies_recipient on anomalies (tenant_id, recipient_id, created_seq);

-- The decision AI may ask for an approval on top (reason `decision_ai`). The
-- decider stays a human (0006: approvals_decider_human).
alter table approvals drop constraint approvals_reason_check;
alter table approvals add constraint approvals_reason_check
  check (reason in ('action_class', 'permission_level', 'tenant_rule', 'agent', 'decision_ai'));

-- Costs of the system: which part of the system called (the decision AI).
alter table model_costs add column system_role text check (system_role in ('decision_ai'));
alter table model_costs add constraint model_costs_system_role_caller
  check (system_role is null or caller_kind = 'system');

alter table mail_groups enable row level security;
alter table message_categories enable row level security;
alter table message_classifications enable row level security;
alter table decision_settings enable row level security;
alter table anomalies enable row level security;
create policy tenant_isolation on mail_groups
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on message_categories
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on message_classifications
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on decision_settings
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on anomalies
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

-- Addresses, categories, classifications and anomalies are never changed or deleted.
grant select, insert on mail_groups, message_categories, message_classifications, anomalies
  to industryfour_app;
grant select, insert, update on decision_settings to industryfour_app;

-- Companies with messages to a collective address that are not routed yet.
-- Only ids leave the function; the work runs inside each company.
create function inbox_pending_tenants()
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select distinct m.tenant_id from messages m
    where m.group_id is not null
      and not exists (select 1 from message_classifications c where c.message_id = m.id)
  $$;
revoke all on function inbox_pending_tenants() from public;
grant execute on function inbox_pending_tenants() to industryfour_app;

-- Companies with agent activity since the given moment (runs, costs) or with
-- tasks waiting for acceptance: where the anomaly rules have something to look at.
create function anomaly_candidate_tenants(since timestamptz)
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select tenant_id from agent_runs where started_at >= since
    union
    select tenant_id from model_costs where booked_at >= since
    union
    select tenant_id from tasks where state = 'assigned'
  $$;
revoke all on function anomaly_candidate_tenants(timestamptz) from public;
grant execute on function anomaly_candidate_tenants(timestamptz) to industryfour_app;
