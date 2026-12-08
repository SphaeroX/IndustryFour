-- Task_04: append-only event log with a hash chain per tenant, master user of a
-- tenant, and time from the clock interface of the application.

-- Time comes from the clock interface (Roadmap/README.md, rule 3), never from the
-- database: no default, so a write that forgets the time fails loudly.
alter table tenants alter column created_at drop default;
alter table actors alter column created_at drop default;
alter table credentials alter column created_at drop default;
alter table sessions alter column created_at drop default;

-- Session lookup with the time of the application clock instead of now().
drop function auth_find_session(text);
create function auth_find_session(p_token_hash text, p_now timestamptz)
  returns table (session_id uuid, tenant_id uuid, actor_id uuid)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select s.id, s.tenant_id, s.actor_id
    from sessions s
    where s.token_hash = p_token_hash and s.expires_at > p_now
  $$;
revoke all on function auth_find_session(text, timestamptz) from public;
grant execute on function auth_find_session(text, timestamptz) to industryfour_app;

-- The master user (first human actor). Until Task_06 only this actor reads the audit trail.
alter table tenants add column master_actor_id uuid;
update tenants t set master_actor_id = (
  select a.id from actors a
  where a.tenant_id = t.id and a.kind = 'human'
  order by a.created_at, a.id
  limit 1
);
-- Deferred: the tenant row exists before its master user does (same transaction).
alter table tenants add constraint tenants_master_actor_fkey
  foreign key (id, master_actor_id) references actors (tenant_id, id)
  deferrable initially deferred;

create table events (
  tenant_id uuid not null references tenants (id),
  -- Position in the chain of the tenant: 1, 2, 3 ... without gaps.
  seq bigint not null check (seq >= 1),
  id uuid not null,
  name text not null check (name ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  actor_kind text not null check (actor_kind in ('human', 'agent', 'system')),
  actor_id uuid,
  subject_type text not null check (subject_type ~ '^[a-z][a-z0-9_]*$'),
  subject_id text not null check (length(subject_id) between 1 and 200),
  -- The triggering event (later: of a task, a run, an approval). Same tenant, earlier.
  caused_by uuid,
  data_class text not null
    check (data_class in ('public', 'internal', 'confidential', 'strictly_confidential')),
  -- Hashed: references, codes and numbers only (checked by the application).
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  -- Not hashed: names, addresses, free text. Can be removed later without breaking the chain.
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  -- Real time from the clock interface, millisecond precision (as hashed).
  occurred_at timestamptz not null check (occurred_at = date_trunc('milliseconds', occurred_at)),
  -- Simulation time; filled from Task_17 on.
  simulated_at timestamptz
    check (simulated_at is null or simulated_at = date_trunc('milliseconds', simulated_at)),
  prev_hash text not null check (prev_hash ~ '^[0-9a-f]{64}$'),
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  primary key (tenant_id, seq),
  unique (tenant_id, id),
  check ((actor_kind = 'system') = (actor_id is null)),
  -- Deferred: the master user causes "tenant.created" before his own row exists.
  foreign key (tenant_id, actor_id) references actors (tenant_id, id) deferrable initially deferred,
  foreign key (tenant_id, caused_by) references events (tenant_id, id)
);

-- Lists are filtered by tenant and time, actor, subject or name, newest first.
create index events_tenant_time_idx on events (tenant_id, occurred_at desc, seq desc);
create index events_tenant_actor_idx on events (tenant_id, actor_id, seq desc);
create index events_tenant_subject_idx on events (tenant_id, subject_type, subject_id, seq desc);
create index events_tenant_name_idx on events (tenant_id, name, seq desc);

-- Append only: no update, delete or truncate, for any role (the owner included).
-- Changing the log requires switching off the triggers, which the audit
-- program (npm run audit:verify) then finds as a break in the chain.
create function events_append_only() returns trigger
  language plpgsql
  as $$
begin
  raise exception 'events are append-only: % is not allowed', tg_op
    using errcode = 'insufficient_privilege';
end;
$$;

create trigger events_no_update_or_delete
  before update or delete on events
  for each row execute function events_append_only();
create trigger events_no_truncate
  before truncate on events
  for each statement execute function events_append_only();

alter table events enable row level security;
create policy tenant_isolation on events
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

-- The application may read and append, nothing else.
grant select, insert on events to industryfour_app;
