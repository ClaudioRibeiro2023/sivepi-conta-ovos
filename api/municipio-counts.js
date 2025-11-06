import { createClient } from "@supabase/supabase-js";
import { checkRateLimit } from "./_rateLimit.js";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "s-maxage=600, stale-while-revalidate=3600",
};

export async function handler(event) {
  if (event.httpMethod === "OPTIONS")
    return { statusCode: 200, headers, body: "" };
  if (event.httpMethod !== "GET")
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: "Method not allowed" }),
    };

  try {
    const rl = checkRateLimit(event, { windowMs: 60000, limit: 120, key: "municipio-counts" });
    if (!rl.ok) {
      return { statusCode: 429, headers: { ...headers, "Retry-After": String(rl.retryAfter) }, body: JSON.stringify({ error: "rate_limited" }) };
    }
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      return { statusCode: 500, headers, body: JSON.stringify({ error: "Supabase env not configured" }) };
    }
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const {
      uf = "MG",
      municipio,
      from,
      to,
      page = "1",
      pageSize = "100",
    } = event.queryStringParameters || {};
    const p = Math.max(1, parseInt(page, 10));
    const ps = Math.min(500, Math.max(1, parseInt(pageSize, 10)));
    const offset = (p - 1) * ps;

    let query = supabase
      .from("municipio_counts")
      .select("nome_municipio, uf, data_ref, ovos_total", { count: "exact" })
      .eq("uf", uf)
      .order("data_ref", { ascending: false })
      .range(offset, offset + ps - 1);

    if (municipio) {
      query = query.eq("nome_municipio", municipio);
    }
    if (from) {
      query = query.gte("data_ref", from);
    }
    if (to) {
      query = query.lte("data_ref", to);
    }

    const { data, error, count } = await query;
    if (error) {
      return { statusCode: 500, headers, body: JSON.stringify({ error: "server_error", message: error.message }) };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        page: p,
        pageSize: ps,
        totalCount: count ?? (data ? data.length : 0),
        data: data || [],
      }),
    };
  } catch (e) {
    console.error("[municipio-counts] Error:", e);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: e.message }),
    };
  }
}
