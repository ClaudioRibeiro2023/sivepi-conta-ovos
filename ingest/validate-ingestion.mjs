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

console.log("🔍 VALIDAÇÃO DA INGESTÃO - Conta Ovos API");
console.log("=".repeat(50));
console.log("");

const client = new pg.Client({ connectionString: DATABASE_URL });

try {
  await client.connect();
  console.log("✅ Conexão com banco estabelecida");
  console.log("");

  // 1. Estatísticas gerais de raw_lastcounting
  console.log("📊 RAW_LASTCOUNTING (Dados brutos da API)");
  console.log("-".repeat(50));
  const rawStats = await client.query(
    `SELECT 
      COUNT(*) as total_registros,
      MIN(page) as primeira_pagina,
      MAX(page) as ultima_pagina,
      COUNT(DISTINCT page) as paginas_unicas,
      MIN(fetched_at) as primeira_coleta,
      MAX(fetched_at) as ultima_coleta,
      scope->>'state' as estado
     FROM raw_lastcounting
     WHERE scope->>'state' = $1
     GROUP BY scope->>'state'`,
    [STATE],
  );

  if (rawStats.rows.length > 0) {
    const r = rawStats.rows[0];
    console.log(`   Total de registros: ${r.total_registros}`);
    console.log(`   Páginas: ${r.primeira_pagina} a ${r.ultima_pagina}`);
    console.log(`   Páginas únicas: ${r.paginas_unicas}`);
    console.log(`   Estado: ${r.estado}`);
    console.log(
      `   Primeira coleta: ${new Date(r.primeira_coleta).toLocaleString("pt-BR")}`,
    );
    console.log(
      `   Última coleta: ${new Date(r.ultima_coleta).toLocaleString("pt-BR")}`,
    );

    // Calcular se há atividade recente (últimos 5 minutos)
    const lastFetchTime = new Date(r.ultima_coleta);
    const now = new Date();
    const minutesSinceLastFetch = Math.floor((now - lastFetchTime) / 1000 / 60);

    if (minutesSinceLastFetch <= 5) {
      console.log(
        `   ✅ ATIVO: Última coleta há ${minutesSinceLastFetch} minuto(s)`,
      );
    } else if (minutesSinceLastFetch <= 30) {
      console.log(
        `   ⚠️  PAUSADO/LENTO: Última coleta há ${minutesSinceLastFetch} minuto(s)`,
      );
    } else {
      console.log(
        `   ⏸️  PARADO: Última coleta há ${minutesSinceLastFetch} minuto(s)`,
      );
    }
  } else {
    console.log("   ⚠️  Nenhum registro encontrado");
  }
  console.log("");

  // 2. Verificar últimas 5 páginas processadas
  console.log("📄 ÚLTIMAS 5 PÁGINAS PROCESSADAS");
  console.log("-".repeat(50));
  const recentPages = await client.query(
    `SELECT 
      page,
      jsonb_array_length(payload) as qtd_registros,
      fetched_at,
      payload->0->>'municipality' as municipio_exemplo
     FROM raw_lastcounting
     WHERE scope->>'state' = $1
     ORDER BY page DESC
     LIMIT 5`,
    [STATE],
  );

  recentPages.rows.forEach((p) => {
    console.log(
      `   Página ${p.page}: ${p.qtd_registros} registros | ${p.municipio_exemplo || "n/d"} | ${new Date(p.fetched_at).toLocaleString("pt-BR")}`,
    );
  });
  console.log("");

  // 3. Estatísticas de municipio_counts
  console.log("🏘️  MUNICIPIO_COUNTS (Dados normalizados)");
  console.log("-".repeat(50));
  const muniStats = await client.query(
    `SELECT 
      COUNT(*) as total_linhas,
      COUNT(DISTINCT nome_municipio) as municipios_unicos,
      MIN(data_ref) as data_mais_antiga,
      MAX(data_ref) as data_mais_recente,
      SUM(ovos_total) as total_ovos,
      uf
     FROM municipio_counts
     WHERE uf = $1
     GROUP BY uf`,
    [STATE],
  );

  if (muniStats.rows.length > 0) {
    const m = muniStats.rows[0];
    console.log(`   Total de linhas: ${m.total_linhas}`);
    console.log(`   Municípios únicos: ${m.municipios_unicos}`);
    console.log(`   Período: ${m.data_mais_antiga} a ${m.data_mais_recente}`);
    console.log(`   Total de ovos: ${m.total_ovos}`);
    console.log(`   Estado: ${m.uf}`);
  } else {
    console.log("   ⚠️  Nenhum registro normalizado encontrado");
  }
  console.log("");

  // 4. Top 5 municípios com mais ovos
  console.log("🥚 TOP 5 MUNICÍPIOS (Mais ovos coletados)");
  console.log("-".repeat(50));
  const topMunicipios = await client.query(
    `SELECT 
      nome_municipio,
      COUNT(*) as coletas,
      SUM(ovos_total) as total_ovos,
      MAX(data_ref) as ultima_coleta
     FROM municipio_counts
     WHERE uf = $1
     GROUP BY nome_municipio
     ORDER BY total_ovos DESC
     LIMIT 5`,
    [STATE],
  );

  topMunicipios.rows.forEach((m, i) => {
    console.log(
      `   ${i + 1}. ${m.nome_municipio}: ${m.total_ovos} ovos (${m.coletas} coletas) | Última: ${m.ultima_coleta}`,
    );
  });
  console.log("");

  // 5. Verificar se há duplicatas (não deveria haver após migração)
  console.log("🔍 VERIFICAÇÃO DE INTEGRIDADE");
  console.log("-".repeat(50));
  const duplicates = await client.query(
    `SELECT page, COUNT(*) as duplicatas
     FROM raw_lastcounting
     WHERE scope->>'state' = $1
     GROUP BY page
     HAVING COUNT(*) > 1
     LIMIT 5`,
    [STATE],
  );

  if (duplicates.rows.length > 0) {
    console.log("   ⚠️  DUPLICATAS ENCONTRADAS:");
    duplicates.rows.forEach((d) => {
      console.log(
        `      Página ${d.page}: ${d.duplicatas} registros duplicados`,
      );
    });
    console.log("   💡 Execute: node ../db/apply-unique-constraint.mjs");
  } else {
    console.log(
      "   ✅ Nenhuma duplicata encontrada (índice UNIQUE funcionando)",
    );
  }
  console.log("");

  // 6. Verificar checkpoint (próxima página a processar)
  console.log("📍 CHECKPOINT (Próxima execução)");
  console.log("-".repeat(50));
  const checkpoint = await client.query(
    `SELECT MAX(page) as ultima_pagina
     FROM raw_lastcounting
     WHERE scope->>'state' = $1`,
    [STATE],
  );

  if (checkpoint.rows[0]?.ultima_pagina) {
    const nextPage = checkpoint.rows[0].ultima_pagina + 1;
    console.log(
      `   Última página processada: ${checkpoint.rows[0].ultima_pagina}`,
    );
    console.log(`   Próxima página a processar: ${nextPage}`);
    console.log(`   ✅ Checkpoint configurado corretamente`);
  } else {
    console.log("   ⚠️  Nenhuma página processada ainda");
  }
  console.log("");

  // 7. Teste da API (buscar página mais recente + 1)
  console.log("🌐 TESTE DE CONECTIVIDADE COM API");
  console.log("-".repeat(50));
  const nextPageToFetch = (checkpoint.rows[0]?.ultima_pagina || 0) + 1;
  console.log(`   Testando página ${nextPageToFetch}...`);

  try {
    const apiUrl = `https://contaovos.com/pt-br/api/lastcountingpublic?state=${STATE}&page=${nextPageToFetch}`;
    const response = await fetch(apiUrl);

    if (response.ok) {
      const data = await response.json();
      console.log(`   ✅ API respondeu: ${response.status} OK`);
      console.log(`   Registros na resposta: ${data.length || 0}`);

      if (data.length === 0) {
        console.log(
          "   ℹ️  Página vazia - pode ter chegado ao fim dos dados disponíveis",
        );
      } else {
        console.log(
          `   Exemplo: ${data[0]?.municipality || data[0]?.municipio || "n/d"}`,
        );
      }
    } else {
      console.log(
        `   ⚠️  API respondeu: ${response.status} ${response.statusText}`,
      );
    }
  } catch (error) {
    console.log(`   ❌ Erro ao conectar com API: ${error.message}`);
  }
  console.log("");

  // Resumo final
  console.log("═".repeat(50));
  console.log("📋 RESUMO DA VALIDAÇÃO");
  console.log("═".repeat(50));

  if (rawStats.rows.length > 0) {
    const r = rawStats.rows[0];
    const lastFetchTime = new Date(r.ultima_coleta);
    const now = new Date();
    const minutesSinceLastFetch = Math.floor((now - lastFetchTime) / 1000 / 60);

    if (minutesSinceLastFetch <= 5) {
      console.log("✅ Status: INGESTÃO ATIVA");
    } else if (minutesSinceLastFetch <= 30) {
      console.log("⚠️  Status: INGESTÃO PAUSADA/LENTA");
    } else {
      console.log("⏸️  Status: INGESTÃO PARADA");
    }

    console.log(
      `📊 Dados coletados: ${r.total_registros} registros em ${r.paginas_unicas} páginas`,
    );
    console.log(
      `🏘️  Municípios processados: ${muniStats.rows[0]?.municipios_unicos || 0}`,
    );
    console.log(`🥚 Total de ovos: ${muniStats.rows[0]?.total_ovos || 0}`);
  } else {
    console.log("⚠️  Status: NENHUM DADO COLETADO");
  }

  console.log("");
} catch (error) {
  console.error("❌ Erro na validação:", error.message);
  process.exit(1);
} finally {
  await client.end();
}
