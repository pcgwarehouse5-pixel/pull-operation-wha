// สร้างไฟล์ SQL พร้อมใช้สำหรับ Warehouse Ops (มีรหัสลับ จึงเก็บใน exports/ ซึ่งไม่ขึ้น GitHub)
// ใช้: node scripts/make-ops-link.mjs [วันเริ่มส่ง เช่น 2026-12-01]
// รันซ้ำ = ออกรหัสลับใหม่ รหัสเดิมใช้ไม่ได้ทันที ต้องนำไฟล์ใหม่ไปรันที่ Warehouse Ops อีกครั้ง
import fs from "node:fs";
import crypto from "node:crypto";
import pg from "pg";
process.loadEnvFile(".env.local");
const since = process.argv[2] ?? "2026-12-01";
if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error("วันที่ต้องเป็นแบบ 2026-12-01");
const token = crypto.randomBytes(32).toString("hex");
const vars = { __BASE_URL__: process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, ""), __API_KEY__: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, __TOKEN__: token, __SINCE__: since };
let sql = fs.readFileSync("integrations/warehouse-ops/01_push_mistakes.sql", "utf8");
for (const [k, v] of Object.entries(vars)) sql = sql.replaceAll(k, () => v);
const c = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query(
  `insert into app_private.integration_tokens (name, token_hash) values ('warehouse_ops_push', $1)
   on conflict (name) do update set token_hash = excluded.token_hash, created_at = now()`,
  [crypto.createHash("sha256").update(token).digest("hex")],
);
await c.end();
fs.mkdirSync("exports/warehouse-ops", { recursive: true });
const out = "exports/warehouse-ops/01_push_mistakes-READY.sql";
fs.writeFileSync(out, sql);
console.log(`สร้างแล้ว: ${out} (มีรหัสลับ อย่าส่งต่อหรือวางในแชท)`);
