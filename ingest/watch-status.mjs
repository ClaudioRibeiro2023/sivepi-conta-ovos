import pg from "pg";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Carregar .env do root do pipeline por padrão
dotenv.config({ path: join(__dirname, "..", ".env") });
// e também permitir um .env local na pasta ingest (prioridade menor)
dotenv.config({ path: join(__dirname, ".env") });

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error(
    "❌ DATABASE_URL não configurada. Verifique o arquivo .env no diretório sivepi-contaovos-pipeline.",
  );
  process.exit(1);
}

const client = new pg.Client({ connectionString: DATABASE_URL });

async function getStats() {
  const stats = {
    raw_count: 0,
    raw_last_created_at: null,
    municipio_count: 0,
    municipio_last_date: null,
  };

  try {
    const r1 = await client.query(
      "select count(*)::int as c, max(created_at) as last_created from raw_lastcounting",
    );
    stats.raw_count = r1.rows[0]?.c || 0;
    stats.raw_last_created_at = r1.rows[0]?.last_created || null;
  } catch (_) {
    // fallback se coluna created_at não existe
    try {
      const r2 = await client.query(
        "select count(*)::int as c, max(fetched_at) as last_created from raw_lastcounting",
      );
      stats.raw_count = r2.rows[0]?.c || 0;
      stats.raw_last_created_at = r2.rows[0]?.last_created || null;
    } catch (e) {
      console.error("❌ Erro consultando raw_lastcounting:", e.message);
    }
  }

  try {
    const m1 = await client.query(
      "select count(*)::int as c, max(data_ref) as last_date from municipio_counts",
    );
    stats.municipio_count = m1.rows[0]?.c || 0;
    stats.municipio_last_date = m1.rows[0]?.last_date || null;
  } catch (e) {
    console.error("❌ Erro consultando municipio_counts:", e.message);
  }

  return stats;
}

async function main() {
  try {
    console.log("🧭 Monitor de Ingestão - conectando ao banco...");
    await client.connect();
    console.log("✅ Conectado. Acompanhando a cada 15s. Ctrl+C para sair.");

    // Loop infinito de monitoramento
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const s = await getStats();
      console.log("\n📊 Status:", new Date().toLocaleTimeString());
      console.log(
        `   raw_lastcounting: ${s.raw_count} registros (último: ${s.raw_last_created_at ?? "n/d"})`,
      );
      console.log(
        `   municipio_counts: ${s.municipio_count} linhas (última data: ${s.municipio_last_date ?? "n/d"})`,
      );
      await new Promise((r) => setTimeout(r, 15000));
    }
  } catch (e) {
    console.error("❌ Falha no monitor:", e.message);
    process.exit(1);
  }
}

// Encerrar conexão com Ctrl+C
process.on("SIGINT", async () => {
  console.log("\n🛑 Encerrando monitor...");
  try {
    await client.end();
  } catch {}
  process.exit(0);
});

main();
