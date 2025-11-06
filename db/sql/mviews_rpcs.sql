-- Materialized Views and RPCs to accelerate API queries

-- MV: Daily municipality aggregates from raw_lastcounting payload
-- Note: requires raw_lastcounting.payload as JSONB array
CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_municipio_daily AS
SELECT
  COALESCE(NULLIF(TRIM((elem->>'municipality')::text), ''), '(sem nome)') AS nome_municipio,
  UPPER(COALESCE(elem->>'state_code', r.scope->>'state')) AS uf,
  (COALESCE(elem->>'date_collect', elem->>'date'))::date AS data_ref,
  COUNT(*) AS itens,
  SUM(COALESCE((elem->>'eggs')::int, 0)) AS ovos_total,
  MAX((COALESCE(elem->>'date_collect', elem->>'date'))::date) AS ultima_data
FROM public.raw_lastcounting r
CROSS JOIN LATERAL jsonb_array_elements(r.payload) elem
GROUP BY 1,2,3;

CREATE INDEX IF NOT EXISTS idx_mv_municipio_daily_uf_data ON public.mv_municipio_daily (uf, data_ref);
CREATE INDEX IF NOT EXISTS idx_mv_municipio_daily_mun_uf_data ON public.mv_municipio_daily (nome_municipio, uf, data_ref);
GRANT SELECT ON TABLE public.mv_municipio_daily TO anon, authenticated;

-- MV: Duplicates per counting_id by day (and eggs sum)
CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_duplicates_daily_base AS
SELECT
  COALESCE(NULLIF(TRIM((elem->>'municipality')::text), ''), '(sem nome)') AS nome_municipio,
  UPPER(COALESCE(elem->>'state_code', r.scope->>'state')) AS uf,
  (COALESCE(elem->>'date_collect', elem->>'date'))::date AS data_ref,
  (elem->>'counting_id')::text AS counting_id,
  COUNT(*) AS ocorrencias,
  SUM(COALESCE((elem->>'eggs')::int, 0)) AS ovos_total
FROM public.raw_lastcounting r
CROSS JOIN LATERAL jsonb_array_elements(r.payload) elem
WHERE (elem->>'counting_id') IS NOT NULL
GROUP BY 1,2,3,4;

CREATE INDEX IF NOT EXISTS idx_mv_dup_daily_uf_data ON public.mv_duplicates_daily_base (uf, data_ref);
CREATE INDEX IF NOT EXISTS idx_mv_dup_daily_counting ON public.mv_duplicates_daily_base (counting_id);
GRANT SELECT ON TABLE public.mv_duplicates_daily_base TO anon, authenticated;

-- MV: Aggregated duplicates per municipality/day
CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_duplicates_municipio_daily AS
SELECT
  nome_municipio,
  uf,
  data_ref,
  SUM(GREATEST(ocorrencias - 1, 0)) AS duplicatas,
  SUM(ovos_total) AS ovos_total
FROM public.mv_duplicates_daily_base
GROUP BY 1,2,3;

CREATE INDEX IF NOT EXISTS idx_mv_dup_mun_daily_uf_data ON public.mv_duplicates_municipio_daily (uf, data_ref);
CREATE INDEX IF NOT EXISTS idx_mv_dup_mun_daily_mun_uf_data ON public.mv_duplicates_municipio_daily (nome_municipio, uf, data_ref);
GRANT SELECT ON TABLE public.mv_duplicates_municipio_daily TO anon, authenticated;

-- RPC: timeseries from MV
CREATE OR REPLACE FUNCTION public.get_timeseries(p_uf text, p_from date, p_to date)
RETURNS TABLE (d date, ovos integer, linhas integer)
LANGUAGE sql STABLE
AS $$
  SELECT data_ref AS d,
         COALESCE(SUM(ovos_total),0)::int AS ovos,
         COALESCE(SUM(itens),0)::int AS linhas
  FROM public.mv_municipio_daily
  WHERE uf = UPPER(p_uf)
    AND data_ref BETWEEN p_from AND p_to
  GROUP BY data_ref
  ORDER BY d
$$;

GRANT EXECUTE ON FUNCTION public.get_timeseries(text, date, date) TO anon;

-- RPC: municipio ranking combining MVs
CREATE OR REPLACE FUNCTION public.get_municipio_ranking(p_uf text, p_from date, p_to date, p_metric text, p_limit int, p_offset int)
RETURNS TABLE (municipio text, uf text, itens int, ovos int, duplicatas int, pct_duplicatas numeric, ultima_data date, total int)
LANGUAGE plpgsql STABLE
AS $$
DECLARE
  m text := LOWER(COALESCE(p_metric,'ovos'));
  total_count int;
BEGIN
  WITH base AS (
    SELECT
      md.nome_municipio AS municipio,
      md.uf,
      COALESCE(SUM(md.itens),0)::int AS itens,
      COALESCE(SUM(md.ovos_total),0)::int AS ovos,
      COALESCE(SUM(d.duplicatas),0)::int AS duplicatas,
      MAX(md.ultima_data)::date AS ultima_data
    FROM public.mv_municipio_daily md
    LEFT JOIN public.mv_duplicates_municipio_daily d
      ON d.uf = md.uf AND d.nome_municipio = md.nome_municipio AND d.data_ref = md.data_ref
    WHERE md.uf = UPPER(p_uf)
      AND md.data_ref BETWEEN p_from AND p_to
    GROUP BY md.nome_municipio, md.uf
  ), counted AS (
    SELECT COUNT(*)::int AS c FROM base
  ), ranked AS (
    SELECT
      municipio, uf, itens, ovos, duplicatas,
      CASE WHEN itens > 0 THEN ROUND((duplicatas::numeric*100.0)/itens, 2) ELSE 0 END AS pct_duplicatas,
      ultima_data
    FROM base
    ORDER BY
      CASE WHEN m = 'ovos' THEN ovos END DESC NULLS LAST,
      CASE WHEN m = 'itens' THEN itens END DESC NULLS LAST,
      CASE WHEN m = 'duplicatas' THEN duplicatas END DESC NULLS LAST,
      municipio ASC
    OFFSET COALESCE(p_offset,0) LIMIT COALESCE(p_limit,50)
  )
  SELECT r.municipio, r.uf, r.itens, r.ovos, r.duplicatas, r.pct_duplicatas, r.ultima_data, (SELECT c FROM counted) AS total
  FROM ranked r;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_municipio_ranking(text, date, date, text, int, int) TO anon;

-- RPC: duplicates summary from MV
CREATE OR REPLACE FUNCTION public.get_duplicates(p_uf text, p_from date, p_to date, p_limit int, p_offset int)
RETURNS TABLE (counting_id text, ocorrencias int, primeira_data date, ultima_data date, municipios text[], ufs text[], ovos_total int, total int)
LANGUAGE sql STABLE
AS $$
  WITH base AS (
    SELECT
      counting_id,
      SUM(ocorrencias)::int AS ocorrencias,
      MIN(data_ref)::date AS primeira_data,
      MAX(data_ref)::date AS ultima_data,
      ARRAY_AGG(DISTINCT nome_municipio) AS municipios,
      ARRAY_AGG(DISTINCT uf) AS ufs,
      SUM(ovos_total)::int AS ovos_total
    FROM public.mv_duplicates_daily_base
    WHERE uf = UPPER(p_uf)
      AND data_ref BETWEEN p_from AND p_to
    GROUP BY counting_id
    HAVING SUM(ocorrencias) > 1
  ), counted AS (
    SELECT COUNT(*)::int AS c FROM base
  ), sorted AS (
    SELECT * FROM base
    ORDER BY ocorrencias DESC, ultima_data DESC
    OFFSET COALESCE(p_offset,0) LIMIT COALESCE(p_limit,100)
  )
  SELECT counting_id, ocorrencias, primeira_data, ultima_data, municipios, ufs, ovos_total, (SELECT c FROM counted) AS total
  FROM sorted
$$;

GRANT EXECUTE ON FUNCTION public.get_duplicates(text, date, date, int, int) TO anon;

-- Helper: refresh all MVs (non-concurrent)
CREATE OR REPLACE FUNCTION public.refresh_mviews()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW public.mv_municipio_daily;
  REFRESH MATERIALIZED VIEW public.mv_duplicates_daily_base;
  REFRESH MATERIALIZED VIEW public.mv_duplicates_municipio_daily;
END;
$$;

GRANT EXECUTE ON FUNCTION public.refresh_mviews() TO authenticated;

-- Initial refresh suggestion (run once after creation):
-- CALL public.refresh_mviews();
