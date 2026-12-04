import pg from "pg";
const c = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL });
await c.connect();
const sql = process.argv[2];
const r = await c.query(sql);
console.log(JSON.stringify(r.rows, null, 1));
await c.end();
