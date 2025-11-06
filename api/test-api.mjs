/**
 * TESTE DA API RAW-OVITRAMPAS
 *
 * Verifica se a API consegue conectar ao Supabase e buscar dados
 */

import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

// Configurar dotenv para ler .env da pasta pai
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, "..", ".env") });

const supabaseUrl =
  process.env.SUPABASE_URL || "https://zhgwrblkwdrbyfblhdeb.supabase.co";
const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_KEY;

console.log("🧪 Testando conexão com Supabase...\n");

console.log("Configuração:");
console.log("- SUPABASE_URL:", supabaseUrl);
console.log(
  "- SUPABASE_KEY:",
  supabaseKey ? `${supabaseKey.substring(0, 20)}...` : "NÃO CONFIGURADA",
);
console.log(
  "- DATABASE_URL:",
  process.env.DATABASE_URL ? "CONFIGURADA" : "NÃO CONFIGURADA",
);
console.log("");

async function testAPI() {
  try {
    // Criar cliente Supabase
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log("✅ Cliente Supabase criado\n");

    // Teste 1: Verificar se a tabela existe
    console.log("📊 Teste 1: Verificando tabela raw_lastcounting...");
    const { count: totalCount, error: countError } = await supabase
      .from("raw_lastcounting")
      .select("*", { count: "exact", head: true });

    if (countError) {
      console.error("❌ Erro ao contar registros:", countError.message);
      return;
    }

    console.log(`✅ Tabela existe com ${totalCount} registros\n`);

    // Teste 2: Buscar uma amostra de dados
    console.log("📊 Teste 2: Buscando amostra de dados (limite 5)...");
    const { data: sampleData, error: sampleError } = await supabase
      .from("raw_lastcounting")
      .select("id, scope, fetched_at, payload")
      .limit(5);

    if (sampleError) {
      console.error("❌ Erro ao buscar dados:", sampleError.message);
      return;
    }

    if (!sampleData || sampleData.length === 0) {
      console.log("⚠️ Nenhum dado encontrado na tabela");
      return;
    }

    console.log(`✅ ${sampleData.length} registros encontrados\n`);

    // Analisar estrutura
    console.log("📋 Estrutura dos dados:");
    sampleData.forEach((row, idx) => {
      console.log(`\nRegistro ${idx + 1}:`);
      console.log(`  ID: ${row.id}`);
      console.log(`  Fetched: ${row.fetched_at}`);
      console.log(`  Scope:`, row.scope);

      if (row.payload && Array.isArray(row.payload)) {
        console.log(`  Payload: Array com ${row.payload.length} itens`);
        if (row.payload.length > 0) {
          const firstItem = row.payload[0];
          console.log(`  Primeiro item:`, {
            municipality: firstItem.municipality,
            state_code: firstItem.state_code,
            latitude: firstItem.latitude,
            longitude: firstItem.longitude,
            eggs: firstItem.eggs,
            date: firstItem.date_collect || firstItem.date,
          });
        }
      } else {
        console.log(`  Payload: ${typeof row.payload}`);
      }
    });

    // Teste 3: Filtrar por UF
    console.log("\n\n📊 Teste 3: Filtrando por UF=MG...");
    const {
      data: mgData,
      error: mgError,
      count: mgCount,
    } = await supabase
      .from("raw_lastcounting")
      .select("payload", { count: "exact" })
      .eq("scope->>state", "MG")
      .limit(3);

    if (mgError) {
      console.error("❌ Erro ao filtrar por MG:", mgError.message);
      return;
    }

    console.log(`✅ Encontrados ${mgCount} registros para MG`);

    if (mgData && mgData.length > 0) {
      let totalOvitrampas = 0;
      mgData.forEach((row) => {
        if (row.payload && Array.isArray(row.payload)) {
          totalOvitrampas += row.payload.length;
        }
      });
      console.log(
        `✅ Total de ovitrampas nos ${mgData.length} registros: ${totalOvitrampas}\n`,
      );
    }

    // Teste 4: Simular processamento da API
    console.log("📊 Teste 4: Simulando processamento da API...");
    const records = [];

    if (mgData && Array.isArray(mgData)) {
      mgData.forEach((row) => {
        const payload = row.payload;

        if (Array.isArray(payload)) {
          payload.forEach((item) => {
            records.push({
              codigo_ovitrampa: `${item.municipality || "UNK"}-${item.ovitrap_id || item.ovitrap_website_id || "UNK"}`,
              ovitrap_id: item.ovitrap_id,
              latitude: parseFloat(item.latitude),
              longitude: parseFloat(item.longitude),
              ovos: parseInt(item.eggs) || 0,
              municipio: item.municipality,
              uf: item.state_code,
              data_coleta: item.date_collect || item.date,
              positivo: parseInt(item.eggs) > 0,
            });
          });
        }
      });
    }

    console.log(`✅ ${records.length} registros processados`);

    if (records.length > 0) {
      console.log("\n📋 Amostra de registros processados:");
      records.slice(0, 3).forEach((rec, idx) => {
        console.log(`\nRegistro ${idx + 1}:`);
        console.log(`  Código: ${rec.codigo_ovitrampa}`);
        console.log(`  Município: ${rec.municipio} (${rec.uf})`);
        console.log(`  Coordenadas: ${rec.latitude}, ${rec.longitude}`);
        console.log(`  Ovos: ${rec.ovos}`);
        console.log(`  Positivo: ${rec.positivo ? "Sim" : "Não"}`);
        console.log(`  Data: ${rec.data_coleta}`);
      });

      // Estatísticas
      const positivos = records.filter((r) => r.positivo).length;
      const totalOvos = records.reduce((sum, r) => sum + r.ovos, 0);

      console.log("\n📈 Estatísticas:");
      console.log(`  Total de registros: ${records.length}`);
      console.log(
        `  Ovitrampas positivas: ${positivos} (${((positivos / records.length) * 100).toFixed(1)}%)`,
      );
      console.log(`  Total de ovos: ${totalOvos}`);
      console.log(
        `  Média de ovos por ovitrampa: ${(totalOvos / records.length).toFixed(1)}`,
      );
    }

    console.log("\n\n✅ TODOS OS TESTES PASSARAM COM SUCESSO!");
    console.log("\n🎯 Conclusão: API está pronta para puxar dados do Supabase");
  } catch (error) {
    console.error("\n❌ ERRO CRÍTICO:", error.message);
    console.error("Stack:", error.stack);
    process.exit(1);
  }
}

testAPI();
