-- Messages as a source of the knowledge search (decided 09.12.2026: agents
-- search the company knowledge; the own mailbox belongs to it). The search
-- builds exactly these expressions, so the indexes are used.
create index messages_fts_german on messages using gin (to_tsvector('german', body));
create index messages_fts_english on messages using gin (to_tsvector('english', body));
