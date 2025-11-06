-- Conta Ovos — RPCs para Public API (duplicates, municipio_ranking)
-- Schema: public_api
-- Observação: Funções marcadas como STABLE (leituras), sem efeitos colaterais
-- Grants ao papel api_readonly para permitir execução via PostgREST/clients

BEGIN;

-- Duplicates por counting_id
CREATE OR REPLACE FUNCTION public_api.duplicates(
  p_uf text,
  p_from date,
  p_to date,
  p_limit int DEFAULT 100,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  counting_id text,
  ocorrencias int,
  primeira_data date,
  ultima_data date,
  municipios text[],
  ufs text[],
  ovos_total bigint
)
LANGUAGE sql
STABLE
AS $$
WITH flat AS (
  SELECT jsonb_array_elements(r.payload) AS elem
  FROM raw_lastcounting r
  WHERE r.scope->>'state' = p_uf
), norm_raw AS (
  SELECT
    NULLIF(TRIM(COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome', '')),'') AS nome,
    NULLIF(TRIM(COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', '')),'') AS uf,
    LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'),10) AS data_text,
    (elem->>'counting_id') AS counting_id,
    CASE WHEN (elem->>'eggs') ~ '^-?\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
  FROM flat
), norm AS (
  SELECT nome, uf,
         CASE WHEN data_text ~ '^\d{4}-\d{2}-\d{2}$' THEN data_text::date ELSE NULL END AS data_ref,
         counting_id, eggs
  FROM norm_raw
  WHERE counting_id IS NOT NULL
)
SELECT
  counting_id,
  COUNT(*)::int AS ocorrencias,
  MIN(data_ref) AS primeira_data,
  MAX(data_ref) AS ultima_data,
  ARRAY_REMOVE(ARRAY_AGG(DISTINCT nome), NULL) AS municipios,
  ARRAY_REMOVE(ARRAY_AGG(DISTINCT uf), NULL) AS ufs,
  COALESCE(SUM(eggs),0)::bigint AS ovos_total
FROM norm
WHERE data_ref IS NOT NULL AND uf = p_uf AND data_ref BETWEEN p_from AND p_to
GROUP BY counting_id
HAVING COUNT(*) > 1
ORDER BY ocorrencias DESC, ultima_data DESC
LIMIT p_limit OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION public_api.duplicates(text, date, date, int, int) TO api_readonly;

-- Ranking por município
CREATE OR REPLACE FUNCTION public_api.municipio_ranking(
  p_uf text,
  p_from date,
  p_to date,
  p_metric text DEFAULT 'ovos', -- ovos | itens | duplicatas
  p_limit int DEFAULT 50,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  municipio text,
  uf text,
  itens int,
  ovos bigint,
  duplicatas bigint,
  pct_duplicatas numeric(6,2),
  ultima_data date
)
LANGUAGE sql
STABLE
AS $$
WITH flat AS (
  SELECT jsonb_array_elements(r.payload) AS elem
  FROM raw_lastcounting r
  WHERE r.scope->>'state' = p_uf
), norm_raw AS (
  SELECT
    COALESCE(NULLIF(TRIM(COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome', '')),''),'(sem nome)') AS municipio,
    COALESCE(NULLIF(TRIM(COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', '')),''),'') AS uf,
    LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'),10) AS data_text,
    (elem->>'counting_id') AS counting_id,
    CASE WHEN (elem->>'eggs') ~ '^-?\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
  FROM flat
), norm AS (
  SELECT municipio, uf,
         CASE WHEN data_text ~ '^\d{4}-\d{2}-\d{2}$' THEN data_text::date ELSE NULL END AS data_ref,
         counting_id, eggs
  FROM norm_raw
), by_mun AS (
  SELECT municipio, uf,
         COUNT(*)::int AS itens,
         COALESCE(SUM(eggs),0)::bigint AS ovos
  FROM norm
  WHERE data_ref IS NOT NULL AND uf = p_uf AND data_ref BETWEEN p_from AND p_to
  GROUP BY 1,2
), dup_aux AS (
  SELECT municipio, uf, counting_id, COUNT(*) AS c
  FROM norm
  WHERE data_ref IS NOT NULL AND uf = p_uf AND data_ref BETWEEN p_from AND p_to AND counting_id IS NOT NULL
  GROUP BY 1,2,3
), dup AS (
  SELECT municipio, uf,
         COUNT(*) FILTER (WHERE c>1) AS duplicated_id_keys,
         COALESCE(SUM(c-1) FILTER (WHERE c>1),0) AS extra_duplicates
  FROM dup_aux
  GROUP BY 1,2
)
SELECT b.municipio, b.uf, b.itens, b.ovos,
       COALESCE(d.extra_duplicates,0)::bigint AS duplicatas,
       CASE WHEN b.itens>0 THEN ROUND(100.0*COALESCE(d.extra_duplicates,0)/b.itens,2) ELSE 0 END AS pct_duplicatas,
       (
         SELECT MAX(n2.data_ref)
         FROM norm n2
         WHERE n2.municipio=b.municipio AND n2.uf=b.uf AND n2.data_ref BETWEEN p_from AND p_to
       ) AS ultima_data
FROM by_mun b
LEFT JOIN dup d USING (municipio, uf)
ORDER BY
  CASE WHEN p_metric='ovos' THEN b.ovos END DESC,
  CASE WHEN p_metric='duplicatas' THEN COALESCE(d.extra_duplicates,0) END DESC,
  CASE WHEN p_metric='itens' THEN b.itens END DESC,
  b.municipio ASC
LIMIT p_limit OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION public_api.municipio_ranking(text, date, date, text, int, int) TO api_readonly;

COMMIT;
