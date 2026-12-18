-- Task_20: market and customers of the simulated world. Written only through
-- actions of the catalog (Grundregel 15). The true parameters of the market stay
-- in the scenario file; the database holds what the company may see (product
-- kinds, customers as master data, its own offer prices) and the requests the
-- rule set made (numbers of the rule set, never from a model answer).

create table market_product_kinds (
  tenant_id uuid not null references tenants (id),
  key text not null check (key ~ '^[a-z][a-z0-9-]{0,40}$'),
  name text not null check (length(name) between 1 and 200),
  unit text not null check (length(unit) between 1 and 20),
  price_per integer not null check (price_per >= 1),
  created_at timestamptz not null,
  primary key (tenant_id, key)
);

create table customers (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  key text not null check (key ~ '^[a-z][a-z0-9-]{0,40}$'),
  name text not null check (length(name) between 1 and 200),
  email text not null check (length(email) between 3 and 200),
  created_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, key)
);

-- The price a company offers a product kind for (Task_23/24 set it with the product).
create table market_offers (
  tenant_id uuid not null references tenants (id),
  product_kind text not null,
  price_minor bigint not null check (price_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  set_by uuid not null,
  set_at timestamptz not null,
  primary key (tenant_id, product_kind),
  foreign key (tenant_id, product_kind) references market_product_kinds (tenant_id, key)
);

-- One inquiry, order or complaint of a customer: the numbers of the rule set.
create table customer_requests (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  number integer not null check (number >= 1),
  customer_id uuid not null,
  product_kind text not null,
  request_type text not null check (request_type in ('inquiry', 'order', 'complaint')),
  quantity integer not null check (quantity >= 1),
  price_minor bigint not null check (price_minor >= 1),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  day integer not null check (day >= 0),
  patience_days integer not null check (patience_days >= 1),
  message_id uuid not null,
  -- open → answered (its task was done in time) or expired (the customer gave up).
  status text not null check (status in ('open', 'answered', 'expired')),
  settled_day integer,
  created_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, number),
  unique (tenant_id, message_id),
  foreign key (tenant_id, customer_id) references customers (tenant_id, id),
  foreign key (tenant_id, product_kind) references market_product_kinds (tenant_id, key),
  check ((status = 'open') = (settled_day is null))
);

-- The true parameters of the simulated market (scenario), set once by the first
-- step. Only the simulated market connector reads them; no action shows them, the
-- research tool gives estimates (research section 2.7).
create table market_worlds (
  tenant_id uuid primary key references tenants (id),
  seed text not null check (seed ~ '^[0-9]{1,20}$'),
  model jsonb not null,
  created_at timestamptz not null
);

do $$
declare
  t text;
begin
  foreach t in array array['market_product_kinds', 'customers', 'market_offers',
                           'customer_requests', 'market_worlds'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) '
                   'with check (tenant_id = app_current_tenant())', t);
  end loop;
end
$$;

-- What a request asked for never changes; only its status is settled once.
create function customer_requests_keep_numbers() returns trigger
  language plpgsql
  as $$
begin
  if tg_op = 'DELETE' or new.quantity <> old.quantity or new.price_minor <> old.price_minor
     or new.product_kind <> old.product_kind or new.request_type <> old.request_type
     or new.customer_id <> old.customer_id or new.message_id <> old.message_id
     or old.status <> 'open' then
    raise exception 'customer_requests keeps what was asked' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
create trigger customer_requests_keep_numbers before update or delete on customer_requests
  for each row execute function customer_requests_keep_numbers();

create index customer_requests_open on customer_requests (tenant_id, day) where status = 'open';

grant select, insert on market_product_kinds, customer_requests, market_worlds to industryfour_app;
grant update on customer_requests to industryfour_app;
grant select, insert, update on customers, market_offers to industryfour_app;
