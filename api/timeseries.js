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
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'GET') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  try {
    const rl = checkRateLimit(event, { windowMs: 60000, limit: 120, key: 'timeseries' });
    if (!rl.ok) {
      return { statusCode: 429, headers: { ...headers, 'Retry-After': String(rl.retryAfter) }, body: JSON.stringify({ error: 'rate_limited' }) };
    }
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error('Supabase env not configured');
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    const q = event.queryStringParameters || {};
    const uf = (q.uf || "MG").toUpperCase();
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from
      ? new Date(q.from)
      : new Date(to.getTime() - 90 * 86400000);
    const fromStr = from.toISOString().slice(0, 10);
    const toStr = to.toISOString().slice(0, 10);

    const pageSize = 1000;
    let fromIdx = 0;
    const acc = new Map();
    let hasMore = true;
    while (hasMore) {
      const { data, error } = await supabase
        .from('municipio_counts')
        .select('data_ref, ovos_total')
        .eq('uf', uf)
        .gte('data_ref', fromStr)
        .lte('data_ref', toStr)
        .order('data_ref', { ascending: true })
        .range(fromIdx, fromIdx + pageSize - 1);
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) {
        hasMore = false;
        break;
      }
      for (const r of data) {
        const d = String(r.data_ref).slice(0,10);
        const ovos = Number(r.ovos_total) || 0;
        const prev = acc.get(d) || { d, ovos: 0, linhas: 0 };
        prev.ovos += ovos;
        prev.linhas += 1;
        acc.set(d, prev);
      }
      if (data.length < pageSize) {
        hasMore = false;
      } else {
        fromIdx += pageSize;
      }
    }
    const rows = Array.from(acc.values()).sort((a,b)=>a.d.localeCompare(b.d));
    return { statusCode: 200, headers, body: JSON.stringify({ data: rows, meta: { uf, from: fromStr, to: toStr } }) };
  } catch (e) {
    const q = event.queryStringParameters || {};
    const debug = q.debug === '1' || q.debug === 'true';
    const body = debug
      ? { error: 'server_error', message: e.message, details: { name: e.name, stack: e.stack } }
      : { error: 'server_error', message: e.message };
    return { statusCode: 500, headers, body: JSON.stringify(body) };
  }
}
