import { fetchWithBackoff, sleep } from "../utils/http.js";
import { log } from "../utils/logger.js";

const BASE = "https://contaovos.com/pt-br/api/lastcountingpublic";

export async function fetchAllLastCountingForState(
  uf = "MG",
  startPage = 1,
  throttleMs = 600,
) {
  let page = startPage;
  const out = [];
  for (;;) {
    const qs = new URLSearchParams({ state: uf, page: String(page) });
    const url = `${BASE}?${qs.toString()}`;
    log("Fetching", url);
    const res = await fetchWithBackoff(url);
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) break;
    out.push({ page, data });
    page += 1;
    await sleep(throttleMs); // throttle
  }
  return out;
}

// Async generator to stream pages one-by-one (better memory + allows incremental DB writes)
export async function* streamLastCountingForState(
  uf = "MG",
  startPage = 1,
  throttleMs = 600,
) {
  let page = startPage;
  for (;;) {
    const qs = new URLSearchParams({ state: uf, page: String(page) });
    const url = `${BASE}?${qs.toString()}`;
    log("Fetching", url);
    const res = await fetchWithBackoff(url);
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) break;
    yield { page, data };
    page += 1;
    await sleep(throttleMs);
  }
}
