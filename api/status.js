import { createClient } from "@supabase/supabase-js";
import { checkRateLimit } from "./_rateLimit.js";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "s-maxage=60, stale-while-revalidate=300",
};

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'GET') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  const q0 = event.queryStringParameters || {};
  const debug = q0.debug === '1' || q0.debug === 'true';

  if (q0.ping === '1') {
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, ts: Date.now() }) };
  }

  try {
    const rl = checkRateLimit(event, { windowMs: 60000, limit: 120, key: 'status' });
    if (!rl.ok) {
      return { statusCode: 429, headers: { ...headers, 'Retry-After': String(rl.retryAfter) }, body: JSON.stringify({ error: 'rate_limited' }) };
    }

    const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error('Supabase env not configured');
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    const q = q0;
    const uf = (q.uf || 'MG').toUpperCase();
    const lastPageQ = supabase
      .from('raw_lastcounting')
      .select('page,fetched_at', { count: 'exact' })
      .eq('scope->>state', uf)
      .order('page', { ascending: false })
      .limit(1);
    const { data: lpRows, count, error: e1 } = await lastPageQ;
    if (e1) throw new Error(e1.message);

    const lastFetchQ = supabase
      .from('raw_lastcounting')
      .select('fetched_at')
      .eq('scope->>state', uf)
      .order('fetched_at', { ascending: false })
      .limit(1);
    const { data: lfRows, error: e2 } = await lastFetchQ;
    if (e2) throw new Error(e2.message);

    const last_page = lpRows?.[0]?.page ?? null;
    const last_fetch = lfRows?.[0]?.fetched_at ?? null;
    const lastFetch = last_fetch ? new Date(last_fetch) : null;
    const minutes_since_last_fetch = lastFetch ? Math.floor((Date.now() - lastFetch.getTime()) / 60000) : null;
    const active = minutes_since_last_fetch != null ? minutes_since_last_fetch <= 30 : false;

    return { statusCode: 200, headers, body: JSON.stringify({ state: uf, pages: count || 0, last_page, last_fetch, minutes_since_last_fetch, active }) };
  } catch (e) {
    const body = debug
      ? { error: 'server_error', message: e.message, details: { name: e.name, stack: e.stack } }
      : { error: 'server_error', message: e.message };
    return { statusCode: 500, headers, body: JSON.stringify(body) };
  }
}
