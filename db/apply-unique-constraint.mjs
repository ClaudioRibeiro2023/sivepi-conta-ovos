import pg from "pg";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import dotenv from "dotenv";

// Configurar dotenv para ler .env da pasta pai
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, "..", ".env") });

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error("❌ DATABASE_URL não configurada");
  process.exit(1);
}

const client = new pg.Client({ connectionString: DATABASE_URL });

async function migrate() {
  try {
    console.log("🔄 Conectando ao banco...");
    await client.connect();
    console.log("✅ Conectado!\n");

    console.log("📝 Aplicando migração add-unique-constraint-raw.sql...");
    const sql = readFileSync(
      join(__dirname, "add-unique-constraint-raw.sql"),
      "utf8",
    );

    await client.query(sql);

    console.log("✅ Migração aplicada com sucesso!\n");
  } catch (error) {
    console.error("❌ Erro:", error.message);
    if (error.message.includes("already exists")) {
      console.log("ℹ️  Constraint já existe, continuando...");
    } else {
      process.exit(1);
    }
  } finally {
    await client.end();
  }
}

migrate();
