// Inspect one raw_lastcounting row and log keys/sample
const pg = require("pg");
(async () => {
  try {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    const rCnt = await c.query("select count(*) from raw_lastcounting");
    console.log("raw_lastcounting count =", rCnt.rows[0].count);
    const r = await c.query(
      "select id, page, payload from raw_lastcounting order by id desc limit 1",
    );
    if (!r.rows.length) {
      console.log("no raw rows found");
      await c.end();
      return;
    }
    const row = r.rows[0];
    console.log("row id:", row.id, "page:", row.page);
    const arr = row.payload;
    if (Array.isArray(arr) && arr.length) {
      console.log("array length:", arr.length);
      const sample = arr[0];
      console.log("keys:", Object.keys(sample));
      console.log("sample:", JSON.stringify(sample, null, 2));
    } else {
      console.log("payload not array or empty. typeof=", typeof arr);
      console.log("payload preview:", JSON.stringify(arr).slice(0, 300));
    }
    await c.end();
  } catch (e) {
    console.error("ERR", e);
    process.exit(1);
  }
})();
