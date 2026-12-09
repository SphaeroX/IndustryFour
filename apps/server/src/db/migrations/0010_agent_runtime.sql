-- Task_12: agent runtime. Runs, steps, wake-ups, stops and messages live in the
-- database, so they survive a restart (docs/research/Task_12-agenten-laufzeit.md).
-- Written only through actions of the catalog (Grundregel 15).

-- Definition of an agent; a missing row means the defaults (Task_12 core).
create table agent_profiles (
  tenant_id uuid not null references tenants (id),
  agent_id uuid not null,
  mission text not null default '' check (length(mission) <= 4000),
  tools text[] not null,
  max_steps integer not null check (max_steps between 1 and 50),
  schedule_minutes integer check (schedule_minutes between 15 and 10080),
  next_scheduled_at timestamptz,
  core_memory text not null default '' check (length(core_memory) <= 2000),
  updated_by uuid,
  updated_at timestamptz not null,
  primary key (tenant_id, agent_id),
  foreign key (tenant_id, agent_id) references actors (tenant_id, id)
);

-- Company settings of the runtime (missing row: defaults).
create table agent_runtime_settings (
  tenant_id uuid primary key references tenants (id),
  max_concurrent_runs integer not null check (max_concurrent_runs between 1 and 20),
  updated_by uuid,
  updated_at timestamptz not null
);

-- Emergency stop: active while resumed_at is empty; never deleted.
create table agent_stops (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  target_type text not null check (target_type in ('agent', 'org_unit', 'tenant')),
  target_id uuid,
  stopped_by uuid not null,
  stopped_at timestamptz not null,
  resumed_by uuid,
  resumed_at timestamptz,
  check ((target_type = 'tenant') = (target_id is null))
);
create index agent_stops_active on agent_stops (tenant_id) where resumed_at is null;

-- Internal messages (origin: external for content from outside, Task_14).
create table messages (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  sender_id uuid,
  recipient_id uuid not null,
  task_id uuid,
  body text not null check (length(body) between 1 and 8000),
  origin text not null check (origin in ('internal', 'external')),
  -- Length of the chain of agent messages this one belongs to (0: from a human).
  chain_depth integer not null check (chain_depth >= 0),
  sent_at timestamptz not null,
  read_at timestamptz,
  created_seq bigint generated always as identity,
  foreign key (tenant_id, recipient_id) references actors (tenant_id, id)
);
create index messages_recipient on messages (tenant_id, recipient_id, created_seq);

create table agent_runs (
  tenant_id uuid not null references tenants (id),
  -- Also the conversationId of the model calls (Task_10).
  id uuid primary key,
  agent_id uuid not null,
  task_id uuid,
  state text not null check (state in ('running', 'ended')),
  end_reason text check (end_reason in ('completed', 'waiting_approval', 'stopped', 'step_limit',
    'run_limit', 'budget', 'model_refused', 'model_failed', 'model_cut_off', 'agent_inactive',
    'nothing_to_do', 'error')),
  end_detail text,
  triggers jsonb not null,
  steps_used integer not null default 0 check (steps_used >= 0),
  max_steps integer not null,
  chain_depth integer not null default 0,
  tainted boolean not null default false,
  lease_owner text,
  lease_until timestamptz,
  started_at timestamptz not null,
  ended_at timestamptz,
  created_seq bigint generated always as identity,
  foreign key (tenant_id, agent_id) references actors (tenant_id, id),
  check ((state = 'ended') = (end_reason is not null))
);
-- Exclusive: at most one running run per agent and per task.
create unique index agent_runs_one_per_agent on agent_runs (tenant_id, agent_id)
  where state = 'running';
create unique index agent_runs_one_per_task on agent_runs (tenant_id, task_id)
  where state = 'running' and task_id is not null;
create index agent_runs_task on agent_runs (tenant_id, task_id);

create table agent_wakeups (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  agent_id uuid not null,
  reason text not null check (reason in
    ('task_assigned', 'message', 'approval_decided', 'schedule', 'resumed')),
  task_id uuid,
  approval_id uuid,
  message_id uuid,
  chain_depth integer not null default 0,
  created_at timestamptz not null,
  run_id uuid references agent_runs (id),
  created_seq bigint generated always as identity,
  foreign key (tenant_id, agent_id) references actors (tenant_id, id)
);
create index agent_wakeups_open on agent_wakeups (tenant_id, agent_id) where run_id is null;

create table agent_run_steps (
  tenant_id uuid not null references tenants (id),
  run_id uuid not null references agent_runs (id),
  seq integer not null,
  kind text not null check (kind in ('prompt', 'model', 'tool')),
  -- Idempotency key of a tool call (a stored call never runs again).
  tool_call_id text,
  tool_name text,
  outcome text,
  call_id uuid,
  content jsonb not null,
  data_class text not null,
  created_at timestamptz not null,
  primary key (run_id, seq),
  unique (run_id, tool_call_id)
);

alter table agent_profiles enable row level security;
alter table agent_runtime_settings enable row level security;
alter table agent_stops enable row level security;
alter table messages enable row level security;
alter table agent_runs enable row level security;
alter table agent_wakeups enable row level security;
alter table agent_run_steps enable row level security;
create policy tenant_isolation on agent_profiles
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on agent_runtime_settings
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on agent_stops
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on messages
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on agent_runs
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on agent_wakeups
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on agent_run_steps
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

-- Steps are never changed or deleted.
grant select, insert on agent_run_steps to industryfour_app;
grant select, insert, update on agent_profiles, agent_runtime_settings, agent_stops, messages,
  agent_runs, agent_wakeups to industryfour_app;

-- Task_12: defining, stopping and resuming agents is for humans only.
create or replace function actor_permissions_humans_only() returns trigger
  language plpgsql
  as $$
begin
  if new.permission in ('approval.decide', 'standing_approval.create', 'agent.configure',
                        'agent.stop', 'agent.resume')
    and exists (select 1 from actors a
                where a.tenant_id = new.tenant_id and a.id = new.actor_id and a.kind <> 'human') then
    raise exception 'permission % is reserved for humans', new.permission
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;

-- Companies with work for the wake tick: open wake-ups, due schedules or runs
-- whose lock expired. Only ids leave the function; the work runs inside each
-- company through actions.
create function agent_runtime_due_tenants(at timestamptz)
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select tenant_id from agent_wakeups where run_id is null
    union
    select tenant_id from agent_runs where state = 'running' and lease_until < at
    union
    select tenant_id from agent_profiles where next_scheduled_at <= at
  $$;
revoke all on function agent_runtime_due_tenants(timestamptz) from public;
grant execute on function agent_runtime_due_tenants(timestamptz) to industryfour_app;
