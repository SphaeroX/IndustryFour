-- Task_31: DeepSeek as a second cloud provider.
--
-- model_settings: ceiling, model names and placeholders of DeepSeek. A company
-- that existed before sees nothing go to DeepSeek (ceiling none) until it says
-- so; placeholders are on, as for Claude.
--
-- model_transcripts and model_prices: the connector may now be deepseek.

alter table model_settings
  add column deepseek_ceiling text not null default 'none'
    check (deepseek_ceiling in ('none', 'public', 'internal', 'confidential', 'strictly_confidential')),
  add column deepseek_decision_model text,
  add column deepseek_work_model text,
  add column deepseek_placeholders boolean not null default true;

alter table model_transcripts drop constraint model_transcripts_connector_check;
alter table model_transcripts
  add constraint model_transcripts_connector_check
    check (connector in ('claude', 'deepseek', 'local', 'test'));

alter table model_prices drop constraint model_prices_connector_check;
alter table model_prices
  add constraint model_prices_connector_check
    check (connector in ('claude', 'deepseek', 'local', 'test'));
