-- Task_33: roles as nodes and special rights
-- (docs/research/Task_33-rollen-und-sonderrechte.md). Every actor has exactly
-- one role, linked, not copied: its rights are the entries of the role,
-- resolved at its current place on every check, plus its special rights (the
-- rows of actor_permissions, which from now on hold only those).

create table roles (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  -- Start roles keep the code of their template ('ceo' and 'none' are fixed);
  -- roles made by the company have no code but a name.
  code text check (code is null or code ~ '^[a-zA-Z]+$'),
  name text check (name is null or length(name) between 1 and 60),
  is_ceo boolean not null default false,
  created_at timestamptz not null,
  check (code is not null or name is not null),
  check (not is_ceo or code = 'ceo'),
  unique (tenant_id, id)
);
create unique index roles_code_idx on roles (tenant_id, code) where code is not null;
create unique index roles_name_idx on roles (tenant_id, lower(name)) where name is not null;

alter table roles enable row level security;
create policy tenant_isolation on roles
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update (name) on roles to industryfour_app;

create table role_permissions (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  role_id uuid not null,
  permission text not null check (permission ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  scope_mode text not null check (scope_mode in ('tenant', 'own_unit', 'own_place')),
  level text not null default 'full' check (level in ('full', 'with_approval')),
  humans_only boolean not null default false,
  foreign key (tenant_id, role_id) references roles (tenant_id, id)
);
create unique index role_permissions_unique_idx
  on role_permissions (tenant_id, role_id, permission, scope_mode);

alter table role_permissions enable row level security;
create policy tenant_isolation on role_permissions
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
-- Entries are added and removed (each with an event), never changed.
grant select, insert, delete on role_permissions to industryfour_app;

alter table actors add column role_id uuid;
alter table actors add foreign key (tenant_id, role_id) references roles (tenant_id, id);

-- Why a special right was given (shown in the side panel of the actor).
alter table actor_permissions add column reason text check (reason is null or length(reason) <= 200);

-- The CEO role belongs to the top of the org chart (a human) and to nobody else.
create function actors_ceo_role_top_only() returns trigger
  language plpgsql
  as $$
begin
  if new.role_id is not null
    and exists (select 1 from roles r where r.tenant_id = new.tenant_id and r.id = new.role_id and r.is_ceo)
    and (new.supervisor_id is not null or new.kind <> 'human') then
    raise exception 'the CEO role belongs to the top of the org chart'
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;
create trigger actors_ceo_role_top_only before insert or update on actors
  for each row execute function actors_ceo_role_top_only();

-- Start roles of a company as of this migration (snapshot of the role
-- templates in packages/core; new companies get theirs from the templates).
create function app_create_start_roles_0030(target uuid, at timestamptz) returns void
  language plpgsql
  as $$
begin
  insert into roles (id, tenant_id, code, name, is_ceo, created_at)
  select gen_random_uuid(), target, c.code, null, c.code = 'ceo', at
  from (values ('ceo'), ('none'), ('manager'), ('teamLead'), ('foreman'), ('maintenance'), ('employee'), ('hr'), ('sales'), ('marketing'), ('accounting'), ('processEngineer'), ('projectManager'), ('consultant')) as c (code)
  where not exists (select 1 from roles r where r.tenant_id = target and r.code = c.code);

  insert into role_permissions (id, tenant_id, role_id, permission, scope_mode, humans_only)
  select gen_random_uuid(), target, r.id, e.permission, e.scope_mode, e.humans_only
  from (values
  ('manager', 'actor.create', 'own_unit', false),
  ('manager', 'actor.move', 'own_unit', false),
  ('manager', 'actor.deactivate', 'own_unit', false),
  ('manager', 'org_unit.create', 'own_unit', false),
  ('manager', 'permission.grant', 'own_unit', false),
  ('manager', 'permission.revoke', 'own_unit', false),
  ('manager', 'permission.read', 'own_unit', false),
  ('manager', 'audit.read', 'own_unit', false),
  ('manager', 'task.create', 'own_unit', false),
  ('manager', 'task.read', 'own_unit', false),
  ('manager', 'task.work', 'own_unit', false),
  ('manager', 'task.cancel', 'own_unit', false),
  ('manager', 'approval.decide', 'own_unit', false),
  ('manager', 'standing_approval.create', 'own_unit', false),
  ('manager', 'standing_approval.revoke', 'own_unit', false),
  ('manager', 'knowledge.search', 'own_unit', false),
  ('manager', 'project.create', 'own_unit', false),
  ('manager', 'project.read', 'own_unit', false),
  ('manager', 'machine.read', 'own_unit', false),
  ('manager', 'production_order.create', 'own_unit', false),
  ('manager', 'machine_fault.report', 'own_unit', false),
  ('manager', 'machine_maintenance.request', 'own_unit', false),
  ('manager', 'message.send', 'tenant', true),
  ('teamLead', 'actor.create', 'own_unit', false),
  ('teamLead', 'actor.move', 'own_unit', false),
  ('teamLead', 'permission.read', 'own_unit', false),
  ('teamLead', 'task.create', 'own_unit', false),
  ('teamLead', 'task.read', 'own_unit', false),
  ('teamLead', 'task.work', 'own_unit', false),
  ('teamLead', 'knowledge.search', 'own_unit', false),
  ('teamLead', 'message.send', 'tenant', true),
  ('foreman', 'actor.create', 'own_unit', false),
  ('foreman', 'actor.move', 'own_unit', false),
  ('foreman', 'permission.read', 'own_unit', false),
  ('foreman', 'task.work', 'own_unit', false),
  ('foreman', 'knowledge.search', 'own_unit', false),
  ('foreman', 'message.send', 'tenant', true),
  ('maintenance', 'task.work', 'own_unit', false),
  ('maintenance', 'knowledge.search', 'own_unit', false),
  ('maintenance', 'message.send', 'tenant', true),
  ('employee', 'task.work', 'own_place', false),
  ('employee', 'knowledge.search', 'own_place', false),
  ('employee', 'message.send', 'tenant', true),
  ('hr', 'actor.create', 'tenant', false),
  ('hr', 'actor.move', 'tenant', false),
  ('hr', 'actor.deactivate', 'tenant', false),
  ('hr', 'permission.read', 'tenant', false),
  ('hr', 'task.work', 'tenant', false),
  ('hr', 'knowledge.search', 'tenant', false),
  ('hr', 'message.send', 'tenant', true),
  ('sales', 'task.work', 'own_unit', false),
  ('sales', 'knowledge.search', 'own_unit', false),
  ('sales', 'customer_request.read', 'own_unit', false),
  ('sales', 'offer.read', 'own_unit', false),
  ('sales', 'offer.write', 'own_unit', false),
  ('sales', 'offer.send', 'own_unit', false),
  ('sales', 'offer.discount', 'own_unit', false),
  ('sales', 'message.send', 'tenant', true),
  ('marketing', 'task.work', 'own_unit', false),
  ('marketing', 'knowledge.search', 'own_unit', false),
  ('marketing', 'message.send', 'tenant', true),
  ('accounting', 'task.work', 'own_unit', false),
  ('accounting', 'test_purchase.place', 'own_unit', false),
  ('accounting', 'knowledge.search', 'own_unit', false),
  ('accounting', 'ledger.read', 'own_unit', false),
  ('accounting', 'payment.execute', 'own_unit', false),
  ('accounting', 'stock.read', 'own_unit', false),
  ('accounting', 'stock.move', 'own_unit', false),
  ('accounting', 'purchase_order.place', 'own_unit', false),
  ('accounting', 'goods_receipt.post', 'own_unit', false),
  ('accounting', 'supplier_invoice.record', 'own_unit', false),
  ('accounting', 'supplier.manage', 'own_unit', false),
  ('accounting', 'supplier_message.send', 'own_unit', false),
  ('accounting', 'message.send', 'tenant', true),
  ('accounting', 'stock.correct', 'own_unit', true),
  ('accounting', 'supplier_invoice.resolve', 'own_unit', true),
  ('processEngineer', 'task.work', 'own_unit', false),
  ('processEngineer', 'knowledge.search', 'own_unit', false),
  ('processEngineer', 'message.send', 'tenant', true),
  ('projectManager', 'task.create', 'own_unit', false),
  ('projectManager', 'task.read', 'own_unit', false),
  ('projectManager', 'task.work', 'own_unit', false),
  ('projectManager', 'knowledge.search', 'own_unit', false),
  ('projectManager', 'project.create', 'own_unit', false),
  ('projectManager', 'message.send', 'tenant', true),
  ('consultant', 'audit.read', 'tenant', false),
  ('consultant', 'task.read', 'tenant', false),
  ('consultant', 'knowledge.search', 'tenant', false),
  ('consultant', 'message.send', 'tenant', true)
  ) as e (code, permission, scope_mode, humans_only)
  join roles r on r.tenant_id = target and r.code = e.code
  where not exists (select 1 from role_permissions p where p.tenant_id = target and p.role_id = r.id);
end
$$;

-- Überführung (research, section 6): the top gets the CEO role and keeps no
-- rows; an actor that holds every right its template gives at its place today
-- gets that role and the covered rows go; everybody else gets "Ohne Rolle" and
-- keeps every row as a special right. Only actors without a role are touched.
create function app_assign_roles_0030(target uuid) returns void
  language plpgsql
  as $$
declare
  person record;
  chosen uuid;
  wanted record;
  missing boolean;
begin
  for person in
    select a.id, a.kind, a.org_unit_id, a.supervisor_id, a.role_template
    from actors a where a.tenant_id = target and a.role_id is null
  loop
    if person.supervisor_id is null then
      select id into chosen from roles where tenant_id = target and code = 'ceo';
      delete from actor_permissions where tenant_id = target and actor_id = person.id;
      update actors set role_id = chosen where tenant_id = target and id = person.id;
      continue;
    end if;
    chosen := null;
    if person.role_template is not null and person.role_template not in ('ceo', 'none') then
      select id into chosen from roles where tenant_id = target and code = person.role_template;
    end if;
    if chosen is not null then
      create temporary table if not exists role_grants_0030 (permission text, scope_type text, scope_id uuid)
        on commit drop;
      delete from role_grants_0030;
      insert into role_grants_0030
      select p.permission,
             case when p.scope_mode = 'tenant' or person.org_unit_id is null then 'tenant' else 'org_unit' end,
             case when p.scope_mode = 'tenant' or person.org_unit_id is null then null else person.org_unit_id end
      from role_permissions p
      where p.tenant_id = target and p.role_id = chosen and p.level = 'full'
        and not (p.scope_mode = 'own_unit' and person.org_unit_id is null)
        and not (person.kind = 'agent' and (p.humans_only or p.permission in ('approval.decide', 'standing_approval.create', 'agent.configure', 'agent.stop', 'agent.resume', 'simulation.control', 'ledger.correct', 'stock.correct', 'supplier_invoice.resolve')));
      select exists (
        select 1 from role_grants_0030 g
        where not exists (
          select 1 from actor_permissions ap
          where ap.tenant_id = target and ap.actor_id = person.id and ap.level = 'full'
            and ap.permission = g.permission and ap.scope_type = g.scope_type
            and ap.scope_id is not distinct from g.scope_id))
      into missing;
      if missing then
        chosen := null;
      else
        delete from actor_permissions ap
        using role_grants_0030 g
        where ap.tenant_id = target and ap.actor_id = person.id and ap.level = 'full'
          and ap.permission = g.permission and ap.scope_type = g.scope_type
          and ap.scope_id is not distinct from g.scope_id;
      end if;
    end if;
    if chosen is null then
      select id into chosen from roles where tenant_id = target and code = 'none';
    end if;
    update actors set role_id = chosen where tenant_id = target and id = person.id;
  end loop;
end
$$;

do $$
declare
  company record;
begin
  for company in select id, created_at from tenants loop
    perform app_create_start_roles_0030(company.id, company.created_at);
    perform app_assign_roles_0030(company.id);
  end loop;
end
$$;
