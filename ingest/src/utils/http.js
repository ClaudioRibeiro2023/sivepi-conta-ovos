export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Lazy TLS dispatcher setup (after dotenv has loaded envs)
let insecureAgent = null;
let dispatcherInitialized = false;
async function ensureDispatcher() {
  if (dispatcherInitialized) return;
  dispatcherInitialized = true;
  try {
    const insecure =
      process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
      process.env.INSECURE_TLS === "1";
    if (insecure) {
      const { Agent, setGlobalDispatcher } = await import("undici");
      insecureAgent = new Agent({ connect: { rejectUnauthorized: false } });
      setGlobalDispatcher(insecureAgent);
    }
  } catch (_) {
    /* ignore */
  }
}

export async function fetchWithBackoff(
  url,
  opts = {},
  { retries = 5, baseDelay = 500 } = {},
) {
  await ensureDispatcher();
  let attempt = 0;
  for (;;) {
    try {
      const effectiveOpts = insecureAgent
        ? { ...opts, dispatcher: insecureAgent }
        : opts;
      const res = await fetch(url, effectiveOpts);
      if (!res.ok)
        throw Object.assign(new Error(`HTTP ${res.status}`), {
          status: res.status,
        });
      return res;
    } catch (err) {
      attempt++;
      if (attempt > retries) throw err;
      const delay = baseDelay * Math.pow(2, attempt - 1) + Math.random() * 250;
      await sleep(delay);
    }
  }
}
