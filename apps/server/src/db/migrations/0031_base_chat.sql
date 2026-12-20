-- Task_35: the base chat (docs/research/Task_35-basis-chat.md). A question about
-- personnel data gets the fixed answer with status 'personnel'.
alter table chat_entries drop constraint chat_entries_status_check;
alter table chat_entries add constraint chat_entries_status_check
  check (status in ('answered', 'no_hit', 'personnel', 'no_model', 'no_budget',
    'budget_exhausted', 'price_missing', 'guard', 'failed', 'bad_placeholder'));
