-- Task_15: hiring from the agent catalog and time-limited helpers (co-workers).
-- Written only through actions of the catalog (Grundregel 15).

-- Helpers an agent may have at the same time (default 3, 0..10).
alter table agent_profiles
  add column max_helpers integer not null default 3 check (max_helpers between 0 and 10);

-- A helper starts with a wake-up of its own (its subtask), never with the task
-- of its creator: one running run per task stays the creator's.
alter table agent_wakeups drop constraint agent_wakeups_reason_check;
alter table agent_wakeups add constraint agent_wakeups_reason_check check (reason in
  ('task_assigned', 'message', 'approval_decided', 'schedule', 'resumed', 'helper_started'));

-- A helper is an agent with an end: created by an agent for one of its tasks,
-- ended (and deactivated) with that task, at its lifetime or by a stop. Never deleted.
create table agent_helpers (
  tenant_id uuid not null references tenants (id),
  helper_id uuid not null,
  creator_id uuid not null,
  task_id uuid not null,
  subtask text not null check (length(subtask) between 1 and 2000),
  created_at timestamptz not null,
  expires_at timestamptz not null,
  ended_at timestamptz,
  end_reason text check (end_reason in
    ('done', 'task_closed', 'expired', 'stopped', 'budget', 'creator_ended', 'run_ended')),
  primary key (tenant_id, helper_id),
  foreign key (tenant_id, helper_id) references actors (tenant_id, id),
  foreign key (tenant_id, creator_id) references actors (tenant_id, id),
  check ((ended_at is null) = (end_reason is null)),
  check (helper_id <> creator_id)
);
create index agent_helpers_active on agent_helpers (tenant_id, creator_id) where ended_at is null;

-- A hiring from the catalog: the plan of the person who filed it, the requests
-- it waits for and the agent once it exists. The state is derived from these.
create table agent_hirings (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  template_code text not null,
  display_name text not null,
  requested_by uuid not null,
  plan jsonb not null,
  personnel_approval_id uuid,
  actor_id uuid,
  configured_at timestamptz,
  budget_approval_id uuid,
  failure text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  created_seq bigint generated always as identity,
  foreign key (tenant_id, requested_by) references actors (tenant_id, id),
  check (personnel_approval_id is not null or actor_id is not null)
);
create index agent_hirings_personnel on agent_hirings (tenant_id, personnel_approval_id);
create index agent_hirings_budget on agent_hirings (tenant_id, budget_approval_id);

alter table agent_helpers enable row level security;
alter table agent_hirings enable row level security;
create policy tenant_isolation on agent_helpers
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on agent_hirings
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update on agent_helpers, agent_hirings to industryfour_app;

-- The wake tick also looks at companies with helpers to end (lifetime passed).
create or replace function agent_runtime_due_tenants(at timestamptz)
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select tenant_id from agent_wakeups where run_id is null
    union
    select tenant_id from agent_runs where state = 'running' and lease_until < at
    union
    select tenant_id from agent_profiles where next_scheduled_at <= at
    union
    select tenant_id from agent_helpers where ended_at is null
  $$;
