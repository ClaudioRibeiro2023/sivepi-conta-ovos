#!/usr/bin/env node
/**
 * Script automatizado para setup inicial do banco Supabase
 * Aplica schema, views e verifica instalação
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";

const { Client } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`❌ Erro: Variável de ambiente ${name} não configurada`);
    console.error(`\nConfigure assim:`);
    console.error(`  export DATABASE_URL="postgresql://..."`);
    console.error(`ou crie um arquivo .env na pasta raiz com:`);
    console.error(`  DATABASE_URL=postgresql://...`);
    process.exit(1);
  }
  return value;
}

async function main() {
  console.log("🚀 Iniciando setup do banco Supabase...\n");

  const DATABASE_URL = requireEnv("DATABASE_URL");

  const client = new Client({ connectionString: DATABASE_URL });

  try {
    console.log("📡 Conectando ao banco...");
    await client.connect();
    console.log("✅ Conectado!\n");

    // 1. Aplicar schema
    console.log("📄 Aplicando schema (tabelas)...");
    const schemaPath = path.join(__dirname, "schema.sql");
    const schemaSql = fs.readFileSync(schemaPath, "utf-8");
    await client.query(schemaSql);
    console.log("✅ Schema aplicado!\n");

    // 2. Aplicar views
    console.log("📄 Aplicando views...");
    const viewsPath = path.join(__dirname, "views.sql");
    const viewsSql = fs.readFileSync(viewsPath, "utf-8");
    await client.query(viewsSql);
    console.log("✅ Views aplicadas!\n");

    // 3. Verificar tabelas criadas
    console.log("🔍 Verificando tabelas criadas...");
    const tablesResult = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name
    `);

    console.log("📋 Tabelas encontradas:");
    tablesResult.rows.forEach((row) => {
      console.log(`  ✓ ${row.table_name}`);
    });
    console.log();

    // 4. Verificar views criadas
    console.log("🔍 Verificando views criadas...");
    const viewsResult = await client.query(`
      SELECT table_name 
      FROM information_schema.views 
      WHERE table_schema = 'public' 
      ORDER BY table_name
    `);

    console.log("📊 Views encontradas:");
    viewsResult.rows.forEach((row) => {
      console.log(`  ✓ ${row.table_name}`);
    });
    console.log();

    // 5. Verificar PostGIS
    console.log("🗺️  Verificando PostGIS...");
    const postgisResult = await client.query("SELECT postgis_version()");
    console.log(
      `✅ PostGIS instalado: ${postgisResult.rows[0].postgis_version}\n`,
    );

    console.log("🎉 Setup concluído com sucesso!\n");
    console.log("Próximo passo: rodar a primeira ingestão");
    console.log("  cd ../ingest");
    console.log("  npm install");
    console.log("  npm run etl");
  } catch (error) {
    console.error("❌ Erro durante setup:", error.message);
    if (error.stack) {
      console.error("\n📋 Stack trace:");
      console.error(error.stack);
    }
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
