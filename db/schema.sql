-- Schema para API pública do Conta Ovos (foco MG)
create extension if not exists postgis;

create table if not exists raw_lastcounting (
  id bigserial primary key,
  fetched_at timestamptz not null default now(),
  page int not null,
  scope jsonb not null,
  payload jsonb not null
);

create table if not exists municipios (
  codigo_ibge text primary key,
  nome text not null,
  uf text not null,
  geom geometry(MultiPolygon, 4326)
);

-- Normalização mínima por município (sem IBGE obrigatório inicialmente)
create table if not exists municipio_counts (
  id bigserial primary key,
  nome_municipio text not null,
  uf text not null,
  data_ref date not null,
  ovos_total int not null,
  fonte text not null default 'contaovos_public',
  unique (nome_municipio, uf, data_ref)
);

create index if not exists idx_municipio_counts_data on municipio_counts (data_ref);
create index if not exists idx_municipio_counts_nome_uf on municipio_counts (nome_municipio, uf);
