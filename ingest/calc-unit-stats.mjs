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

try {
  await client.connect();

  console.log("📊 Estatísticas de itens unitários (STATE=" + STATE + ")");
  console.log("-".repeat(60));

  // 1) Estatísticas por página (sem flatten)
  const pageStats = await client.query(
    `SELECT 
       COUNT(*)::int as pages,
       COALESCE(SUM(jsonb_array_length(payload)),0)::int as total_items,
       COALESCE(AVG(jsonb_array_length(payload)),0)::numeric(10,2) as avg_per_page,
       COALESCE(MIN(jsonb_array_length(payload)),0)::int as min_per_page,
       COALESCE(MAX(jsonb_array_length(payload)),0)::int as max_per_page,
       COUNT(*) FILTER (WHERE jsonb_array_length(payload) = 0)::int as empty_pages
     FROM raw_lastcounting
     WHERE scope->>'state' = $1`,
    [STATE],
  );
  const ps = pageStats.rows[0] || {};
  console.log(`Páginas: ${ps.pages}`);
  console.log(
    `Itens (flatten) estimados por soma dos arrays: ${ps.total_items}`,
  );
  console.log(
    `Itens por página (média/min/máx): ${ps.avg_per_page}/${ps.min_per_page}/${ps.max_per_page}`,
  );
  console.log(`Páginas vazias: ${ps.empty_pages}`);
  console.log("");

  // 2) Flatten + contagens por counting_id e ovos
  const flatStats = await client.query(
    `WITH flat AS (
       SELECT r.page,
              (elem->>'counting_id') as counting_id,
              COALESCE((elem->>'eggs')::int, 0) as eggs
       FROM raw_lastcounting r
       CROSS JOIN LATERAL jsonb_array_elements(r.payload) elem
       WHERE r.scope->>'state' = $1
     ), counts AS (
       SELECT counting_id, COUNT(*) AS c
       FROM flat
       GROUP BY counting_id
     )
     SELECT 
       (SELECT COUNT(*) FROM flat)::bigint AS flattened_total_items,
       (SELECT COUNT(*) FROM counts)::bigint AS distinct_counting_ids,
       COALESCE((SELECT SUM(c) FROM counts WHERE c > 1),0)::bigint AS occurrences_on_duplicated_ids,
       COALESCE((SELECT SUM(c-1) FROM counts WHERE c > 1),0)::bigint AS extra_duplicates,
       COALESCE((SELECT COUNT(*) FROM counts WHERE c > 1),0)::bigint AS duplicated_id_keys,
       (SELECT SUM(eggs) FROM flat)::bigint AS total_eggs
    `,
    [STATE],
  );
  const fs = flatStats.rows[0] || {};
  console.log(`Itens (flatten real): ${fs.flattened_total_items}`);
  console.log(`counting_id distintos: ${fs.distinct_counting_ids}`);
  console.log(
    `IDs duplicados (chaves): ${fs.duplicated_id_keys} | ocorrências nessas chaves: ${fs.occurrences_on_duplicated_ids}`,
  );
  console.log(`Duplicatas extras (acima de 1 por id): ${fs.extra_duplicates}`);
  console.log(`Total de ovos (soma 'eggs'): ${fs.total_eggs}`);
  console.log("");

  // 3) Últimas páginas (itens por página)
  const recent = await client.query(
    `SELECT page, jsonb_array_length(payload) AS items, fetched_at
     FROM raw_lastcounting
     WHERE scope->>'state' = $1
     ORDER BY page DESC
     LIMIT 5`,
    [STATE],
  );
  console.log("Últimas 5 páginas (itens por página):");
  recent.rows.forEach((r) => {
    console.log(
      `  página ${r.page}: ${r.items} itens | ${new Date(r.fetched_at).toLocaleString("pt-BR")}`,
    );
  });
} catch (e) {
  console.error("❌ Erro:", e.message);
  process.exit(1);
} finally {
  try {
    await client.end();
  } catch (e) {
    void e;
  }
}
