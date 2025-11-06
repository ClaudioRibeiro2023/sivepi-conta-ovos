/**
 * RAW OVITRAMPAS ENDPOINT
 *
 * Retorna dados brutos de ovitrampas do payload JSONB no Supabase
 * Para uso na aplicação Vigilância Entomológica do SIVEPI
 *
 * Query params:
 * - uf: Unidade federativa (ex: MG, SP)
 * - from: Data inicial (YYYY-MM-DD)
 * - to: Data final (YYYY-MM-DD)
 * - page: Página (padrão: 1)
 * - pageSize: Tamanho da página (padrão: 1000, máx: 5000)
 */

import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  process.env.SUPABASE_URL || "https://zhgwrblkwdrbyfblhdeb.supabase.co";
const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_KEY;

export const handler = async (event) => {
  // CORS headers
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Content-Type": "application/json",
    "Cache-Control": "s-maxage=600, stale-while-revalidate=1800",
  };

  // Handle OPTIONS (preflight)
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 200,
      headers,
      body: "",
    };
  }

  // Only allow GET
  if (event.httpMethod !== "GET") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: "Method not allowed" }),
    };
  }

  try {
    // Parse query params
    const params = event.queryStringParameters || {};
    const uf = (params.uf || "MG").toUpperCase();
    const from = params.from || null;
    const to = params.to || null;
    const page = Math.max(1, parseInt(params.page) || 1);
    const pageSize = Math.min(
      5000,
      Math.max(10, parseInt(params.pageSize) || 1000),
    );
    const offset = (page - 1) * pageSize;

    // Validar DATABASE_URL
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error("DATABASE_URL not configured");
    }

    // Criar cliente Supabase
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Query base: extrair campos do payload JSONB
    // Observação: filtramos por UF via scope->>state (schema atual) e por janela de fetched_at
    let query = supabase
      .from("raw_lastcounting")
      .select("payload", { count: "exact" })
      .eq("scope->>state", uf);

    // Filtros de data: usar fetched_at (momento de coleta do lote)
    if (from) {
      query = query.gte("fetched_at", from);
    }
    if (to) {
      query = query.lte("fetched_at", to);
    }

    // Paginação
    query = query.range(offset, offset + pageSize - 1);

    const { data: rawRows, error, count } = await query;

    if (error) {
      console.error("❌ Supabase error:", error);
      throw new Error(`Database query failed: ${error.message}`);
    }

    // Processar payloads: descompactar arrays e mapear campos
    const records = [];

    if (rawRows && Array.isArray(rawRows)) {
      rawRows.forEach((row) => {
        const payload = row.payload;

        // O payload é um array de registros
        if (Array.isArray(payload)) {
          payload.forEach((item) => {
            // Mapear campos da API Conta Ovos para formato Vigilância Entomológica
            records.push({
              // Identificação única
              codigo_ovitrampa: `${item.municipality || "UNK"}-${item.ovitrap_id || item.ovitrap_website_id || "UNK"}`,
              ovitrap_id: item.ovitrap_id,

              // Coordenadas
              latitude: parseFloat(item.latitude),
              longitude: parseFloat(item.longitude),

              // Dados epidemiológicos
              ovos: parseInt(item.eggs) || 0,
              quantidade_ovos: parseInt(item.eggs) || 0,

              // Localização
              municipio: item.municipality,
              uf: item.state_code,
              bairro: item.neighborhood || item.municipality, // Fallback para município

              // Temporal
              data_coleta: item.date_collect || item.date,
              data_instalacao: item.date,
              ano: item.year,
              semana_epidemiologica: item.week,

              // Metadados
              municipality_code: item.municipality_code,
              counting_id: item.counting_id,

              // Campos derivados para compatibilidade
              positivo: parseInt(item.eggs) > 0,
              status_qualidade: "válido",
              reincidencia: 0,
            });
          });
        }
      });
    }

    // Resposta
    const response = {
      page,
      pageSize,
      totalRecords: count || 0,
      recordsInPage: records.length,
      totalPages: count ? Math.ceil(count / pageSize) : 0,
      filters: { uf, from, to },
      data: records,
      metadata: {
        source: "Conta Ovos API",
        endpoint: "raw-ovitrampas",
        timestamp: new Date().toISOString(),
      },
    };

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(response),
    };
  } catch (error) {
    console.error("❌ Error in raw-ovitrampas:", error);

    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: "Internal server error",
        message: error.message,
        timestamp: new Date().toISOString(),
      }),
    };
  }
};
