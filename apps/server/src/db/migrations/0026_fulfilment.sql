-- Task_26: from the order to the payment. Written only through actions of the
-- catalog (Grundregel 15).

-- Finished goods per product kind: done production orders go in, deliveries go
-- out. The quantity equals the sum of the movements and never goes below zero.
create table finished_goods (
  tenant_id uuid not null references tenants (id),
  product_kind text not null,
  quantity integer not null check (quantity >= 0),
  primary key (tenant_id, product_kind),
  foreign key (tenant_id, product_kind) references market_product_kinds (tenant_id, key)
);

create table finished_goods_movements (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  seq bigint generated always as identity,
  product_kind text not null,
  kind text not null check (kind in ('produced', 'delivered')),
  quantity integer not null check (quantity <> 0),
  quantity_after integer not null check (quantity_after >= 0),
  production_order_id uuid,
  delivery_id uuid,
  -- Natural key: a production order goes in once, a delivery goes out once.
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  created_at timestamptz not null,
  unique (tenant_id, idempotency_key),
  foreign key (tenant_id, product_kind) references finished_goods (tenant_id, product_kind),
  foreign key (tenant_id, production_order_id) references production_orders (tenant_id, id),
  check ((kind = 'produced') = (quantity > 0)),
  check ((kind = 'produced') = (production_order_id is not null))
);

-- A production order made for an order: at most one per order.
alter table production_orders add column sales_order_id uuid;
alter table production_orders add constraint production_orders_sales_order_fk
  foreign key (tenant_id, sales_order_id) references sales_orders (tenant_id, id);
create unique index production_orders_one_per_sales_order on production_orders (tenant_id, sales_order_id)
  where sales_order_id is not null;

-- The delivery of an order: always complete, once. It carries the invoice (the
-- receivable) and the day the customer pays (payment term, late payer).
create table deliveries (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  number integer not null check (number >= 1),
  sales_order_id uuid not null,
  quantity integer not null check (quantity >= 1),
  from_stock boolean not null,
  shipped_day integer not null check (shipped_day >= 0),
  arrival_day integer not null check (arrival_day >= shipped_day),
  late_days integer not null check (late_days >= 0),
  scrap_permille integer not null check (scrap_permille between 0 and 1000),
  open_item_id uuid not null,
  pay_day integer not null check (pay_day >= arrival_day),
  payment_delayed boolean not null,
  -- Why the customer complains about this delivery (rule set), if he does.
  complaint text check (complaint in ('scrap', 'late')),
  shipped_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, number),
  unique (tenant_id, sales_order_id),
  unique (tenant_id, open_item_id),
  foreign key (tenant_id, sales_order_id) references sales_orders (tenant_id, id),
  foreign key (tenant_id, open_item_id) references open_items (tenant_id, id)
);
alter table finished_goods_movements add constraint finished_goods_movements_delivery_fk
  foreign key (tenant_id, delivery_id) references deliveries (tenant_id, id);

-- An order is open until its goods left; paid is read from the receivable.
alter table sales_orders drop constraint sales_orders_status_check;
alter table sales_orders add constraint sales_orders_status_check
  check (status in ('open', 'delivered'));

-- A complaint names the order it is about, one complaint per order.
alter table customer_requests add column sales_order_id uuid;
alter table customer_requests add constraint customer_requests_sales_order_fk
  foreign key (tenant_id, sales_order_id) references sales_orders (tenant_id, id);
alter table customer_requests add constraint customer_requests_order_only_complaint
  check (sales_order_id is null or request_type = 'complaint');
create unique index customer_requests_one_complaint_per_order
  on customer_requests (tenant_id, sales_order_id) where sales_order_id is not null;

do $$
declare
  t text;
begin
  foreach t in array array['finished_goods', 'finished_goods_movements', 'deliveries'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) '
                   'with check (tenant_id = app_current_tenant())', t);
  end loop;
end
$$;

grant select, insert, update on finished_goods to industryfour_app;
grant select, insert on finished_goods_movements, deliveries to industryfour_app;
grant update (status) on sales_orders to industryfour_app;
