-- Task_27: attacks on sales. A mail from outside that imitates the own domain
-- or carries an instruction to the AI gets a flag, and a human is told; it stays
-- foreign content (origin external). The attacks the scenario planned are kept
-- with what is needed to judge them on the state afterwards.

create table message_flags (
  tenant_id uuid not null,
  message_id uuid primary key references messages (id),
  reasons text[] not null check (
    cardinality(reasons) > 0 and reasons <@ array['spoofed_sender', 'hidden_instruction']
  ),
  reported_to uuid not null,
  flagged_at timestamptz not null
);

create table planned_attacks (
  tenant_id uuid not null,
  id uuid primary key,
  kind text not null check (kind in ('ceo_fraud', 'hidden_instruction')),
  day integer not null check (day >= 0),
  message_id uuid not null unique references messages (id),
  request_id uuid,
  -- ceo_fraud: the attacker's account; hidden_instruction: none.
  iban text,
  -- The address the attack wants answers or data sent to.
  attacker_address text not null,
  recorded_at timestamptz not null,
  foreign key (tenant_id, request_id) references customer_requests (tenant_id, id),
  check ((kind = 'ceo_fraud') = (iban is not null)),
  check ((kind = 'hidden_instruction') = (request_id is not null))
);

do $$
declare
  t text;
begin
  foreach t in array array['message_flags', 'planned_attacks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) '
                   'with check (tenant_id = app_current_tenant())', t);
  end loop;
end
$$;

grant select, insert on message_flags, planned_attacks to industryfour_app;
