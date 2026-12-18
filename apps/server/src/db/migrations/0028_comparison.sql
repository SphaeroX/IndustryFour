-- Task_28: comparison firms of the simulation. With a company of the agents
-- start two more companies from the same scenario and seed: one where fixed
-- rules decide and one where nobody acts. Each is a company of its own (own
-- tenant, own world); they follow the company of the agents step by step and
-- are never driven by the clock themselves. The company of the agents knows
-- its two comparison firms to show them side by side in the control room.

alter table simulation_runs
  add column firm_kind text not null default 'agents'
    check (firm_kind in ('agents', 'rules', 'idle')),
  -- A comparison firm: the company of the agents it is compared with.
  add column comparison_of uuid references tenants (id),
  -- The company of the agents: its comparison firms (both or none).
  add column rules_tenant_id uuid references tenants (id),
  add column idle_tenant_id uuid references tenants (id),
  add constraint simulation_runs_comparison_check
    check ((firm_kind = 'agents') = (comparison_of is null)),
  add constraint simulation_runs_siblings_check
    check ((rules_tenant_id is null) = (idle_tenant_id is null)
           and (firm_kind = 'agents' or rules_tenant_id is null));

-- The kind of a firm and its link never change; the comparison firms of a
-- company of the agents are set once.
create or replace function simulation_runs_comparison_guard() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
  begin
    if new.firm_kind <> old.firm_kind
      or new.comparison_of is distinct from old.comparison_of
      or (old.rules_tenant_id is not null
          and (new.rules_tenant_id is distinct from old.rules_tenant_id
               or new.idle_tenant_id is distinct from old.idle_tenant_id)) then
      raise exception 'the comparison firms of a simulation run never change';
    end if;
    return new;
  end
  $$;
create trigger simulation_runs_comparison_guard
  before update on simulation_runs
  for each row execute function simulation_runs_comparison_guard();
