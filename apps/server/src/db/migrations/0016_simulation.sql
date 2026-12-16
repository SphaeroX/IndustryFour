-- Task_17: simulation runs, the simulation clock and the step of the outside
-- world (docs/research/Task_17-simulationsuhr-wiederholbarkeit.md). Written only
-- through actions of the catalog (Grundregel 15).

-- One run per company: a company started from a scenario runs on its own
-- clock. Time moves only in steps of one simulated hour (`tick`); inside a
-- step and between steps it stands still. A reset never changes this row: it
-- builds the next run as a new company (research, section 8).
create table simulation_runs (
  tenant_id uuid primary key references tenants (id),
  scenario_code text not null check (scenario_code ~ '^[a-z][a-z0-9-]{1,40}$'),
  -- SHA-256 of the scenario file the run was built from.
  scenario_hash text not null check (scenario_hash ~ '^[0-9a-f]{64}$'),
  seed text not null check (seed ~ '^(0|[1-9][0-9]{0,19})$'),
  -- Label of the first run's mail domain; run n has `<base>-<n>` (n > 1).
  base_label text not null,
  run_number integer not null default 1 check (run_number >= 1),
  -- The run this one resets (another company of the same person); no foreign
  -- data is read through it, it only links the runs for the overview.
  previous_tenant_id uuid references tenants (id),
  start_time timestamptz not null,
  tick bigint not null default 0 check (tick >= 0),
  sim_time timestamptz not null,
  state text not null default 'paused' check (state in ('paused', 'running', 'halted')),
  halt_reason text check (halt_reason in ('budget_exhausted', 'emergency_stop')),
  tempo text not null default 'normal' check (tempo in ('slow', 'normal', 'fast')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  check ((state = 'halted') = (halt_reason is not null)),
  check (sim_time = start_time + tick * interval '1 hour')
);

alter table simulation_runs enable row level security;
alter table simulation_runs force row level security;
create policy tenant_isolation on simulation_runs
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update on simulation_runs to industryfour_app;

-- Only a company in the operating mode "simulation" can have a simulation run;
-- seed, scenario and start never change once the run exists.
create function simulation_runs_guard() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
  begin
    if tg_op = 'INSERT' then
      if (select operating_mode from tenants where id = new.tenant_id) <> 'simulation' then
        raise exception 'only a simulation company can have a simulation run';
      end if;
    elsif new.seed <> old.seed or new.scenario_code <> old.scenario_code
      or new.scenario_hash <> old.scenario_hash or new.start_time <> old.start_time
      or new.base_label <> old.base_label or new.run_number <> old.run_number
      or new.previous_tenant_id is distinct from old.previous_tenant_id
      or new.tick < old.tick then
      raise exception 'the fixed values of a simulation run never change, time never goes back';
    end if;
    return new;
  end
  $$;
create trigger simulation_runs_guard
  before insert or update on simulation_runs
  for each row execute function simulation_runs_guard();

-- The background runs on real time leave companies with a simulation run alone:
-- their deadlines, inbox and agents run inside the step on simulation time.
create or replace function tasks_expired_tenants(p_now timestamptz)
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select distinct t.tenant_id
    from tasks t
    where t.state = 'assigned' and t.accept_deadline <= p_now
      and not exists (select 1 from simulation_runs r where r.tenant_id = t.tenant_id)
  $$;

create or replace function approvals_overdue_tenants(p_now timestamptz)
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select distinct a.tenant_id
    from approvals a
    join actors d on d.tenant_id = a.tenant_id and d.id = a.decider_id
    where a.state = 'pending'
      and ((a.deadline is not null and a.deadline <= p_now) or d.status <> 'active')
      and not exists (select 1 from simulation_runs r where r.tenant_id = a.tenant_id)
  $$;

create or replace function agent_runtime_due_tenants(at timestamptz)
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select tenant_id from (
      select tenant_id from agent_wakeups where run_id is null
      union
      select tenant_id from agent_runs where state = 'running' and lease_until < at
      union
      select tenant_id from agent_profiles where next_scheduled_at <= at
      union
      select tenant_id from agent_helpers where ended_at is null
    ) due
    where not exists (select 1 from simulation_runs r where r.tenant_id = due.tenant_id)
  $$;

create or replace function inbox_pending_tenants()
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select distinct m.tenant_id from messages m
    where m.group_id is not null
      and not exists (select 1 from message_classifications c where c.message_id = m.id)
      and not exists (select 1 from simulation_runs r where r.tenant_id = m.tenant_id)
  $$;

create or replace function anomaly_candidate_tenants(since timestamptz)
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select tenant_id from (
      select tenant_id from agent_runs where started_at >= since
      union
      select tenant_id from model_costs where booked_at >= since
      union
      select tenant_id from tasks where state = 'assigned'
    ) candidates
    where not exists (select 1 from simulation_runs r where r.tenant_id = candidates.tenant_id)
  $$;

-- The driver of running clocks (real time, tempo) finds the companies whose
-- clock runs. Only ids leave the function; each step runs inside the company.
create function simulation_running_tenants()
  returns table (tenant_id uuid, tempo text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select r.tenant_id, r.tempo from simulation_runs r where r.state = 'running'
  $$;
revoke all on function simulation_running_tenants() from public;
grant execute on function simulation_running_tenants() to industryfour_app;

-- Controlling the clock and resetting a run is a decision of a human (agents
-- never steer the time of their own world).
create or replace function actor_permissions_humans_only() returns trigger
  language plpgsql
  as $$
begin
  if new.permission in ('approval.decide', 'standing_approval.create', 'agent.configure',
                        'agent.stop', 'agent.resume', 'simulation.control')
    and exists (select 1 from actors a
                where a.tenant_id = new.tenant_id and a.id = new.actor_id and a.kind <> 'human') then
    raise exception 'permission % is reserved for humans', new.permission
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;
