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
    const rl = checkRateLimit(event, { windowMs: 60000, limit: 60, key: "municipio-ranking" });
    if (!rl.ok) {
      return { statusCode: 429, headers: { ...headers, "Retry-After": String(rl.retryAfter) }, body: JSON.stringify({ error: "rate_limited" }) };
    }
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error("Supabase env not configured");
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    const q = event.queryStringParameters || {};
    const uf = (q.uf || "MG").toUpperCase();
    const metric = (q.metric || "ovos").toLowerCase();
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from
      ? new Date(q.from)
      : new Date(to.getTime() - 90 * 86400000);
    const fromStr = from.toISOString().slice(0, 10);
    const toStr = to.toISOString().slice(0, 10);
    const limit = Math.max(1, Math.min(1000, parseInt(q.limit, 10) || 50));
    const offset = Math.max(0, parseInt(q.offset, 10) || 0);

    // Pull batches of raw payloads and aggregate client-side
    const pageRows = 500;
    let start = 0;
    const bounds = { from: fromStr, to: toStr };
    const byMun = new Map(); // key: `${municipio}|${uf}` -> { municipio, uf, itens, ovos, ultima_data }
    const dupCount = new Map(); // key: `${municipio}|${uf}|${counting_id}` -> count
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
          const municipio = (item?.municipality || item?.municipio || item?.city || "(sem nome)").trim() || "(sem nome)";
          const ufItem = (item?.state_code || item?.state || item?.uf || "").toUpperCase();
          if (ufItem && ufItem !== uf) continue;
          const data_text = String(item?.date_collect || item?.date || item?.data || "").slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(data_text)) continue;
          if (data_text < bounds.from || data_text > bounds.to) continue;
          const eggs = Number.parseInt(item?.eggs ?? 0) || 0;
          const key = `${municipio}|${uf}`;
          const cur = byMun.get(key) || { municipio, uf, itens: 0, ovos: 0, ultima_data: data_text };
          cur.itens += 1;
          cur.ovos += eggs;
          if (data_text > cur.ultima_data) cur.ultima_data = data_text;
          byMun.set(key, cur);
          const counting_id = item?.counting_id ?? item?.countingId ?? null;
          if (counting_id) {
            const k2 = `${municipio}|${uf}|${counting_id}`;
            dupCount.set(k2, (dupCount.get(k2) || 0) + 1);
          }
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

    // Compute duplicates per municipality
    const dupByMun = new Map(); // key: `${municipio}|${uf}` -> extra_duplicates
    for (const [k, c] of dupCount.entries()) {
      if (c > 1) {
        const [municipio, uf] = k.split("|").slice(0, 2);
        dupByMun.set(`${municipio}|${uf}`, (dupByMun.get(`${municipio}|${uf}`) || 0) + (c - 1));
      }
    }

    const all = [];
    for (const [key, v] of byMun.entries()) {
      const extra = dupByMun.get(key) || 0;
      const pct = v.itens > 0 ? Math.round((10000 * extra) / v.itens) / 100 : 0;
      all.push({ municipio: v.municipio, uf: v.uf, itens: v.itens, ovos: v.ovos, duplicatas: extra, pct_duplicatas: pct, ultima_data: v.ultima_data });
    }
    all.sort((a, b) => {
      const key = metric;
      const av = key === "ovos" ? a.ovos : key === "itens" ? a.itens : a.duplicatas;
      const bv = key === "ovos" ? b.ovos : key === "itens" ? b.itens : b.duplicatas;
      if (bv !== av) return bv - av;
      return a.municipio.localeCompare(b.municipio);
    });
    const page = all.slice(offset, offset + limit);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        data: page,
        meta: { uf, from: fromStr, to: toStr, limit, offset, metric, total: all.length },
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
