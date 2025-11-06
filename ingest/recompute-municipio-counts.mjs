import pg from "pg";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, "..", ".env") });
dotenv.config({ path: join(__dirname, ".env") });

const DATABASE_URL = process.env.DATABASE_URL;
const STATE = (process.env.STATE || process.env.UF || "MG").toUpperCase();

if (!DATABASE_URL) {
  console.error("❌ DATABASE_URL not set");
  process.exit(1);
}

const client = new pg.Client({ connectionString: DATABASE_URL });

async function getSummary(label) {
  const q = await client.query(
    `SELECT COUNT(*) as linhas,
            COUNT(DISTINCT nome_municipio) as municipios,
            MIN(data_ref) as dt_min,
            MAX(data_ref) as dt_max,
            COALESCE(SUM(ovos_total),0) as ovos
     FROM municipio_counts
     WHERE uf = $1`,
    [STATE],
  );
  const r = q.rows[0];
  console.log(
    `\n📋 ${label} UF=${STATE}: linhas=${r.linhas}, municipios=${r.municipios}, periodo=${r.dt_min}..${r.dt_max}, ovos=${r.ovos}`,
  );
}

try {
  await client.connect();
  console.log(
    `🔄 Recomputando municipio_counts a partir de raw_lastcounting (UF=${STATE})...`,
  );
  await getSummary("ANTES");

  await client.query("BEGIN");

  // Recomputar agregados com deduplicação global por counting_id
  const sql = `
    WITH flat AS (
      SELECT r.page,
             r.scope->>'state' AS state_scope,
             jsonb_array_elements(r.payload) AS elem
      FROM raw_lastcounting r
      WHERE r.scope->>'state' = $1
    ), norm AS (
      SELECT
        COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome') AS nome_municipio,
        COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', state_scope) AS uf,
        LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'), 10) AS data_ref_text,
        NULLIF(LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'), 10), '')::date AS data_ref,
        COALESCE((elem->>'eggs')::int, (elem->>'ovos')::int, 0) AS ovos_total,
        COALESCE(elem->>'counting_id', elem->>'id') AS counting_id,
        page
      FROM flat
    ), dedup AS (
      SELECT DISTINCT ON (counting_id)
        counting_id, nome_municipio, uf, data_ref, ovos_total
      FROM norm
      WHERE counting_id IS NOT NULL
      ORDER BY counting_id, page DESC
    ), agg_final AS (
      SELECT nome_municipio, uf, data_ref, SUM(ovos_total) AS ovos_total
      FROM (
        SELECT nome_municipio, uf, data_ref, ovos_total FROM dedup
        UNION ALL
        SELECT nome_municipio, uf, data_ref, ovos_total
        FROM norm
        WHERE counting_id IS NULL
      ) x
      WHERE data_ref IS NOT NULL
      GROUP BY 1,2,3
    )
    INSERT INTO municipio_counts (nome_municipio, uf, data_ref, ovos_total)
    SELECT nome_municipio, uf, data_ref, ovos_total
    FROM agg_final
    ON CONFLICT (nome_municipio, uf, data_ref)
    DO UPDATE SET ovos_total = EXCLUDED.ovos_total;
  `;

  // Opcional: limpar somente os registros da UF antes (garante remoção de chaves obsoletas)
  await client.query("DELETE FROM municipio_counts WHERE uf = $1", [STATE]);

  await client.query(sql, [STATE]);
  await client.query("COMMIT");

  await getSummary("DEPOIS");
  console.log("✅ Recomputo concluído.");
} catch (e) {
  console.error("❌ Erro no recompute:", e.message);
  try {
    await client.query("ROLLBACK");
  } catch (e2) {
    void e2;
  }
  process.exit(1);
} finally {
  try {
    await client.end();
  } catch (e3) {
    void e3;
  }
}
