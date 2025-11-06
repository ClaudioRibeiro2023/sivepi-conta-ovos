-- Conta Ovos — Public API setup (roles, schema, views, indexes)
-- Idempotent-ish: uses IF NOT EXISTS where possible

BEGIN;

-- 1) Role read-only (no login here; create user and grant to this role fora do script)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'api_readonly'
  ) THEN
    CREATE ROLE api_readonly NOINHERIT NOCREATEROLE NOCREATEDB NOREPLICATION;
  END IF;
END$$;

-- 2) Schema público para views
CREATE SCHEMA IF NOT EXISTS public_api;
GRANT USAGE ON SCHEMA public_api TO api_readonly;

-- 3) Índices essenciais
-- Acelera filtro por UF e data
CREATE INDEX IF NOT EXISTS idx_municipio_counts_uf_date ON municipio_counts (uf, data_ref);
-- Acelera filtro por estado nas consultas sobre raw
CREATE INDEX IF NOT EXISTS idx_raw_lastcounting_state ON raw_lastcounting ((scope->>'state'));
-- Acelera status/recency
CREATE INDEX IF NOT EXISTS idx_raw_lastcounting_fetched_at ON raw_lastcounting (fetched_at);

-- 4) View de normalização leve (expande payload em linhas com colunas padronizadas)
CREATE OR REPLACE VIEW public_api.norm_lastcounting AS
WITH base AS (
  SELECT r.page,
         (r.scope->>'state')::text AS uf,
         jsonb_array_elements(r.payload) AS elem
  FROM raw_lastcounting r
)
SELECT
  b.page,
  NULLIF(TRIM(COALESCE(b.elem->>'municipality', b.elem->>'municipio', b.elem->>'city', b.elem->>'nome', '')), '') AS municipio,
  NULLIF(TRIM(COALESCE(b.elem->>'state_code', b.elem->>'state', b.elem->>'uf', b.uf)), '') AS uf,
  LEFT(COALESCE(b.elem->>'date', b.elem->>'data', b.elem->>'data_ref', b.elem->>'date_collect'),10)::date AS data_ref,
  NULLIF(b.elem->>'counting_id','') AS counting_id,
  CASE WHEN (b.elem->>'eggs') ~ '^-?\\d+$' THEN (b.elem->>'eggs')::int ELSE NULL END AS eggs
FROM base b;

-- 5) View de timeseries (apoiada em municipio_counts)
CREATE OR REPLACE VIEW public_api.v_timeseries AS
SELECT uf, data_ref::date AS d,
       SUM(ovos_total)::bigint AS ovos,
       COUNT(*)::int AS linhas
FROM municipio_counts
GROUP BY uf, data_ref
ORDER BY uf, d;

-- 6) Permissões de leitura às views
GRANT SELECT ON public_api.norm_lastcounting TO api_readonly;
GRANT SELECT ON public_api.v_timeseries TO api_readonly;

-- Opcional: restringir leitura direta às tabelas base (não conceder SELECT fora de views)
-- REVOKE ALL ON raw_lastcounting FROM api_readonly;
-- REVOKE ALL ON municipio_counts FROM api_readonly;

COMMIT;
