-- Views de agregação para painéis

-- Índices mensais por município/UF
create or replace view v_indices_mensais as
select
  nome_municipio,
  uf,
  date_part('year', data_ref)::int as ano,
  date_part('month', data_ref)::int as mes,
  sum(ovos_total)::bigint as ovos_total_mensal
from municipio_counts
group by 1,2,3,4;

-- Índices semanais por município/UF
create or replace view v_indices_semanas as
select
  nome_municipio,
  uf,
  date_part('year', data_ref)::int as ano,
  date_part('week', data_ref)::int as semana_epidemiologica,
  sum(ovos_total)::bigint as ovos_total_semanal
from municipio_counts
group by 1,2,3,4;
