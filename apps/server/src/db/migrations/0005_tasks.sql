-- Task_07: tasks with assignment and acceptance, company goals and task types.
-- One task object for everything (fault reports, customer inquiries, purchase
-- proposals later): created → assigned → accepted or rejected → in progress →
-- documented → completed (or cancelled). Every change runs as an action of the
-- catalog with its event; the state machine lives in packages/core.

-- Company goals: every task refers to one (no work without purpose, concept 5.4).
create table goals (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  title text not null check (length(title) between 1 and 200),
  -- Null: created by the system.
  created_by uuid,
  created_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, id),
  foreign key (tenant_id, created_by) references actors (tenant_id, id)
);

-- Task types as data: later tasks add types (fault report, customer inquiry)
-- without touching the core. The built-in type `general` is not stored.
create table task_types (
  tenant_id uuid not null references tenants (id),
  code text not null check (code ~ '^[a-z][a-z0-9_]{1,39}$' and code <> 'general'),
  name text not null check (length(name) between 1 and 100),
  rule text not null check (rule in ('human_first', 'agent_first', 'by_workload')),
  -- Pool of candidates: an org unit (with everything below) and/or a role title.
  org_unit_id uuid,
  role_title text check (role_title is null or length(role_title) between 1 and 100),
  -- Time to accept or reject; null: one day.
  accept_hours integer check (accept_hours between 1 and 720),
  created_at timestamptz not null,
  primary key (tenant_id, code),
  foreign key (tenant_id, org_unit_id) references org_units (tenant_id, id)
);

create table tasks (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  type_code text not null check (type_code ~ '^[a-z][a-z0-9_]{1,39}$'),
  title text not null check (length(title) between 1 and 200),
  description text check (description is null or length(description) <= 4000),
  goal_id uuid not null,
  -- The place of the task (permission scope); null: the company level.
  org_unit_id uuid,
  -- Null: created by the system (Task_14 ff.).
  creator_id uuid,
  -- Exactly one owner: a single column, empty only before the first assignment.
  assignee_id uuid,
  state text not null check (state in
    ('created', 'assigned', 'accepted', 'rejected', 'in_progress', 'documented', 'completed',
     'cancelled')),
  rule text not null check (rule in ('human_first', 'agent_first', 'by_workload')),
  -- Order of the rule, fixed at creation, and everybody asked so far (nobody twice).
  candidate_ids uuid[] not null,
  asked_ids uuid[] not null,
  accept_deadline timestamptz,
  due_on date,
  documentation text check (documentation is null or length(documentation) <= 8000),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, id),
  foreign key (tenant_id, goal_id) references goals (tenant_id, id),
  foreign key (tenant_id, org_unit_id) references org_units (tenant_id, id),
  foreign key (tenant_id, creator_id) references actors (tenant_id, id),
  foreign key (tenant_id, assignee_id) references actors (tenant_id, id),
  check (assignee_id is not null or state in ('created', 'cancelled')),
  -- A deadline exists only while the assignee has to decide.
  check (accept_deadline is null or state = 'assigned'),
  -- No completion without documentation (an empty entry is not enough).
  check (state not in ('documented', 'completed')
    or (documentation is not null and length(btrim(documentation)) >= 10))
);

create index tasks_assignee_idx on tasks (tenant_id, assignee_id, state);
create index tasks_deadline_idx on tasks (state, accept_deadline) where state = 'assigned';

alter table goals enable row level security;
create policy tenant_isolation on goals
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
alter table task_types enable row level security;
create policy tenant_isolation on task_types
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
alter table tasks enable row level security;
create policy tenant_isolation on tasks
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

grant select, insert on goals, task_types to industryfour_app;
-- Tasks change state, but are never deleted.
grant select, insert, update on tasks to industryfour_app;

-- The deadline run (background, not bound to a session) must find the companies
-- with expired deadlines before it can open one of them. It learns only their
-- ids; everything else it reads and writes inside the company (row level
-- security), as the system, through the actions of the catalog.
create function tasks_expired_tenants(p_now timestamptz)
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select distinct t.tenant_id
    from tasks t
    where t.state = 'assigned' and t.accept_deadline <= p_now
  $$;
revoke all on function tasks_expired_tenants(timestamptz) from public;
grant execute on function tasks_expired_tenants(timestamptz) to industryfour_app;
