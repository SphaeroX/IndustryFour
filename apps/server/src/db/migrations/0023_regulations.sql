-- Task_23: the simulated catalogue of requirements for the hints on
-- regulations, taken from the scenario (`ventures.regulations`). Only hints,
-- never a statement whether a product meets a requirement; a human confirms.
alter table venture_settings add column regulations jsonb not null default '[]'::jsonb;
