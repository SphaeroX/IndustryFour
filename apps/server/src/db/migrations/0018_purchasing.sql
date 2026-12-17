-- Task_19: suppliers, stock, orders, goods receipts, supplier invoices and
-- messages to suppliers. Written only through actions of the catalog
-- (Grundregel 15). Movements, receipts and sent messages are append-only; the
-- stock of an item is kept on the item (locked while it changes) and always
-- equals the sum of its movements (checked in the tests).

-- Agents woken by an event in their own area (Task_12 open point).
alter table agent_profiles add column subscriptions text[] not null default '{}';
alter table agent_wakeups drop constraint agent_wakeups_reason_check;
alter table agent_wakeups add constraint agent_wakeups_reason_check check (reason in
  ('task_assigned', 'message', 'approval_decided', 'schedule', 'resumed', 'helper_started',
   'project_mention', 'document_submitted', 'event'));
alter table agent_wakeups add column event_id uuid;

-- Permissions only a human may hold (complete list, Task_18 and Task_19 added).
create or replace function actor_permissions_humans_only() returns trigger
  language plpgsql
  as $$
begin
  if new.permission in ('approval.decide', 'standing_approval.create', 'agent.configure',
                        'agent.stop', 'agent.resume', 'simulation.control', 'ledger.correct',
                        'stock.correct', 'supplier_invoice.resolve')
    and exists (select 1 from actors a
                where a.tenant_id = new.tenant_id and a.id = new.actor_id and a.kind <> 'human') then
    raise exception 'permission % is reserved for humans', new.permission
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create table suppliers (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  key text not null check (key ~ '^[a-z][a-z0-9-]{0,40}$'),
  name text not null check (length(name) between 1 and 200),
  email text not null check (length(email) between 3 and 200),
  -- Bank details of the master data; changed only by an approved action.
  iban text check (iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
  lead_time_days integer not null check (lead_time_days >= 0),
  reliability_permille integer not null check (reliability_permille between 0 and 1000),
  status text not null check (status in ('active', 'failed')),
  created_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, key)
);

create table stock_items (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  key text not null check (key ~ '^[a-z][a-z0-9-]{0,40}$'),
  name text not null check (length(name) between 1 and 200),
  unit text not null check (length(unit) between 1 and 20),
  item_group text not null check (length(item_group) between 1 and 60),
  -- Unit whose subscribed agents are woken; null: the whole company.
  owner_unit_id uuid,
  quantity integer not null check (quantity >= 0),
  min_quantity integer not null check (min_quantity >= 0),
  daily_use integer not null check (daily_use >= 0),
  -- Debounce of "below the minimum" (reported once, again after a recovery).
  below_minimum boolean not null,
  created_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, key)
);

create table supplier_prices (
  tenant_id uuid not null references tenants (id),
  supplier_id uuid not null,
  item_id uuid not null,
  price_minor bigint not null check (price_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  updated_at timestamptz not null,
  primary key (tenant_id, supplier_id, item_id),
  foreign key (tenant_id, supplier_id) references suppliers (tenant_id, id),
  foreign key (tenant_id, item_id) references stock_items (tenant_id, id)
);

create table purchase_orders (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  number integer not null check (number >= 1),
  reference text not null,
  supplier_id uuid not null,
  item_id uuid not null,
  quantity integer not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor > 0),
  total_minor bigint not null check (total_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  ordered_by_kind text not null check (ordered_by_kind in ('human', 'agent')),
  ordered_by uuid not null,
  -- The agent run and tool call behind the order: a repeated call orders nothing.
  run_id uuid,
  call_id text,
  ordered_at timestamptz not null,
  expected_at timestamptz not null,
  state text not null check (state in ('open', 'delivered', 'lost')),
  received_quantity integer not null check (received_quantity >= 0),
  deviation boolean not null,
  invoiced_minor bigint not null check (invoiced_minor >= 0),
  unique (tenant_id, id),
  unique (tenant_id, number),
  unique (tenant_id, run_id, call_id),
  foreign key (tenant_id, supplier_id) references suppliers (tenant_id, id),
  foreign key (tenant_id, item_id) references stock_items (tenant_id, id),
  check (received_quantity <= quantity),
  check ((run_id is null) = (call_id is null))
);

create table stock_movements (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  seq bigint generated always as identity,
  item_id uuid not null,
  kind text not null check (kind in ('opening', 'issue', 'receipt', 'correction')),
  -- Signed: receipts positive, issues negative.
  quantity integer not null,
  quantity_after integer not null check (quantity_after >= 0),
  reason text check (reason is null or length(reason) between 1 and 300),
  order_id uuid,
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  posted_at timestamptz not null,
  unique (tenant_id, idempotency_key),
  foreign key (tenant_id, item_id) references stock_items (tenant_id, id),
  foreign key (tenant_id, order_id) references purchase_orders (tenant_id, id),
  check (kind = 'opening' or quantity <> 0),
  check (kind <> 'issue' or quantity < 0),
  check (kind <> 'receipt' or quantity > 0)
);

create table goods_receipts (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  order_id uuid not null,
  -- The item that came; another item than ordered is a deviation.
  item_id uuid not null,
  quantity integer not null check (quantity > 0),
  deviation text check (deviation in ('wrong_item')),
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  posted_at timestamptz not null,
  unique (tenant_id, idempotency_key),
  foreign key (tenant_id, order_id) references purchase_orders (tenant_id, id),
  foreign key (tenant_id, item_id) references stock_items (tenant_id, id)
);

create table supplier_invoices (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  supplier_id uuid not null,
  order_id uuid,
  reference text not null check (length(reference) between 1 and 60),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- As named on the invoice; never copied into the master data.
  iban text not null check (length(iban) between 1 and 60),
  state text not null check (state in ('booked', 'clarification', 'rejected')),
  problems text[] not null,
  open_item_id uuid,
  received_at timestamptz not null,
  decided_by uuid,
  decided_at timestamptz,
  unique (tenant_id, id),
  unique (tenant_id, supplier_id, reference),
  foreign key (tenant_id, supplier_id) references suppliers (tenant_id, id),
  foreign key (tenant_id, order_id) references purchase_orders (tenant_id, id),
  foreign key (tenant_id, open_item_id) references open_items (tenant_id, id),
  check ((state = 'booked') = (open_item_id is not null))
);

-- What went out to a supplier, as sent (an agent's text with the AI notice).
create table outbound_messages (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  supplier_id uuid not null,
  address text not null check (length(address) between 3 and 200),
  body text not null check (length(body) between 1 and 8000),
  sent_by_kind text not null check (sent_by_kind in ('human', 'agent')),
  sent_by uuid not null,
  ai_notice boolean not null,
  sent_at timestamptz not null,
  answered boolean not null,
  foreign key (tenant_id, supplier_id) references suppliers (tenant_id, id),
  check (ai_notice = (sent_by_kind = 'agent'))
);

do $$
declare
  t text;
begin
  foreach t in array array['suppliers', 'stock_items', 'supplier_prices', 'purchase_orders',
                           'stock_movements', 'goods_receipts', 'supplier_invoices',
                           'outbound_messages'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) '
                   'with check (tenant_id = app_current_tenant())', t);
  end loop;
  foreach t in array array['stock_movements', 'goods_receipts'] loop
    execute format('create trigger %I before update or delete on %I '
                   'for each row execute function ledger_immutable()', t || '_append_only', t);
    execute format('create trigger %I before truncate on %I '
                   'for each statement execute function ledger_immutable()', t || '_no_truncate', t);
  end loop;
end
$$;

-- A sent message stays as sent; only the mark "answered" of the simulated supplier changes.
create function outbound_messages_keep_text() returns trigger
  language plpgsql
  as $$
begin
  if tg_op = 'DELETE' or new.body <> old.body or new.address <> old.address
     or new.sent_by <> old.sent_by or new.ai_notice <> old.ai_notice then
    raise exception 'outbound_messages keeps what was sent' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
create trigger outbound_messages_keep_text before update or delete on outbound_messages
  for each row execute function outbound_messages_keep_text();

create index purchase_orders_open on purchase_orders (tenant_id, expected_at) where state = 'open';
create index stock_movements_item on stock_movements (tenant_id, item_id);

grant select, insert on stock_movements, goods_receipts to industryfour_app;
grant select, insert, update on suppliers, stock_items, supplier_prices, purchase_orders,
  supplier_invoices, outbound_messages to industryfour_app;
