import pg from "pg";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load envs from parent and local (parent has priority in watch-status; here we load parent first)
dotenv.config({ path: join(__dirname, "..", ".env") });
dotenv.config({ path: join(__dirname, ".env") });

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error(
    "❌ DATABASE_URL not set. Ensure .env exists in pipeline root or ingest/.",
  );
  process.exit(1);
}

const c = new pg.Client({ connectionString: DATABASE_URL });
await c.connect();
const rCnt = await c.query("select count(*) from raw_lastcounting");
console.log("raw_lastcounting count =", rCnt.rows[0].count);
const r = await c.query(
  "select id, page, payload from raw_lastcounting order by id desc limit 1",
);
if (!r.rows.length) {
  console.log("no raw rows found");
  const mCnt = await c.query(
    "select count(*) as c, max(data_ref) as last_date from municipio_counts",
  );
  console.log(
    "municipio_counts count =",
    mCnt.rows[0].c,
    "| last date =",
    mCnt.rows[0].last_date ?? "n/d",
  );
  await c.end();
  process.exit(0);
}
const row = r.rows[0];
console.log("row id:", row.id, "page:", row.page);
const arr = row.payload;
if (Array.isArray(arr) && arr.length) {
  const sample = arr[0];
  console.log("keys:", Object.keys(sample));
  console.log("sample:", JSON.stringify(sample, null, 2));
} else {
  console.log("payload not array or empty. typeof=", typeof arr);
  console.log("payload preview:", JSON.stringify(arr).slice(0, 300));
}
await c.end();
