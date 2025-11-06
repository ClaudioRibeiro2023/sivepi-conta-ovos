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

  // Verificar última página por número de página (não por ID)
  const result = await client.query(
    `SELECT 
      COUNT(*) as total,
      MAX(page) as ultima_pagina,
      MAX(fetched_at) as ultima_coleta
     FROM raw_lastcounting
     WHERE scope->>'state' = $1`,
    [STATE],
  );

  const r = result.rows[0];
  console.log("📊 Status da ingestão:");
  console.log(`   Total de registros: ${r.total}`);
  console.log(`   Última página: ${r.ultima_pagina}`);
  console.log(
    `   Última coleta: ${new Date(r.ultima_coleta).toLocaleString("pt-BR")}`,
  );

  const now = new Date();
  const lastFetch = new Date(r.ultima_coleta);
  const secondsAgo = Math.floor((now - lastFetch) / 1000);

  if (secondsAgo < 30) {
    console.log(`   ✅ ATIVO (há ${secondsAgo}s)`);
  } else {
    const minutesAgo = Math.floor(secondsAgo / 60);
    console.log(`   ⏸️  Última atualização há ${minutesAgo} min`);
  }

  // Verificar últimas 3 páginas
  const recent = await client.query(
    `SELECT page, fetched_at
     FROM raw_lastcounting
     WHERE scope->>'state' = $1
     ORDER BY page DESC
     LIMIT 3`,
    [STATE],
  );

  console.log("\n📄 Últimas 3 páginas:");
  recent.rows.forEach((p) => {
    console.log(
      `   Página ${p.page} | ${new Date(p.fetched_at).toLocaleString("pt-BR")}`,
    );
  });
} catch (error) {
  console.error("❌ Erro:", error.message);
} finally {
  await client.end();
}
