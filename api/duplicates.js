import { createClient } from "@supabase/supabase-js";
import { checkRateLimit } from "./_rateLimit.js";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "s-maxage=300, stale-while-revalidate=1800",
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
    const rl = checkRateLimit(event, { windowMs: 60000, limit: 60, key: "duplicates" });
    if (!rl.ok) {
      return { statusCode: 429, headers: { ...headers, "Retry-After": String(rl.retryAfter) }, body: JSON.stringify({ error: "rate_limited" }) };
    }
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error("Supabase env not configured");
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    const q = event.queryStringParameters || {};
    const uf = (q.uf || "MG").toUpperCase();
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from
      ? new Date(q.from)
      : new Date(to.getTime() - 90 * 86400000);
    const fromStr = from.toISOString().slice(0, 10);
    const toStr = to.toISOString().slice(0, 10);
    const limit = Math.max(1, Math.min(1000, parseInt(q.limit, 10) || 100));
    const offset = Math.max(0, parseInt(q.offset, 10) || 0);

    const pageRows = 500;
    let start = 0;
    const bounds = { from: fromStr, to: toStr };
    const acc = new Map();
    let hasMore = true;
    while (hasMore) {
      const { data: rows, error } = await supabase
        .from("raw_lastcounting")
        .select("payload")
        .eq("scope->>state", uf)
        .gte("fetched_at", fromStr)
        .lte("fetched_at", toStr)
        .order("id", { ascending: true })
        .range(start, start + pageRows - 1);
      if (error) throw new Error(error.message);
      if (!rows || rows.length === 0) {
        hasMore = false;
        break;
      }
      for (const r of rows) {
        const payload = r.payload;
        if (!Array.isArray(payload)) continue;
        for (const item of payload) {
          const counting_id = item?.counting_id ?? item?.countingId ?? item?.id;
          if (!counting_id) continue;
          const ufItem = (item?.state_code || item?.state || item?.uf || "").toUpperCase();
          if (ufItem && ufItem !== uf) continue;
          const data_text = String(item?.date_collect || item?.date || item?.data || "").slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(data_text)) continue;
          if (data_text < bounds.from || data_text > bounds.to) continue;
          const municipio = (item?.municipality || item?.municipio || item?.city || "").trim();
          const eggs = Number.parseInt(item?.eggs ?? 0) || 0;
          const prev = acc.get(counting_id) || {
            ocorrencias: 0,
            primeira_data: data_text,
            ultima_data: data_text,
            municipios: new Set(),
            ufs: new Set(),
            ovos_total: 0,
          };
          prev.ocorrencias += 1;
          if (data_text < prev.primeira_data) prev.primeira_data = data_text;
          if (data_text > prev.ultima_data) prev.ultima_data = data_text;
          if (municipio) prev.municipios.add(municipio);
          if (ufItem) prev.ufs.add(ufItem);
          prev.ovos_total += eggs;
          acc.set(counting_id, prev);
        }
      }
      if (rows.length < pageRows) {
        hasMore = false;
      } else {
        start += pageRows;
      }
      if (start > 20000) {
        hasMore = false;
      }
    }

    const all = [];
    for (const [counting_id, v] of acc.entries()) {
      if (v.ocorrencias > 1) {
        all.push({
          counting_id: String(counting_id),
          ocorrencias: v.ocorrencias,
          primeira_data: v.primeira_data,
          ultima_data: v.ultima_data,
          municipios: Array.from(v.municipios),
          ufs: Array.from(v.ufs),
          ovos_total: v.ovos_total,
        });
      }
    }
    all.sort((a, b) => b.ocorrencias - a.ocorrencias || (b.ultima_data > a.ultima_data ? 1 : -1));
    const sliced = all.slice(offset, offset + limit);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        data: sliced,
        meta: { uf, from: fromStr, to: toStr, limit, offset, total: all.length },
      }),
    };
  } catch (e) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "server_error", message: e.message }),
    };
  }
}
