import dotenv from "dotenv";
import { log, err } from "./utils/logger.js";
import { streamLastCountingForState } from "./fetchers/lastcountingPublic.js";
import { toMunicipioCounts } from "./etl/normalizeLastcounting.js";
import pg from "pg";
import { fileURLToPath } from "url";
import { resolve } from "path";

dotenv.config();

const { Client } = pg;

function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Env ${name} is required`);
  return v;
}

async function upsertRaw(client, page, scope, payload) {
  // Garantir JSON válido no Postgres e evitar duplicatas
  // Usa ON CONFLICT com o índice UNIQUE (page, scope->>'state')
  const scopeJson = JSON.stringify(scope);
  const payloadJson = JSON.stringify(payload);
  await client.query(
    `insert into raw_lastcounting(page, scope, payload) 
     values ($1, $2::jsonb, $3::jsonb) 
     on conflict (page, (scope->>'state')) do nothing`,
    [page, scopeJson, payloadJson],
  );
}

async function upsertMunicipioCounts(client, rows) {
  if (!rows.length) return;
  const sql = `insert into municipio_counts (nome_municipio, uf, data_ref, ovos_total)
               values ($1,$2,$3,$4)
               on conflict (nome_municipio, uf, data_ref)
               do update set ovos_total = excluded.ovos_total`;
  for (const r of rows) {
    await client.query(sql, [r.nome_municipio, r.uf, r.data_ref, r.ovos_total]);
  }
}

function normalizeMunicipio(value) {
  if (!value || typeof value !== "string") return "";
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

async function main() {
  try {
    const DATABASE_URL = requireEnv("DATABASE_URL");
    const MAX_PAGES = process.env.MAX_PAGES
      ? parseInt(process.env.MAX_PAGES, 10)
      : null;
    const MUNICIPALITY_FILTER = process.env.MUNICIPALITY_FILTER || null;
    const START_FROM_PAGE = process.env.START_FROM_PAGE
      ? parseInt(process.env.START_FROM_PAGE, 10)
      : null;
    const STATE = (process.env.STATE || process.env.UF || "MG").toUpperCase();
    const THROTTLE_MS = process.env.THROTTLE_MS
      ? parseInt(process.env.THROTTLE_MS, 10)
      : 600;
    const client = new Client({
      connectionString: DATABASE_URL,
      // Bypass self-signed certificate validation for this run
      ssl: { rejectUnauthorized: false },
    });
    await client.connect();
    log("Connected to database");

    // Checkpoint: verificar última página já processada
    let startPage = 1;
    if (!START_FROM_PAGE) {
      try {
        const checkpointQuery = await client.query(
          "select max(page) as last_page from raw_lastcounting where scope->>'state' = $1",
          [STATE],
        );
        const lastPage = checkpointQuery.rows[0]?.last_page;
        if (lastPage && lastPage > 0) {
          startPage = lastPage + 1;
          log(
            `📍 Checkpoint: resuming from page ${startPage} (last processed: ${lastPage})`,
          );
        }
      } catch (e) {
        log(
          "⚠️  Checkpoint query failed (table may not have constraint yet), starting from page 1:",
          e.message,
        );
      }
    } else {
      startPage = START_FROM_PAGE;
      log(`📍 Manual start page: ${startPage}`);
    }

    if (MUNICIPALITY_FILTER) {
      log(`📍 Municipality filter active: "${MUNICIPALITY_FILTER}"`);
    }
    log(`📍 State: ${STATE} | Throttle: ${THROTTLE_MS}ms`);

    // Streaming por páginas a partir de startPage para evitar fetch das páginas anteriores
    let pageCount = 0;
    let totalRecs = 0;
    let totalNorm = 0;
    let totalFiltered = 0;
    const normalizedTarget = MUNICIPALITY_FILTER
      ? normalizeMunicipio(MUNICIPALITY_FILTER)
      : "";
    for await (const p of streamLastCountingForState(
      STATE,
      startPage,
      THROTTLE_MS,
    )) {
      pageCount += 1;

      // Aplicar filtro de município se especificado
      let filteredData = p.data;
      if (MUNICIPALITY_FILTER) {
        filteredData = p.data.filter((item) => {
          const municipio = normalizeMunicipio(
            item.municipio ||
              item.nome_municipio ||
              item.municipality ||
              item.city ||
              "",
          );
          return municipio.includes(normalizedTarget);
        });
        totalFiltered += p.data.length - filteredData.length;
      }

      if (
        pageCount === 1 &&
        Array.isArray(filteredData) &&
        filteredData.length
      ) {
        try {
          log("Sample keys page 1:", Object.keys(filteredData[0]));
          log(
            "Sample item page 1:",
            JSON.stringify(filteredData[0]).slice(0, 500),
          );
        } catch (_) {}
      }

      if (filteredData.length > 0) {
        await upsertRaw(
          client,
          p.page,
          { state: STATE, municipality: MUNICIPALITY_FILTER },
          filteredData,
        );
        totalRecs += filteredData.length;
        const norm = toMunicipioCounts(filteredData);
        totalNorm += norm.length;
        await upsertMunicipioCounts(client, norm);
        log(
          `Page ${p.page} saved: raw ${filteredData.length}, normalized ${norm.length}${MUNICIPALITY_FILTER ? ` (filtered: ${p.data.length - filteredData.length})` : ""}`,
        );
      } else if (MUNICIPALITY_FILTER) {
        log(
          `Page ${p.page} skipped: no records matching "${MUNICIPALITY_FILTER}"`,
        );
        const sample = p.data[0];
        if (sample) {
          const muniSample = sample.municipio || sample.nome_municipio;
          log("Sample municipio for diagnostics:", muniSample);
          log("Available keys:", Object.keys(sample));
        }
      }

      if (MAX_PAGES && pageCount >= MAX_PAGES) {
        log("MAX_PAGES reached:", MAX_PAGES);
        break;
      }
    }
    log(
      "Done. Pages processed:",
      pageCount,
      "raw:",
      totalRecs,
      "normalized:",
      totalNorm,
    );
    if (MUNICIPALITY_FILTER && totalFiltered > 0) {
      log(
        `Filtered out ${totalFiltered} records not matching "${MUNICIPALITY_FILTER}"`,
      );
    }
    await client.end();
  } catch (e) {
    err("Failed:", e.message);
    process.exit(1);
  }
}

const isDirectRun =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main();
}
