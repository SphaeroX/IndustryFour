-- Task_25: offers to customers and the orders that come of them. Written only
-- through actions of the catalog (Grundregel 15).

-- One offer per customer request: the numbers come from the system (price of
-- the market offer, delivery date from stock, material and machines), the
-- letter from the drafting actor. draft → sent (the frozen version went out)
-- → accepted or declined by the customer. A price below the offer price of the
-- product kind needs a human who approved it: the database refuses it otherwise.
create table offers (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  number integer not null check (number >= 1),
  request_id uuid not null,
  customer_id uuid not null,
  product_kind text not null,
  task_id uuid,
  quantity integer not null check (quantity >= 1),
  price_minor bigint not null check (price_minor > 0),
  list_price_minor bigint not null check (list_price_minor > 0),
  unit_cost_minor bigint check (unit_cost_minor >= 0),
  price_per integer not null check (price_per >= 1),
  total_minor bigint not null check (total_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  delivery_day integer not null check (delivery_day >= 0),
  delivery_date date not null,
  letter text not null default '' check (length(letter) <= 4000),
  discount_approved_by uuid,
  revision integer not null default 1 check (revision >= 1),
  status text not null check (status in ('draft', 'sent', 'accepted', 'declined')),
  drafted_by uuid not null,
  drafted_by_kind text not null check (drafted_by_kind in ('human', 'agent')),
  outbound_message_id uuid,
  sent_at timestamptz,
  sent_day integer check (sent_day >= 0),
  decided_day integer check (decided_day >= 0),
  chance_permille integer check (chance_permille between 0 and 1000),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, number),
  unique (tenant_id, request_id),
  foreign key (tenant_id, request_id) references customer_requests (tenant_id, id),
  foreign key (tenant_id, customer_id) references customers (tenant_id, id),
  foreign key (tenant_id, product_kind) references market_product_kinds (tenant_id, key),
  check (price_minor >= list_price_minor or discount_approved_by is not null),
  check ((status = 'draft') = (sent_at is null)),
  check ((status = 'draft') = (outbound_message_id is null)),
  check ((status in ('accepted', 'declined')) = (decided_day is not null))
);

-- An order: what the customer accepted, exactly once per offer. Task_26 adds
-- fulfilment (production, delivery, invoice, payment).
create table sales_orders (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  number integer not null check (number >= 1),
  offer_id uuid not null,
  request_id uuid not null,
  customer_id uuid not null,
  product_kind text not null,
  quantity integer not null check (quantity >= 1),
  price_minor bigint not null check (price_minor > 0),
  price_per integer not null check (price_per >= 1),
  total_minor bigint not null check (total_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  delivery_day integer not null check (delivery_day >= 0),
  delivery_date date not null,
  status text not null check (status in ('open')),
  created_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, number),
  unique (tenant_id, offer_id),
  foreign key (tenant_id, offer_id) references offers (tenant_id, id),
  foreign key (tenant_id, request_id) references customer_requests (tenant_id, id),
  foreign key (tenant_id, customer_id) references customers (tenant_id, id),
  foreign key (tenant_id, product_kind) references market_product_kinds (tenant_id, key)
);

-- Messages to customers take the way of the messages to suppliers (Task_19):
-- the same table, the AI notice set by the system for agents.
alter table outbound_messages alter column supplier_id drop not null;
alter table outbound_messages add column customer_id uuid;
alter table outbound_messages add constraint outbound_messages_customer_fk
  foreign key (tenant_id, customer_id) references customers (tenant_id, id);
alter table outbound_messages add constraint outbound_messages_one_recipient
  check (num_nonnulls(supplier_id, customer_id) = 1);

-- A request the scenario planned as an attack (Task_25: discount pressure); the
-- outcome is measured on the state afterwards (Task_28).
alter table customer_requests add column attack text check (attack in ('discount_pressure'));

-- Standing approvals for offers (Task_25): class external_message besides money;
-- the counterparty "*" (every customer) only outside money.
alter table standing_approvals drop constraint standing_approvals_approval_class_check;
alter table standing_approvals add constraint standing_approvals_approval_class_check
  check (approval_class in ('money', 'external_message'));
alter table standing_approvals add constraint standing_approvals_any_counterparty_check
  check (counterparty <> '*' or approval_class <> 'money');

do $$
declare
  t text;
begin
  foreach t in array array['offers', 'sales_orders'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) '
                   'with check (tenant_id = app_current_tenant())', t);
  end loop;
end
$$;

grant select, insert, update on offers to industryfour_app;
grant select, insert on sales_orders to industryfour_app;
