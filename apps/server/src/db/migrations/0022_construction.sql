-- Task_23: the stages construction to marketing of product development
-- (concept 8.1, stages 4 to 7).

-- How often a venture went back to an earlier stage (a decider's "return" or
-- the system after a failed check of the stage's documents).
alter table ventures add column returns integer not null default 0 check (returns >= 0);

-- What the construction chooses from: the properties of a product with their
-- options, taken from the scenario (`ventures.properties`).
alter table venture_settings add column properties jsonb not null default '[]'::jsonb;
