-- Task_38: free arrangement of the canvas. The company keeps one shared
-- arrangement (changed with `canvas.arrange`, each change an event). The own
-- view of a person on top of it is a view preference kept in the browser.
-- Node keys are `company` or `<kind>:<id>`; positions are whole pixels.

create table canvas_positions (
  tenant_id uuid not null references tenants (id),
  node_key text not null check (char_length(node_key) <= 80),
  x integer not null check (x between 0 and 100000),
  y integer not null check (y between 0 and 100000),
  moved_by uuid,
  moved_at timestamptz not null,
  primary key (tenant_id, node_key)
);

alter table canvas_positions enable row level security;
create policy tenant_isolation on canvas_positions
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on canvas_positions to industryfour_app;
