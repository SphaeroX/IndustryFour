-- Task_21: machines, production orders, condensed machine data, faults,
-- maintenance and the logbook. Written only through actions of the catalog
-- (Grundregel 15). The overall equipment effectiveness is never stored: it is
-- computed from machine_hours on every request
-- (docs/research/Task_21-produktion-kennzahlen.md, section 2).

-- The factory of a company: task types for faults and maintenance, OEE target.
create table factories (
  tenant_id uuid primary key references tenants (id),
  fault_task_type text not null,
  maintenance_task_type text not null,
  oee_target_permille integer not null check (oee_target_permille between 1 and 1000),
  -- Faults and maintenance are tasks of this goal (a task needs a goal or a project).
  goal_id uuid not null,
  created_at timestamptz not null
);

create table machines (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  key text not null check (key ~ '^[a-z][a-z0-9-]{0,40}$'),
  -- Order of the scenario (lists, tiles, the order of the random draws).
  position integer not null check (position >= 0),
  name text not null check (length(name) between 1 and 200),
  kind text not null check (kind ~ '^[a-z][a-z0-9-]{0,40}$'),
  org_unit_id uuid not null,
  capacity_per_hour integer not null check (capacity_per_hour >= 1),
  mtbf_hours double precision not null check (mtbf_hours > 0),
  mttr_hours double precision not null check (mttr_hours > 0),
  scrap_rate_permille integer not null check (scrap_rate_permille between 0 and 1000),
  speed_loss_permille integer not null check (speed_loss_permille between 0 and 999),
  wear_scrap_permille integer not null check (wear_scrap_permille >= 0),
  maintenance_hours integer not null check (maintenance_hours >= 1),
  -- Production hours since the last maintenance (research, section 3.1).
  age_hours double precision not null default 0 check (age_hours >= 0),
  -- The state of the last recorded hour (OPC 40001-1 "Machinery Item State" in spirit).
  state text not null default 'idle'
    check (state in ('running', 'idle', 'no_material', 'fault', 'maintenance')),
  created_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, key)
);

-- Material per product kind: `quantity` units of the item per `per` pieces.
create table bill_of_materials (
  tenant_id uuid not null references tenants (id),
  product_kind text not null,
  item_key text not null check (item_key ~ '^[a-z][a-z0-9-]{0,40}$'),
  quantity integer not null check (quantity >= 1),
  per integer not null check (per >= 1),
  -- Keys, not ids: the factory is set up with the company, before the first step
  -- brings the product kinds (market) and the stock items (suppliers).
  primary key (tenant_id, product_kind, item_key)
);

create table production_orders (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  number integer not null check (number >= 1),
  machine_id uuid not null,
  product_kind text not null,
  -- Good pieces wanted.
  quantity integer not null check (quantity >= 1),
  produced integer not null default 0 check (produced >= 0),
  good integer not null default 0 check (good >= 0),
  scrap integer not null default 0 check (scrap >= 0),
  state text not null check (state in ('open', 'done')),
  created_by uuid not null,
  created_at timestamptz not null,
  done_at timestamptz,
  unique (tenant_id, id),
  unique (tenant_id, number),
  foreign key (tenant_id, machine_id) references machines (tenant_id, id),
  check (produced = good + scrap),
  check ((state = 'done') = (done_at is not null))
);

-- One condensed record per machine and step (research, section 4): at most one.
create table machine_hours (
  tenant_id uuid not null references tenants (id),
  machine_id uuid not null,
  tick integer not null check (tick >= 0),
  hour_start timestamptz not null,
  state text not null check (state in ('running', 'idle', 'no_material', 'fault', 'maintenance')),
  planned_minutes integer not null check (planned_minutes between 0 and 60),
  planned_down_minutes integer not null check (planned_down_minutes between 0 and 60),
  unplanned_down_minutes integer not null check (unplanned_down_minutes between 0 and 60),
  production_minutes integer not null check (production_minutes between 0 and 60),
  produced integer not null check (produced >= 0),
  good integer not null check (good >= 0),
  scrap integer not null check (scrap >= 0),
  order_id uuid,
  primary key (tenant_id, machine_id, tick),
  foreign key (tenant_id, machine_id) references machines (tenant_id, id),
  check (produced = good + scrap),
  check (planned_down_minutes + unplanned_down_minutes + production_minutes <= planned_minutes)
);

create table machine_faults (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  machine_id uuid not null,
  task_id uuid not null,
  mode_key text,
  mode_name text not null check (length(mode_name) between 1 and 200),
  source text not null check (source in ('rule', 'manual')),
  description text check (length(description) <= 2000),
  repair_hours integer not null check (repair_hours >= 1),
  occurred_at timestamptz not null,
  occurred_tick integer,
  repair_started_tick integer,
  state text not null check (state in ('open', 'resolved')),
  resolved_at timestamptz,
  reported_by uuid,
  unique (tenant_id, id),
  unique (tenant_id, task_id),
  foreign key (tenant_id, machine_id) references machines (tenant_id, id),
  check ((state = 'resolved') = (resolved_at is not null))
);

create table machine_maintenances (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  machine_id uuid not null,
  task_id uuid not null,
  hours integer not null check (hours >= 1),
  requested_by uuid not null,
  requested_at timestamptz not null,
  started_tick integer,
  state text not null check (state in ('requested', 'running', 'done')),
  finished_at timestamptz,
  unique (tenant_id, id),
  unique (tenant_id, task_id),
  foreign key (tenant_id, machine_id) references machines (tenant_id, id),
  check ((state = 'done') = (finished_at is not null))
);

-- The logbook: what was found and done, from the documentation of the task,
-- with its origin (human or agent; concept 5.2). Never changed.
create table machine_log_entries (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  machine_id uuid not null,
  fault_id uuid,
  maintenance_id uuid,
  task_id uuid not null,
  text text not null check (length(text) between 1 and 8000),
  author_id uuid not null,
  author_kind text not null check (author_kind in ('human', 'agent')),
  created_at timestamptz not null,
  unique (tenant_id, task_id),
  foreign key (tenant_id, machine_id) references machines (tenant_id, id),
  check ((fault_id is null) <> (maintenance_id is null))
);

do $$
declare
  t text;
begin
  foreach t in array array['factories', 'machines', 'bill_of_materials', 'production_orders', 'machine_hours',
                           'machine_faults', 'machine_maintenances', 'machine_log_entries'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) '
                   'with check (tenant_id = app_current_tenant())', t);
  end loop;
end
$$;

create index machine_hours_by_time on machine_hours (tenant_id, machine_id, hour_start);
create index machine_faults_by_machine on machine_faults (tenant_id, machine_id, occurred_at desc);

grant select, insert on factories, bill_of_materials, machine_hours, machine_log_entries to industryfour_app;
grant select, insert, update on machines, production_orders, machine_faults, machine_maintenances
  to industryfour_app;
