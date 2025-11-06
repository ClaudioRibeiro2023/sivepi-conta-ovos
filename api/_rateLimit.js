const buckets = new Map();

function getClientIp(headers = {}) {
  const h = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [String(k).toLowerCase(), v]),
  );
  const xf = (h["x-forwarded-for"] || "").split(",")[0].trim();
  return h["x-nf-client-connection-ip"] || xf || h["client-ip"] || "0.0.0.0";
}

export function checkRateLimit(
  event,
  { windowMs = 60000, limit = 60, key = "" } = {},
) {
  const ip = getClientIp(event?.headers);
  const route = key || event?.path || "unknown";
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const id = `${ip}|${route}|${windowStart}`;
  const current = buckets.get(id) || 0;
  if (current >= limit) {
    const retryAfter = Math.ceil((windowStart + windowMs - now) / 1000);
    return {
      ok: false,
      remaining: 0,
      resetMs: windowStart + windowMs - now,
      retryAfter,
    };
  }
  buckets.set(id, current + 1);
  return {
    ok: true,
    remaining: Math.max(0, limit - current - 1),
    resetMs: windowStart + windowMs - now,
    retryAfter: 0,
  };
}
