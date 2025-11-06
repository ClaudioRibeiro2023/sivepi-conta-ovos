create index if not exists idx_raw_lastcounting_state on raw_lastcounting ((scope->>'state'));
create index if not exists idx_raw_lastcounting_state_fetched_at on raw_lastcounting ((scope->>'state'), fetched_at);
create index if not exists idx_raw_lastcounting_state_page on raw_lastcounting ((scope->>'state'), page);

create index if not exists idx_municipio_counts_uf_data on municipio_counts (uf, data_ref);
