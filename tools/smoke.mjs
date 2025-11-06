#!/usr/bin/env node

const BASE = process.env.BASE_URL || 'https://sivepi-contaovos-api.netlify.app';

function timeoutFetch(resource, options = {}) {
  const { timeout = 20000 } = options;
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  return fetch(resource, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(id));
}

async function checkJson(path, predicate) {
  const url = `${BASE}${path}`;
  const res = await timeoutFetch(url);
  const ok = res.ok;
  let body;
  try { body = await res.json(); } catch { body = await res.text(); }
  const pass = ok && (predicate ? predicate(body) : true);
  return { path, status: res.status, ok: pass, sample: typeof body === 'string' ? body.slice(0,200) : body };
}

async function checkText(path, predicate) {
  const url = `${BASE}${path}`;
  const res = await timeoutFetch(url);
  const ok = res.ok;
  const text = await res.text();
  const pass = ok && (predicate ? predicate(text) : true);
  return { path, status: res.status, ok: pass, sample: text.slice(0,200) };
}

(async () => {
  const today = new Date();
  const to = today.toISOString().slice(0,10);
  const from = new Date(today.getTime()-60*86400000).toISOString().slice(0,10);

  const tests = [
    checkText('/docs', t => t.toLowerCase().includes('<!doctype html')),
    checkJson('/openapi.json', j => j && j.openapi),
    checkJson('/api/hello', j => j && j.ok === true),
    checkJson('/api/status?ping=1', j => j && j.ok === true),
    checkJson('/api/status?uf=MG', j => j && j.state === 'MG'),
    checkJson(`/api/timeseries?uf=MG&from=${from}&to=${to}`, j => Array.isArray(j?.data)),
    checkJson(`/api/municipio-counts?uf=MG&from=${from}&to=${to}&page=1&pageSize=5`, j => Array.isArray(j?.data)),
    checkJson(`/api/municipio-ranking?uf=MG&from=${from}&to=${to}&metric=ovos&limit=5`, j => Array.isArray(j?.data)),
    checkJson(`/api/raw-ovitrampas?uf=MG&from=${from}&to=${to}&page=1&pageSize=1`, j => Array.isArray(j?.data)),
    checkJson(`/api/duplicates?uf=MG&from=${from}&to=${to}&limit=5`, j => Array.isArray(j?.data)),
  ];

  const results = await Promise.allSettled(tests);
  let pass = true;
  const out = results.map((r) => {
    if (r.status === 'fulfilled') {
      pass = pass && r.value.ok;
      return { ...r.value };
    } else {
      pass = false;
      return { path: 'ERR', status: 0, ok: false, sample: String(r.reason) };
    }
  });

  const output = JSON.stringify({ base: BASE, pass, results: out }, null, 2);
  process.stdout.write(output + '\n');
  process.exit(pass ? 0 : 1);
})().catch(err => {
  process.stderr.write('Smoke failed: ' + err.message + '\n');
  process.exit(1);
});
