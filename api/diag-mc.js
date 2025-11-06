import { createClient } from "@supabase/supabase-js";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json"
};

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'GET') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

  try {
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const q = event.queryStringParameters || {};
    const uf = (q.uf || 'MG').toUpperCase();
    const from = q.from || '2025-09-01';
    const to = q.to || '2025-11-03';

    const { data, error, count } = await supabase
      .from('municipio_counts')
      .select('data_ref,ovos_total', { count: 'exact' })
      .eq('uf', uf)
      .gte('data_ref', from)
      .lte('data_ref', to)
      .order('data_ref', { ascending: true })
      .range(0, 0);

    if (error) {
      return { statusCode: 500, headers, body: JSON.stringify({ ok: false, step: 'select municipio_counts', message: error.message }) };
    }

    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, sample: data, count }) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, message: e.message }) };
  }
}
