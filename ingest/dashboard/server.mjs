import http from "http";
import url from "url";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import pg from "pg";
import { exec } from "child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, "..", ".env") });
dotenv.config({ path: path.join(__dirname, ".env") });

const PORT = process.env.DASHBOARD_PORT
  ? parseInt(process.env.DASHBOARD_PORT, 10)
  : 7000;
const STATE = (process.env.STATE || process.env.UF || "MG").toUpperCase();
let DATABASE_URL = process.env.DATABASE_URL;
const TLS_BYPASS = process.env.TLS_BYPASS !== "0";
const API_KEY = process.env.API_KEY || "";
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || "";
const RATE_LIMIT_PER_MIN = parseInt(
  process.env.RATE_LIMIT_PER_MIN || "600",
  10,
);
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

// In dev, default to bypass TLS verification to avoid self-signed chain issues
if (TLS_BYPASS) {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
}

function isLocal(req) {
  const ip =
    (req.headers["x-forwarded-for"] || "").toString().split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "";
  return ip === "127.0.0.1" || ip === "::1" || ip.endsWith(":1");
}

function checkAdmin(req) {
  if (isLocal(req)) return true;
  if (!ADMIN_API_KEY) return false;
  const h = req.headers["x-api-key"] || req.headers["x-apikey"];
  const q = (url.parse(req.url, true).query || {}).api_key;
  return (h && h === ADMIN_API_KEY) || (q && q === ADMIN_API_KEY);
}

// Simple in-memory per-minute rate limiter
const rateStore = new Map();
function passRate(req, res) {
  const now = Date.now();
  const minute = Math.floor(now / 60000);
  const keyHeader = req.headers["x-api-key"] || req.headers["x-apikey"] || "";
  const ip =
    (req.headers["x-forwarded-for"] || "").toString().split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "";
  const id = (keyHeader || ip || "anon") + ":" + minute;
  const cur = (rateStore.get(id) || 0) + 1;
  rateStore.set(id, cur);
  if (cur > RATE_LIMIT_PER_MIN) {
    res.writeHead(429, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: { code: "rate_limited", message: "Too many requests" },
      }),
    );
    return false;
  }
  return true;
}

async function getDuplicates(windowDays = 90, limit = 100) {
  const w = Math.max(1, Math.min(3650, parseInt(windowDays, 10) || 90));
  const lim = Math.max(1, Math.min(1000, parseInt(limit, 10) || 100));
  const q = await pool.query(
    `WITH flat AS (
       SELECT jsonb_array_elements(r.payload) AS elem
       FROM raw_lastcounting r
       WHERE r.scope->>'state' = $1
     ), norm_raw AS (
       SELECT
         NULLIF(TRIM(COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome', '')),'') AS nome,
         NULLIF(TRIM(COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', '')),'') AS uf,
         LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'),10) AS data_text,
         (elem->>'counting_id') AS counting_id,
         CASE WHEN (elem->>'eggs') ~ '^-?\\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
       FROM flat
     ), norm AS (
       SELECT
         nome, uf,
         CASE WHEN data_text ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN data_text::date ELSE NULL END AS data_ref,
         counting_id, eggs
       FROM norm_raw
       WHERE counting_id IS NOT NULL
     )
     SELECT counting_id,
            COUNT(*) AS ocorrencias,
            MIN(data_ref) AS primeira_data,
            MAX(data_ref) AS ultima_data,
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT nome), NULL) AS municipios,
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT uf), NULL) AS ufs,
            COALESCE(SUM(eggs),0) AS ovos_total
     FROM norm
     WHERE data_ref IS NOT NULL AND data_ref >= (current_date - $2::int)
     GROUP BY counting_id
     HAVING COUNT(*) > 1
     ORDER BY ocorrencias DESC, ultima_data DESC
     LIMIT $3`,
    [STATE, w, lim],
  );
  return q.rows || [];
}

async function getMunicipioRanking(
  metric = "ovos",
  windowDays = 90,
  limit = 50,
) {
  const m = String(metric || "ovos").toLowerCase();
  const w = Math.max(1, Math.min(3650, parseInt(windowDays, 10) || 90));
  const lim = Math.max(1, Math.min(1000, parseInt(limit, 10) || 50));
  const q = await pool.query(
    `WITH flat AS (
       SELECT jsonb_array_elements(r.payload) AS elem
       FROM raw_lastcounting r
       WHERE r.scope->>'state' = $1
     ), norm_raw AS (
       SELECT
         NULLIF(TRIM(COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome', '')),'') AS nome,
         NULLIF(TRIM(COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', '')),'') AS uf,
         LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'),10) AS data_text,
         (elem->>'counting_id') AS counting_id,
         CASE WHEN (elem->>'eggs') ~ '^-?\\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
       FROM flat
     ), norm AS (
       SELECT
         COALESCE(nome,'(sem nome)') AS municipio,
         COALESCE(uf,'') AS uf,
         CASE WHEN data_text ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN data_text::date ELSE NULL END AS data_ref,
         counting_id, eggs
       FROM norm_raw
     ), by_mun AS (
       SELECT municipio, uf,
              COUNT(*) AS itens,
              COALESCE(SUM(eggs),0) AS ovos
       FROM norm
       WHERE data_ref IS NOT NULL AND data_ref >= (current_date - $2::int)
       GROUP BY 1,2
     ), dup_aux AS (
       SELECT municipio, uf, counting_id, COUNT(*) AS c
       FROM norm
       WHERE data_ref IS NOT NULL AND data_ref >= (current_date - $2::int) AND counting_id IS NOT NULL
       GROUP BY 1,2,3
     ), dup AS (
       SELECT municipio, uf,
              COUNT(*) FILTER (WHERE c>1) AS duplicated_id_keys,
              COALESCE(SUM(c-1) FILTER (WHERE c>1),0) AS extra_duplicates
       FROM dup_aux
       GROUP BY 1,2
     )
     SELECT b.municipio, b.uf, b.itens, b.ovos,
            COALESCE(d.extra_duplicates,0) AS duplicatas,
            CASE WHEN b.itens>0 THEN ROUND(100.0*COALESCE(d.extra_duplicates,0)/b.itens,2) ELSE 0 END AS pct_duplicatas,
            (SELECT MAX(data_ref) FROM norm n2 WHERE n2.municipio=b.municipio AND n2.uf=b.uf) AS ultima_data
     FROM by_mun b
     LEFT JOIN dup d USING (municipio, uf)
     ORDER BY
       CASE WHEN $3='ovos' THEN b.ovos END DESC,
       CASE WHEN $3='duplicatas' THEN COALESCE(d.extra_duplicates,0) END DESC,
       CASE WHEN $3='itens' THEN b.itens END DESC,
       b.municipio ASC
     LIMIT $4`,
    [STATE, w, m, lim],
  );
  return q.rows || [];
}

if (!DATABASE_URL) {
  console.error("❌ DATABASE_URL not set");
  process.exit(1);
}

// Normalize connection string: ensure port; remove sslmode to avoid conflicts, rely on ssl object
try {
  const u = new URL(DATABASE_URL);
  if (!u.port) u.port = "5432";
  // Always remove sslmode to rely solely on Pool.ssl config (rejectUnauthorized controlled here)
  if (u.searchParams.has("sslmode")) u.searchParams.delete("sslmode");
  DATABASE_URL = u.toString();
} catch (e) {
  // leave as-is if URL parsing fails
}

const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

function sendJson(res, obj) {
  const data = JSON.stringify(obj);
  res.writeHead(200, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(data);
}

function sendText(res, code, text) {
  res.writeHead(code, { "Content-Type": "text/plain" });
  res.end(text);
}

function serveIndex(res) {
  const filePath = path.join(__dirname, "static", "index.html");
  fs.readFile(filePath, (err, data) => {
    if (err) return sendText(res, 500, "Error loading index");
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(data);
  });
}

function serveStatic(pathname, res) {
  const safe = path.normalize(pathname).replace(/^\\|\/+/, "");
  const filePath = path.join(__dirname, safe);
  if (!filePath.startsWith(path.join(__dirname, "static"))) {
    return sendText(res, 403, "Forbidden");
  }
  fs.readFile(filePath, (err, data) => {
    if (err) return sendText(res, 404, "Not Found");
    let ct = "application/octet-stream";
    if (filePath.endsWith(".css")) ct = "text/css";
    else if (filePath.endsWith(".js")) ct = "application/javascript";
    else if (filePath.endsWith(".json")) ct = "application/json";
    else if (filePath.endsWith(".png")) ct = "image/png";
    else if (filePath.endsWith(".svg")) ct = "image/svg+xml";
    res.writeHead(200, { "Content-Type": ct, "Cache-Control": "no-store" });
    res.end(data);
  });
}

function serveDocs(res) {
  const html = `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>Conta Ovos API — Docs</title>
      <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
      <style>body{margin:0} .topbar{display:none}</style>
    </head>
    <body>
      <div id="swagger"></div>
      <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
      <script>
        window.ui = SwaggerUIBundle({
          url: '/api/v1/openapi.json',
          dom_id: '#swagger',
          presets: [SwaggerUIBundle.presets.apis],
          layout: 'BaseLayout'
        });
      </script>
    </body>
  </html>`;
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end(html);
}

// --- v1 helpers ---
function isOriginAllowed(origin) {
  if (!origin || ALLOWED_ORIGINS.length === 0) return false;
  return ALLOWED_ORIGINS.includes(origin);
}

function applyCors(req, res) {
  const origin = req.headers["origin"];
  if (isOriginAllowed(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-API-Key");
}

function checkApiKey(req) {
  if (!API_KEY) return true; // dev mode: no key set => allow
  const h = req.headers["x-api-key"] || req.headers["x-apikey"];
  const q = (url.parse(req.url, true).query || {}).api_key;
  return (h && h === API_KEY) || (q && q === API_KEY);
}

function parseUF(q) {
  const uf = (q.uf || q.state || STATE || "MG").toString().toUpperCase();
  return uf.length === 2 ? uf : STATE;
}

function parseDate(s) {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d) ? null : d;
}

function defaultRange(q) {
  const to = parseDate(q.to) || new Date();
  const from = parseDate(q.from) || new Date(to.getTime() - 90 * 86400000);
  return {
    from: new Date(from.toISOString().slice(0, 10)),
    to: new Date(to.toISOString().slice(0, 10)),
  };
}

async function getTimeseriesRange(uf, from, to) {
  const q = await pool.query(
    `SELECT data_ref::date AS d,
            SUM(ovos_total)::bigint AS ovos,
            COUNT(*)::int AS linhas
     FROM municipio_counts
     WHERE uf = $1
       AND data_ref >= $2::date AND data_ref <= $3::date
     GROUP BY 1
     ORDER BY 1`,
    [uf, from.toISOString().slice(0, 10), to.toISOString().slice(0, 10)],
  );
  return q.rows || [];
}

async function getDuplicatesRange(uf, from, to, limit = 100, offset = 0) {
  const lim = Math.max(1, Math.min(1000, parseInt(limit, 10) || 100));
  const off = Math.max(0, parseInt(offset, 10) || 0);
  const q = await pool.query(
    `WITH flat AS (
       SELECT jsonb_array_elements(r.payload) AS elem
       FROM raw_lastcounting r
       WHERE r.scope->>'state' = $1
     ), norm_raw AS (
       SELECT
         NULLIF(TRIM(COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome', '')),'') AS nome,
         NULLIF(TRIM(COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', '')),'') AS uf,
         LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'),10) AS data_text,
         (elem->>'counting_id') AS counting_id,
         CASE WHEN (elem->>'eggs') ~ '^-?\\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
       FROM flat
     ), norm AS (
       SELECT nome, uf,
              CASE WHEN data_text ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN data_text::date ELSE NULL END AS data_ref,
              counting_id, eggs
       FROM norm_raw
       WHERE counting_id IS NOT NULL
     )
     SELECT counting_id,
            COUNT(*) AS ocorrencias,
            MIN(data_ref) AS primeira_data,
            MAX(data_ref) AS ultima_data,
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT nome), NULL) AS municipios,
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT uf), NULL) AS ufs,
            COALESCE(SUM(eggs),0) AS ovos_total
     FROM norm
     WHERE data_ref IS NOT NULL AND uf = $1 AND data_ref BETWEEN $2::date AND $3::date
     GROUP BY counting_id
     HAVING COUNT(*) > 1
     ORDER BY ocorrencias DESC, ultima_data DESC
     LIMIT $4 OFFSET $5`,
    [
      uf,
      from.toISOString().slice(0, 10),
      to.toISOString().slice(0, 10),
      lim,
      off,
    ],
  );
  return q.rows || [];
}

async function getMunicipioRankingRange(
  uf,
  metric = "ovos",
  from,
  to,
  limit = 50,
  offset = 0,
) {
  const m = String(metric || "ovos").toLowerCase();
  const lim = Math.max(1, Math.min(1000, parseInt(limit, 10) || 50));
  const off = Math.max(0, parseInt(offset, 10) || 0);
  const q = await pool.query(
    `WITH flat AS (
       SELECT jsonb_array_elements(r.payload) AS elem
       FROM raw_lastcounting r
       WHERE r.scope->>'state' = $1
     ), norm_raw AS (
       SELECT
         COALESCE(NULLIF(TRIM(COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome', '')),''),'(sem nome)') AS municipio,
         COALESCE(NULLIF(TRIM(COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', '')),''),'') AS uf,
         LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'),10) AS data_text,
         (elem->>'counting_id') AS counting_id,
         CASE WHEN (elem->>'eggs') ~ '^-?\\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
       FROM flat
     ), norm AS (
       SELECT municipio, uf,
              CASE WHEN data_text ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN data_text::date ELSE NULL END AS data_ref,
              counting_id, eggs
       FROM norm_raw
     ), by_mun AS (
       SELECT municipio, uf,
              COUNT(*) AS itens,
              COALESCE(SUM(eggs),0) AS ovos
       FROM norm
       WHERE data_ref IS NOT NULL AND uf = $1 AND data_ref BETWEEN $2::date AND $3::date
       GROUP BY 1,2
     ), dup_aux AS (
       SELECT municipio, uf, counting_id, COUNT(*) AS c
       FROM norm
       WHERE data_ref IS NOT NULL AND uf = $1 AND data_ref BETWEEN $2::date AND $3::date AND counting_id IS NOT NULL
       GROUP BY 1,2,3
     ), dup AS (
       SELECT municipio, uf,
              COUNT(*) FILTER (WHERE c>1) AS duplicated_id_keys,
              COALESCE(SUM(c-1) FILTER (WHERE c>1),0) AS extra_duplicates
       FROM dup_aux
       GROUP BY 1,2
     )
     SELECT b.municipio, b.uf, b.itens, b.ovos,
            COALESCE(d.extra_duplicates,0) AS duplicatas,
            CASE WHEN b.itens>0 THEN ROUND(100.0*COALESCE(d.extra_duplicates,0)/b.itens,2) ELSE 0 END AS pct_duplicatas,
            (SELECT MAX(data_ref) FROM norm n2 WHERE n2.municipio=b.municipio AND n2.uf=b.uf AND n2.data_ref BETWEEN $2::date AND $3::date) AS ultima_data
     FROM by_mun b
     LEFT JOIN dup d USING (municipio, uf)
     ORDER BY
       CASE WHEN $4='ovos' THEN b.ovos END DESC,
       CASE WHEN $4='duplicatas' THEN COALESCE(d.extra_duplicates,0) END DESC,
       CASE WHEN $4='itens' THEN b.itens END DESC,
       b.municipio ASC
     LIMIT $5 OFFSET $6`,
    [
      uf,
      from.toISOString().slice(0, 10),
      to.toISOString().slice(0, 10),
      m,
      lim,
      off,
    ],
  );
  return q.rows || [];
}

const OPENAPI_V1 = {
  openapi: "3.0.0",
  info: { title: "Conta Ovos API", version: "1.0.0" },
  components: {
    securitySchemes: {
      apiKeyAuth: { type: "apiKey", in: "header", name: "X-API-Key" },
    },
    schemas: {
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string" },
              message: { type: "string" },
              details: { type: "object" },
            },
            required: ["code", "message"],
          },
        },
        required: ["error"],
      },
      Meta: {
        type: "object",
        properties: {
          uf: { type: "string", example: "MG" },
          from: { type: "string", format: "date" },
          to: { type: "string", format: "date" },
          limit: { type: "integer" },
          offset: { type: "integer" },
        },
      },
      TimeseriesItem: {
        type: "object",
        properties: {
          d: { type: "string", format: "date" },
          ovos: { type: "integer" },
          linhas: { type: "integer" },
        },
        required: ["d", "ovos"],
      },
      DuplicateItem: {
        type: "object",
        properties: {
          counting_id: { type: "string" },
          ocorrencias: { type: "integer" },
          primeira_data: { type: "string", format: "date" },
          ultima_data: { type: "string", format: "date" },
          municipios: { type: "array", items: { type: "string" } },
          ufs: { type: "array", items: { type: "string" } },
          ovos_total: { type: "integer" },
        },
        required: ["counting_id", "ocorrencias"],
      },
      RankingItem: {
        type: "object",
        properties: {
          municipio: { type: "string" },
          uf: { type: "string" },
          itens: { type: "integer" },
          ovos: { type: "integer" },
          duplicatas: { type: "integer" },
          pct_duplicatas: { type: "number" },
          ultima_data: { type: "string", format: "date" },
        },
        required: ["municipio", "uf"],
      },
    },
  },
  security: [{ apiKeyAuth: [] }],
  paths: {
    "/api/v1/status": {
      get: {
        summary: "Status da ingestão",
        parameters: [
          {
            name: "uf",
            in: "query",
            schema: { type: "string", example: "MG" },
          },
        ],
        responses: {
          200: { description: "OK" },
          401: {
            description: "Unauthorized",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/api/v1/timeseries": {
      get: {
        summary: "Série de ovos por dia",
        parameters: [
          { name: "uf", in: "query", schema: { type: "string" } },
          {
            name: "from",
            in: "query",
            schema: { type: "string", format: "date" },
          },
          {
            name: "to",
            in: "query",
            schema: { type: "string", format: "date" },
          },
        ],
        responses: {
          200: {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/TimeseriesItem" },
                    },
                    meta: { $ref: "#/components/schemas/Meta" },
                  },
                },
              },
            },
          },
          401: {
            description: "Unauthorized",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/api/v1/quality": {
      get: {
        summary: "Qualidade agregada",
        parameters: [{ name: "uf", in: "query", schema: { type: "string" } }],
        responses: {
          200: { description: "OK" },
          401: {
            description: "Unauthorized",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/api/v1/duplicates": {
      get: {
        summary: "Duplicatas por counting_id",
        parameters: [
          { name: "uf", in: "query", schema: { type: "string" } },
          {
            name: "from",
            in: "query",
            schema: { type: "string", format: "date" },
          },
          {
            name: "to",
            in: "query",
            schema: { type: "string", format: "date" },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", default: 100 },
          },
          {
            name: "offset",
            in: "query",
            schema: { type: "integer", default: 0 },
          },
        ],
        responses: {
          200: {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/DuplicateItem" },
                    },
                    meta: { $ref: "#/components/schemas/Meta" },
                  },
                },
              },
            },
          },
          401: {
            description: "Unauthorized",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/api/v1/municipio-ranking": {
      get: {
        summary: "Ranking por município",
        parameters: [
          { name: "uf", in: "query", schema: { type: "string" } },
          {
            name: "metric",
            in: "query",
            schema: {
              type: "string",
              enum: ["ovos", "itens", "duplicatas"],
              default: "ovos",
            },
          },
          {
            name: "from",
            in: "query",
            schema: { type: "string", format: "date" },
          },
          {
            name: "to",
            in: "query",
            schema: { type: "string", format: "date" },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", default: 50 },
          },
          {
            name: "offset",
            in: "query",
            schema: { type: "integer", default: 0 },
          },
        ],
        responses: {
          200: {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/RankingItem" },
                    },
                    meta: { $ref: "#/components/schemas/Meta" },
                  },
                },
              },
            },
          },
          401: {
            description: "Unauthorized",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
  },
};

async function getStatus() {
  const status = { state: STATE };
  const q1 = await pool.query(
    `SELECT COUNT(*)::int as pages,
            MAX(page) as last_page,
            MAX(fetched_at) as last_fetch
     FROM raw_lastcounting
     WHERE scope->>'state' = $1`,
    [STATE],
  );
  const r1 = q1.rows[0] || {};
  status.pages = r1.pages || 0;
  status.last_page = r1.last_page || null;
  status.last_fetch = r1.last_fetch || null;
  status.next_page = r1.last_page ? r1.last_page + 1 : 1;

  const q2 = await pool.query(
    `WITH recents AS (
       SELECT page, payload, fetched_at
       FROM raw_lastcounting
       WHERE scope->>'state' = $1
       ORDER BY page DESC
       LIMIT 10
     ), flat AS (
       SELECT r.page, r.fetched_at, jsonb_array_elements(r.payload) AS elem
       FROM recents r
     ), names AS (
       SELECT page,
              COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome') AS nome
       FROM flat
     ), top AS (
       SELECT page,
              (ARRAY_AGG(nome ORDER BY cnt DESC, nome ASC))[1] AS top_municipio
       FROM (
         SELECT page, nome, COUNT(*) AS cnt
         FROM names
         WHERE NULLIF(TRIM(COALESCE(nome, '')),'') IS NOT NULL
         GROUP BY page, nome
       ) s
       GROUP BY page
     )
     SELECT r.page,
            jsonb_array_length(r.payload) AS items,
            r.fetched_at,
            t.top_municipio
     FROM recents r
     LEFT JOIN top t USING (page)
     ORDER BY r.page DESC`,
    [STATE],
  );
  status.recent_pages = q2.rows || [];

  const q3 = await pool.query(
    `SELECT COALESCE(AVG(jsonb_array_length(payload)),0)::numeric(10,2) as avg_per_page,
            COALESCE(MIN(jsonb_array_length(payload)),0)::int as min_per_page,
            COALESCE(MAX(jsonb_array_length(payload)),0)::int as max_per_page,
            COUNT(*) FILTER (WHERE jsonb_array_length(payload)=0)::int as empty_pages
     FROM raw_lastcounting
     WHERE scope->>'state' = $1`,
    [STATE],
  );
  Object.assign(status, q3.rows[0] || {});

  // activity
  if (status.last_fetch) {
    const last = new Date(status.last_fetch);
    const diffMin = Math.floor((Date.now() - last.getTime()) / 60000);
    status.minutes_since_last_fetch = diffMin;
    status.active = diffMin <= 5;
  } else {
    status.minutes_since_last_fetch = null;
    status.active = false;
  }

  return status;
}

async function getQuality() {
  const q = await pool.query(
    `WITH flat AS (
       SELECT jsonb_array_elements(r.payload) AS elem
       FROM raw_lastcounting r
       WHERE r.scope->>'state' = $1
     ), norm_raw AS (
       SELECT
         NULLIF(TRIM(COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome', '')),'') AS nome,
         NULLIF(TRIM(COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', '')),'') AS uf,
         LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'),10) AS data_text,
         (elem->>'counting_id') AS counting_id,
         CASE WHEN (elem->>'eggs') ~ '^-?\\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
       FROM flat
     ), norm AS (
       SELECT
         nome,
         uf,
         CASE WHEN data_text ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN data_text::date ELSE NULL END AS data_ref,
         counting_id,
         eggs
       FROM norm_raw
     ), counts AS (
       SELECT counting_id, COUNT(*) AS c
       FROM norm
       WHERE counting_id IS NOT NULL
       GROUP BY counting_id
     )
     SELECT 
       (SELECT COUNT(*) FROM norm) AS flattened_total_items,
       (SELECT COUNT(*) FROM (SELECT DISTINCT counting_id FROM norm WHERE counting_id IS NOT NULL) d) AS distinct_counting_ids,
       COALESCE((SELECT COUNT(*) FROM counts WHERE c > 1),0) AS duplicated_id_keys,
       COALESCE((SELECT SUM(c-1) FROM counts WHERE c > 1),0) AS extra_duplicates,
       COALESCE((SELECT SUM(c) FROM counts WHERE c > 1),0) AS occurrences_on_duplicated_ids,
       COALESCE((SELECT COUNT(*) FROM norm WHERE nome IS NULL),0) AS missing_nome,
       COALESCE((SELECT COUNT(*) FROM norm WHERE uf IS NULL),0) AS missing_uf,
       COALESCE((SELECT COUNT(*) FROM norm WHERE data_ref IS NULL),0) AS missing_data_ref,
       COALESCE((SELECT COUNT(*) FROM norm WHERE eggs IS NULL),0) AS missing_eggs,
       COALESCE((SELECT COUNT(*) FROM norm WHERE eggs < 0),0) AS eggs_negative,
       COALESCE((SELECT COUNT(*) FROM norm WHERE eggs > 3000),0) AS eggs_outlier_high
    `,
    [STATE],
  );
  return { state: STATE, ...(q.rows[0] || {}) };
}

async function getTimeseries(windowDays = 90) {
  const w = Math.max(1, Math.min(3650, parseInt(windowDays, 10) || 90));
  const q = await pool.query(
    `SELECT data_ref::date AS d,
            SUM(ovos_total)::bigint AS ovos,
            COUNT(*)::int AS linhas
     FROM municipio_counts
     WHERE uf = $1
       AND data_ref >= (current_date - $2::int)
     GROUP BY 1
     ORDER BY 1`,
    [STATE, w],
  );
  return q.rows || [];
}

async function getQualityTimeseries(windowDays = 90) {
  const w = Math.max(1, Math.min(3650, parseInt(windowDays, 10) || 90));
  const q = await pool.query(
    `WITH flat AS (
       SELECT jsonb_array_elements(r.payload) AS elem
       FROM raw_lastcounting r
       WHERE r.scope->>'state' = $1
     ), norm_raw AS (
       SELECT
         NULLIF(TRIM(COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome', '')),'') AS nome,
         NULLIF(TRIM(COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', '')),'') AS uf,
         LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'),10) AS data_text,
         (elem->>'counting_id') AS counting_id,
         CASE WHEN (elem->>'eggs') ~ '^-?\\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
       FROM flat
     ), norm AS (
       SELECT
         nome,
         uf,
         CASE WHEN data_text ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN data_text::date ELSE NULL END AS data_ref,
         counting_id,
         eggs
       FROM norm_raw
     ), by_day AS (
       SELECT data_ref::date AS d,
              COUNT(*) AS total,
              COUNT(*) FILTER (WHERE nome IS NULL) AS missing_nome,
              COUNT(*) FILTER (WHERE uf IS NULL) AS missing_uf,
              COUNT(*) FILTER (WHERE data_ref IS NULL) AS missing_data_ref,
              COUNT(*) FILTER (WHERE eggs IS NULL) AS missing_eggs,
              COUNT(*) FILTER (WHERE eggs < 0) AS eggs_negative,
              COUNT(*) FILTER (WHERE eggs > 3000) AS eggs_outlier_high
       FROM norm
       WHERE data_ref IS NOT NULL
         AND data_ref >= (current_date - $2::int)
       GROUP BY 1
     ), dup AS (
       SELECT data_ref::date AS d, counting_id, COUNT(*) AS c
       FROM norm
       WHERE data_ref IS NOT NULL AND counting_id IS NOT NULL
         AND data_ref >= (current_date - $2::int)
       GROUP BY 1,2
     ), dup_day AS (
       SELECT d,
              COUNT(*) FILTER (WHERE c>1) AS duplicated_id_keys,
              COALESCE(SUM(c-1) FILTER (WHERE c>1),0) AS extra_duplicates
       FROM dup
       GROUP BY d
     )
     SELECT b.d, b.total, b.missing_nome, b.missing_uf, b.missing_data_ref, b.missing_eggs,
            b.eggs_negative, b.eggs_outlier_high,
            COALESCE(d.duplicated_id_keys,0) AS duplicated_id_keys,
            COALESCE(d.extra_duplicates,0) AS extra_duplicates
     FROM by_day b
     LEFT JOIN dup_day d USING (d)
     ORDER BY b.d`,
    [STATE, w],
  );
  return q.rows || [];
}

async function getEggsHistogram(maxVal = 3000, bins = 30) {
  const maxV = Math.max(10, parseInt(maxVal, 10) || 3000);
  const nb = Math.max(5, Math.min(200, parseInt(bins, 10) || 30));
  const q = await pool.query(
    `WITH flat AS (
       SELECT jsonb_array_elements(r.payload) AS elem
       FROM raw_lastcounting r
       WHERE r.scope->>'state' = $1
     ), norm AS (
       SELECT CASE WHEN (elem->>'eggs') ~ '^-?\\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
       FROM flat
     ), pos AS (
       SELECT eggs FROM norm WHERE eggs IS NOT NULL AND eggs >= 0
     )
     SELECT
       width_bucket(eggs, 0, $2::int, $3::int) AS b,
       COUNT(*) AS c
     FROM pos
     GROUP BY 1
     ORDER BY 1`,
    [STATE, maxV, nb],
  );
  // build bins
  const bucketCounts = Array(nb).fill(0);
  for (const r of q.rows) {
    const idx = Math.min(nb, Math.max(1, parseInt(r.b, 10) || 1)) - 1;
    bucketCounts[idx] = Number(r.c);
  }
  const step = maxV / nb;
  const binsArr = bucketCounts.map((c, i) => ({
    index: i,
    start: Math.round(i * step),
    end: Math.round((i + 1) * step),
    count: c,
  }));
  // negatives and overflow
  const extra = await pool.query(
    `WITH flat AS (
       SELECT jsonb_array_elements(r.payload) AS elem
       FROM raw_lastcounting r
       WHERE r.scope->>'state' = $1
     ), norm AS (
       SELECT CASE WHEN (elem->>'eggs') ~ '^-?\\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
       FROM flat
     )
     SELECT
       COUNT(*) FILTER (WHERE eggs < 0) AS negatives,
       COUNT(*) FILTER (WHERE eggs > $2::int) AS overflow
     FROM norm`,
    [STATE, maxV],
  );
  const ex = extra.rows[0] || { negatives: 0, overflow: 0 };
  return {
    max: maxV,
    bins: nb,
    step: Math.round(step),
    data: binsArr,
    negatives: Number(ex.negatives || 0),
    overflow: Number(ex.overflow || 0),
  };
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname || "/";

  if (pathname === "/" || pathname === "/index.html") {
    return serveIndex(res);
  }

  if (pathname === "/docs") {
    return serveDocs(res);
  }

  if (pathname.startsWith("/static/")) {
    return serveStatic(pathname, res);
  }

  // API v1: external, read-only
  if (pathname.startsWith("/api/v1")) {
    applyCors(req, res);
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }
    if (!checkApiKey(req)) {
      res.writeHead(401, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          error: { code: "unauthorized", message: "Invalid API key" },
        }),
      );
    }
    if (!passRate(req, res)) {
      return;
    }
    try {
      if (pathname === "/api/v1/openapi.json") {
        return sendJson(res, OPENAPI_V1);
      }
      if (pathname === "/api/v1/status") {
        const uf = parseUF(parsed.query);
        const s = await pool.query(
          `SELECT COUNT(*)::int as pages, MAX(page) as last_page, MAX(fetched_at) as last_fetch
           FROM raw_lastcounting WHERE scope->>'state' = $1`,
          [uf],
        );
        const r = s.rows[0] || {};
        return sendJson(res, {
          state: uf,
          pages: r.pages || 0,
          last_page: r.last_page || null,
          last_fetch: r.last_fetch || null,
        });
      }
      if (pathname === "/api/v1/timeseries") {
        const uf = parseUF(parsed.query);
        const { from, to } = defaultRange(parsed.query);
        const data = await getTimeseriesRange(uf, from, to);
        return sendJson(res, {
          data,
          meta: {
            uf,
            from: from.toISOString().slice(0, 10),
            to: to.toISOString().slice(0, 10),
          },
        });
      }
      if (pathname === "/api/v1/quality") {
        const uf = parseUF(parsed.query);
        const q = await pool.query(
          `WITH flat AS (
             SELECT jsonb_array_elements(r.payload) AS elem
             FROM raw_lastcounting r
             WHERE r.scope->>'state' = $1
           ), norm_raw AS (
             SELECT
               NULLIF(TRIM(COALESCE(elem->>'municipality', elem->>'municipio', elem->>'city', elem->>'nome', '')),'') AS nome,
               NULLIF(TRIM(COALESCE(elem->>'state_code', elem->>'state', elem->>'uf', '')),'') AS uf,
               LEFT(COALESCE(elem->>'date', elem->>'data', elem->>'data_ref', elem->>'date_collect'),10) AS data_text,
               (elem->>'counting_id') AS counting_id,
               CASE WHEN (elem->>'eggs') ~ '^-?\\d+$' THEN (elem->>'eggs')::int ELSE NULL END AS eggs
             FROM flat
           ), norm AS (
             SELECT nome, uf,
                    CASE WHEN data_text ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN data_text::date ELSE NULL END AS data_ref,
                    counting_id, eggs
             FROM norm_raw
           ), counts AS (
             SELECT counting_id, COUNT(*) AS c FROM norm WHERE counting_id IS NOT NULL GROUP BY counting_id
           )
           SELECT 
             (SELECT COUNT(*) FROM norm) AS flattened_total_items,
             (SELECT COUNT(*) FROM (SELECT DISTINCT counting_id FROM norm WHERE counting_id IS NOT NULL) d) AS distinct_counting_ids,
             COALESCE((SELECT COUNT(*) FROM counts WHERE c > 1),0) AS duplicated_id_keys,
             COALESCE((SELECT SUM(c-1) FROM counts WHERE c > 1),0) AS extra_duplicates,
             COALESCE((SELECT SUM(c) FROM counts WHERE c > 1),0) AS occurrences_on_duplicated_ids,
             COALESCE((SELECT COUNT(*) FROM norm WHERE nome IS NULL),0) AS missing_nome,
             COALESCE((SELECT COUNT(*) FROM norm WHERE uf IS NULL),0) AS missing_uf,
             COALESCE((SELECT COUNT(*) FROM norm WHERE data_ref IS NULL),0) AS missing_data_ref,
             COALESCE((SELECT COUNT(*) FROM norm WHERE eggs IS NULL),0) AS missing_eggs,
             COALESCE((SELECT COUNT(*) FROM norm WHERE eggs < 0),0) AS eggs_negative,
             COALESCE((SELECT COUNT(*) FROM norm WHERE eggs > 3000),0) AS eggs_outlier_high`,
          [uf],
        );
        return sendJson(res, { state: uf, ...(q.rows[0] || {}) });
      }
      if (pathname === "/api/v1/duplicates") {
        const uf = parseUF(parsed.query);
        const { from, to } = defaultRange(parsed.query);
        const data = await getDuplicatesRange(
          uf,
          from,
          to,
          parsed.query.limit,
          parsed.query.offset,
        );
        return sendJson(res, {
          data,
          meta: {
            uf,
            from: from.toISOString().slice(0, 10),
            to: to.toISOString().slice(0, 10),
          },
        });
      }
      if (pathname === "/api/v1/municipio-ranking") {
        const uf = parseUF(parsed.query);
        const { from, to } = defaultRange(parsed.query);
        const data = await getMunicipioRankingRange(
          uf,
          parsed.query.metric,
          from,
          to,
          parsed.query.limit,
          parsed.query.offset,
        );
        return sendJson(res, {
          data,
          meta: {
            uf,
            from: from.toISOString().slice(0, 10),
            to: to.toISOString().slice(0, 10),
          },
        });
      }
      if (pathname === "/api/v1/eggs-histogram") {
        const uf = parseUF(parsed.query);
        const maxV = Math.max(10, parseInt(parsed.query.max, 10) || 3000);
        const nb = Math.max(
          5,
          Math.min(200, parseInt(parsed.query.bins, 10) || 30),
        );
        const data = await getEggsHistogram(maxV, nb);
        return sendJson(res, { ...data, uf });
      }
      return sendText(res, 404, "Not Found");
    } catch (e) {
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          error: { code: "server_error", message: String(e.message || e) },
        }),
      );
    }
  }

  if (pathname === "/api/health") {
    try {
      await pool.query("select 1");
      return sendJson(res, { ok: true, state: STATE });
    } catch (e) {
      console.error("❌ /api/health error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  }

  if (pathname === "/api/status") {
    try {
      const data = await getStatus();
      return sendJson(res, data);
    } catch (e) {
      console.error("❌ /api/status error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  }
  if (pathname === "/api/quality") {
    try {
      const data = await getQuality();
      return sendJson(res, data);
    } catch (e) {
      console.error("❌ /api/quality error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  }
  if (pathname === "/api/timeseries") {
    try {
      const data = await getTimeseries(parsed.query.windowDays);
      return sendJson(res, data);
    } catch (e) {
      console.error("❌ /api/timeseries error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  }

  if (pathname === "/api/quality-ts") {
    try {
      const data = await getQualityTimeseries(parsed.query.windowDays);
      return sendJson(res, data);
    } catch (e) {
      console.error("❌ /api/quality-ts error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  }

  if (pathname === "/api/eggs-histogram") {
    try {
      const data = await getEggsHistogram(parsed.query.max, parsed.query.bins);
      return sendJson(res, data);
    } catch (e) {
      console.error("❌ /api/eggs-histogram error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  }

  if (pathname === "/api/duplicates") {
    try {
      const data = await getDuplicates(
        parsed.query.windowDays,
        parsed.query.limit,
      );
      return sendJson(res, data);
    } catch (e) {
      console.error("❌ /api/duplicates error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  }

  if (pathname === "/api/municipio-ranking") {
    try {
      const data = await getMunicipioRanking(
        parsed.query.metric,
        parsed.query.windowDays,
        parsed.query.limit,
      );
      return sendJson(res, data);
    } catch (e) {
      console.error("❌ /api/municipio-ranking error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
  }

  if (pathname === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    let closed = false;
    req.on("close", () => {
      closed = true;
    });
    const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
    send({ type: "hello", state: STATE });
    let lastPage = null;
    const timer = setInterval(async () => {
      if (closed) {
        clearInterval(timer);
        return;
      }
      try {
        const st = await getStatus();
        if (lastPage === null || st.last_page !== lastPage) {
          lastPage = st.last_page;
          send({
            type: "status",
            last_page: st.last_page,
            minutes_since_last_fetch: st.minutes_since_last_fetch,
            active: st.active,
          });
        } else {
          send({ type: "ping", t: Date.now() });
        }
      } catch (e) {
        send({ type: "error", message: String(e.message || e) });
      }
    }, 10000);
    return;
  }

  if (pathname === "/api/recompute" && req.method === "POST") {
    if (!checkAdmin(req)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({ error: { code: "forbidden", message: "Admin only" } }),
      );
    }
    try {
      exec(
        `node recompute-municipio-counts.mjs`,
        { cwd: path.join(__dirname, ".."), env: { ...process.env, STATE } },
        (err, stdout, stderr) => {
          if (err) {
            console.error("❌ /api/recompute exec error:", err);
            res.writeHead(500, { "Content-Type": "application/json" });
            return res.end(
              JSON.stringify({
                ok: false,
                error: String(err.message || err),
                stdout,
                stderr,
              }),
            );
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ ok: true, stdout, stderr }));
        },
      );
    } catch (e) {
      console.error("❌ /api/recompute error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
    return;
  }

  if (pathname === "/api/validate" && req.method === "POST") {
    if (!checkAdmin(req)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({ error: { code: "forbidden", message: "Admin only" } }),
      );
    }
    try {
      exec(
        `node validate-ingestion.mjs`,
        { cwd: path.join(__dirname, ".."), env: { ...process.env, STATE } },
        (err, stdout, stderr) => {
          if (err) {
            console.error("❌ /api/validate exec error:", err);
            res.writeHead(500, { "Content-Type": "application/json" });
            return res.end(
              JSON.stringify({
                ok: false,
                error: String(err.message || err),
                stdout,
                stderr,
              }),
            );
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ ok: true, stdout, stderr }));
        },
      );
    } catch (e) {
      console.error("❌ /api/validate error:", e);
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e.message || e) }));
    }
    return;
  }

  return sendText(res, 404, "Not Found");
});

server.listen(PORT, () => {
  console.log(
    `📊 Dashboard running at http://localhost:${PORT} (STATE=${STATE})`,
  );
});
