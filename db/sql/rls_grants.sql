alter table if exists public.raw_lastcounting enable row level security;
alter table if exists public.municipio_counts enable row level security;

create policy if not exists anon_select_raw on public.raw_lastcounting for select to anon using (true);
create policy if not exists anon_select_municipio_counts on public.municipio_counts for select to anon using (true);

grANT select on table public.raw_lastcounting to anon;
grANT select on table public.municipio_counts to anon;
