-- Task_08: approvals, escalation and standing approvals. Far-reaching actions
-- (money, personnel, permissions, ...) run only after a human decided. The
-- request freezes the checked input of the action; approving runs exactly these
-- values once. Who may decide is a human: the database enforces it, not an
-- instruction to a model.

-- Kind is part of the key a decider refers to, so that only humans can be one.
alter table actors add constraint actors_tenant_id_kind_key unique (tenant_id, id, kind);

-- Level "only with approval": the holder may start the action, it runs after a
-- human approved it.
alter table actor_permissions
  add column level text not null default 'full' check (level in ('full', 'with_approval'));

-- Deciding for others and approving a frame are reserved for humans.
create function actor_permissions_humans_only() returns trigger
  language plpgsql
  as $$
begin
  if new.permission in ('approval.decide', 'standing_approval.create')
    and exists (select 1 from actors a
                where a.tenant_id = new.tenant_id and a.id = new.actor_id and a.kind <> 'human') then
    raise exception 'permission % is reserved for humans', new.permission
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;
create trigger actor_permissions_humans_only before insert or update on actor_permissions
  for each row execute function actor_permissions_humans_only();

create table approvals (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  action_name text not null check (action_name ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  approval_class text not null check (approval_class ~ '^[a-z][a-z0-9_]{1,39}$'),
  reason text not null check (reason in ('action_class', 'permission_level', 'tenant_rule', 'agent')),
  -- Why the nearest standing approval did not cover it (money), if any.
  standing_miss text,
  -- The checked input, frozen; secrets only sealed (e.g. a password hash).
  input jsonb not null,
  sealed jsonb not null default '{}',
  -- SHA-256 over action, input and sealed values (rule i4-approval-v1).
  checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
  requester_id uuid not null,
  requester_kind text not null check (requester_kind in ('human', 'agent')),
  -- The current decider: always a human, never the requester.
  decider_id uuid not null,
  decider_kind text not null default 'human' check (decider_kind = 'human'),
  state text not null check (state in ('pending', 'revision_requested', 'approved', 'rejected')),
  decision_hours integer not null check (decision_hours between 1 and 720),
  deadline timestamptz,
  decided_by uuid,
  decided_by_kind text check (decided_by_kind = 'human'),
  decided_at timestamptz,
  executed_at timestamptz,
  -- Number of submissions (1 + revisions).
  revision integer not null default 1 check (revision >= 1),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, id),
  foreign key (tenant_id, requester_id, requester_kind) references actors (tenant_id, id, kind),
  foreign key (tenant_id, decider_id, decider_kind) references actors (tenant_id, id, kind),
  foreign key (tenant_id, decided_by, decided_by_kind) references actors (tenant_id, id, kind),
  -- Nobody decides his own request.
  check (decider_id <> requester_id),
  check (decided_by is null or decided_by <> requester_id),
  check ((decided_by is null) = (decided_by_kind is null)),
  -- Only an approved request runs, and only once (approving and running share
  -- one transaction, so an approved request without a run never stays).
  check (executed_at is null or state = 'approved'),
  check (state not in ('approved', 'rejected') or decided_by is not null),
  check (deadline is null or state = 'pending')
);

create index approvals_decider_idx on approvals (tenant_id, decider_id, state);
create index approvals_requester_idx on approvals (tenant_id, requester_id, state);
create index approvals_deadline_idx on approvals (state, deadline) where state = 'pending';

-- A company marks further actions as needing an approval (concept 5.5: the
-- list of classes can be extended per company).
create table approval_rules (
  tenant_id uuid not null references tenants (id),
  action_name text not null check (action_name ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  approval_class text not null check (approval_class ~ '^[a-z][a-z0-9_]{1,39}$'),
  decision_hours integer check (decision_hours between 1 and 720),
  created_by uuid not null,
  created_at timestamptz not null,
  primary key (tenant_id, action_name),
  foreign key (tenant_id, created_by) references actors (tenant_id, id)
);

-- Standing approvals: one human approves a frame once. Amounts in cent.
create table standing_approvals (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  approval_class text not null check (approval_class = 'money'),
  purpose text not null check (length(purpose) between 1 and 200),
  counterparty text not null check (length(counterparty) between 1 and 200),
  grantee_id uuid not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  max_per_use_minor bigint not null check (max_per_use_minor > 0),
  max_per_period_minor bigint not null check (max_per_period_minor > 0),
  period text not null check (period in ('day', 'week', 'month')),
  valid_until timestamptz not null,
  granted_by uuid not null,
  granted_by_kind text not null default 'human' check (granted_by_kind = 'human'),
  granted_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid,
  created_seq bigint generated always as identity,
  unique (tenant_id, id),
  foreign key (tenant_id, grantee_id) references actors (tenant_id, id),
  foreign key (tenant_id, granted_by, granted_by_kind) references actors (tenant_id, id, kind),
  foreign key (tenant_id, revoked_by) references actors (tenant_id, id),
  check (max_per_use_minor <= max_per_period_minor),
  check (grantee_id <> granted_by),
  check ((revoked_at is null) = (revoked_by is null))
);

-- Every use of a standing approval (also an event `standing_approval.used`).
create table standing_approval_uses (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  standing_approval_id uuid not null,
  actor_id uuid not null,
  action_name text not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  used_at timestamptz not null,
  event_id uuid not null,
  foreign key (tenant_id, standing_approval_id) references standing_approvals (tenant_id, id),
  foreign key (tenant_id, actor_id) references actors (tenant_id, id)
);
create index standing_approval_uses_idx on standing_approval_uses (tenant_id, standing_approval_id, used_at);

-- Stand-in for "spending money" until the ledger (Task_18) and purchasing (Task_19).
create table test_purchases (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  counterparty text not null check (length(counterparty) between 1 and 200),
  purpose text not null check (length(purpose) between 1 and 200),
  placed_by uuid not null,
  placed_at timestamptz not null,
  foreign key (tenant_id, placed_by) references actors (tenant_id, id)
);

alter table approvals enable row level security;
create policy tenant_isolation on approvals
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
alter table approval_rules enable row level security;
create policy tenant_isolation on approval_rules
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
alter table standing_approvals enable row level security;
create policy tenant_isolation on standing_approvals
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
alter table standing_approval_uses enable row level security;
create policy tenant_isolation on standing_approval_uses
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
alter table test_purchases enable row level security;
create policy tenant_isolation on test_purchases
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

grant select, insert, update on approvals, standing_approvals to industryfour_app;
grant select, insert on approval_rules, standing_approval_uses, test_purchases to industryfour_app;

-- The deadline run of approvals finds the companies with a pending request
-- whose deadline passed or whose decider was deactivated. It learns only their
-- ids; the rest happens inside the company through the action `approval.escalate`.
create function approvals_overdue_tenants(p_now timestamptz)
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select distinct a.tenant_id
    from approvals a
    join actors d on d.tenant_id = a.tenant_id and d.id = a.decider_id
    where a.state = 'pending'
      and ((a.deadline is not null and a.deadline <= p_now) or d.status <> 'active')
  $$;
revoke all on function approvals_overdue_tenants(timestamptz) from public;
grant execute on function approvals_overdue_tenants(timestamptz) to industryfour_app;
