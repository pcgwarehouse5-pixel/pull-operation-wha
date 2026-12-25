// ทดสอบคะแนนทีมโหลด (migration 0058 + ตัวส่งฝั่ง Warehouse Ops) — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { U, SUPABASE_STUB, setup, as, rows } from "./helpers.mjs";

const TOKEN = "t".repeat(64);
async function base() {
  const db = await setup();
  await db.query(`insert into app_private.integration_tokens (name, token_hash) values ('warehouse_ops_push', $1)`, [crypto.createHash("sha256").update(TOKEN).digest("hex")]);
  await db.exec(`update public.profiles set position = 'Team Load', first_name_th = 'สมชาย', last_name_th = 'ใจดี' where id = '${U.emp5}'`);
  return db;
}
let clock = Date.now() - 3_600_000;
const push = (db, list, { token = TOKEN, at = new Date((clock += 1000)).toISOString(), from = "2026-12-01", to = "2026-12-31", uid = null } = {}) =>
  as(db, uid, async () => (await rows(db, `select public.ops_push_loading_scores($1, $2, $3, $4, $5::jsonb) as r`, [token, at, from, to, JSON.stringify(list)]))[0].r);
const rec = (work_date, kind, code, name, score, units = 1) => ({ work_date, kind, code, name, score, units });
const board = (db, uid, from = "2026-12-01", to = "2026-12-31") => as(db, uid, async () => (await rows(db, `select public.loading_ranking($1, $2) as r`, [from, to]))[0].r);

test("คะแนนทีมโหลด: รวมหลายวัน · แยกหัวหน้า/ทีมโหลด · คะแนนเท่ากัน = อันดับเดียวกัน · จับคู่ด้วยรหัสหรือชื่อเต็ม", async () => {
  const db = await base();
  await db.exec(`update public.profiles set employee_code = '0001234' where id = '${U.emp5}'`);
  const r = await push(db, [
    rec("2026-12-05", "crew", "1234", "ชื่อเดิม", 8), rec("2026-12-06", "crew", "", "สมชาย  ใจดี", 7, 2), // คนเดียวกัน
    rec("2026-12-05", "crew", "77777", "คนนอกระบบ", 20, 3), rec("2026-12-05", "crew", "", "ก้อย", 15), rec("2026-12-05", "crew", "", "ข้าว", 4),
    rec("2026-12-05", "lead", "E32", "หัวหน้า", 4.5, 0.5),
  ]);
  assert.deepEqual(r, { rows: 6, unmatched: 3 });
  const b = await board(db, U.emp5);
  assert.deepEqual(b.crew, [
    { rank: 1, name: "คนนอกระบบ", score: 20, units: 3, me: false },
    { rank: 2, name: "สมชาย ใจดี", score: 15, units: 3, me: true },
    { rank: 2, name: "ก้อย", score: 15, units: 1, me: false },
    { rank: 4, name: "ข้าว", score: 4, units: 1, me: false },
  ]);
  assert.deepEqual(b.lead, [{ rank: 1, name: "ชื่อ E32", score: 4.5, units: 0.5, me: false }]);
  assert.ok(b.updated_at);
  assert.deepEqual((await board(db, U.emp5, "2026-12-06", "2026-12-06")).crew.map((x) => [x.rank, x.score]), [[1, 7]], "ดูรายวัน");
  assert.ok(!/0001234|77777|0000-/.test(JSON.stringify(b)), "ไม่ส่งรหัสหรือ id ออกไป");
});

test("คะแนนทีมโหลด: ส่งใหม่แทนที่เฉพาะช่วงวัน · ชุดเก่ามาช้าไม่ทับ · ต้องมีรหัสลับ · ช่วงเพี้ยนไม่รับ", async () => {
  const db = await base();
  const old = new Date((clock += 1000)).toISOString();
  await push(db, [rec("2026-12-05", "crew", "E5", "a", 8), rec("2026-12-06", "crew", "E5", "a", 5)]);
  await push(db, [rec("2026-12-06", "crew", "E5", "a", 9), rec("2026-12-09", "crew", "E5", "a", 100)], { from: "2026-12-06", to: "2026-12-06" });
  assert.equal((await board(db, U.emp5)).crew[0].score, 17, "วันอื่นไม่หาย · แถวนอกช่วงไม่รับ");
  assert.deepEqual(await push(db, [], { at: old }), { stale: true });
  await push(db, [], { from: "2026-12-05", to: "2026-12-05" });
  assert.equal((await board(db, U.emp5)).crew[0].score, 9, "งานถูกลบ = คะแนนหาย");
  for (const token of [null, "", "x".repeat(64)]) await assert.rejects(push(db, [], { token }), /ไม่มีสิทธิ์ส่งข้อมูล/);
  await assert.rejects(push(db, [], { uid: U.super }), /permission denied/);
  await assert.rejects(push(db, { a: 1 }), /รูปแบบข้อมูล/);
  await assert.rejects(push(db, [], { from: "2026-12-05", to: "2026-12-01" }), /รูปแบบข้อมูล/);
});

test("คะแนนทีมโหลด: เห็นได้เฉพาะ Team Load คนที่มีคะแนน และหัวหน้าขึ้นไป · อ่านตารางตรงไม่ได้", async () => {
  const db = await base();
  await push(db, [rec("2026-12-05", "crew", "E5", "a", 8)]);
  for (const uid of [U.emp5, U.sup5, U.admin5, U.super]) assert.equal((await board(db, uid)).crew.length, 1);
  await assert.rejects(board(db, U.emp32), /ไม่มีสิทธิ์ดูคะแนนทีมโหลด/);
  await push(db, [rec("2026-12-05", "crew", "E5", "a", 8), rec("2026-12-05", "lead", "E32", "b", 3)]);
  assert.equal((await board(db, U.emp32)).lead[0].me, true, "ตำแหน่งอื่นแต่เป็นหัวหน้าทีมโหลด = เห็น");
  const has = (uid) => as(db, uid, async () => (await rows(db, `select public.has_loading_score() as r`))[0].r);
  assert.deepEqual([await has(U.emp32), await has(U.sup5)], [true, false], "เมนูขึ้นตามคนที่มีคะแนน");
  await assert.rejects(has(null), /permission denied/);
  await assert.rejects(board(db, null), /permission denied/);
  await assert.rejects(board(db, U.emp5, "2026-12-05", "2026-12-01"), /ช่วงวันที่/);
  for (const uid of [U.emp5, U.super]) {
    await assert.rejects(as(db, uid, () => db.query(`select * from public.ops_loading_scores`)), /permission denied/);
    await assert.rejects(as(db, uid, () => db.query(`update public.ops_loading_scores set score = 999`)), /permission denied/);
  }
});

// ---------- ฝั่ง Warehouse Ops ----------
const uuid = (n) => `a0000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
export async function opsDb() {
  const ops = new PGlite();
  await ops.exec(SUPABASE_STUB);
  await ops.exec(`
    create schema net; create schema cron;
    create table net.sent (n serial, url text, body jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into net.sent (url, body) values (url, body) returning n::bigint $$;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job values (a, b, c) on conflict (jobname) do update set schedule = b; select 1::bigint $$;
    create table public.roles (id int primary key, code text);
    create table public.profiles (id uuid primary key, employee_code text, full_name text, role_id int);
    create table public.dropdown_options (id uuid primary key default gen_random_uuid(), category_key text, label text, sort_order int default 0, is_active boolean default true, owner_unit text, meta jsonb default '{}');
    create table public.loading_scores (option_id uuid primary key, score numeric(5, 2));
    create table public.employee_mistakes (id uuid primary key, incident_date date, queue_no text, cause text, details text, employee_name text, checker_profile_id uuid);
    create view public.loading_score_options_v as select o.id as option_id, o.category_key, o.label, o.sort_order, s.score from public.dropdown_options o left join public.loading_scores s on s.option_id = o.id where o.category_key = 'loading_type' or (o.category_key = 'lr_vehicle_type' and o.owner_unit is null);
    create view public.loading_rdc_bonus_v as select o.id as option_id, o.label, o.sort_order, coalesce(s.score, 0) as bonus from public.dropdown_options o left join public.loading_scores s on s.option_id = o.id where o.category_key = 'rdc' and o.owner_unit is null;
    create function public.job_rdc_id(p text) returns uuid language sql stable as $$ select id from public.dropdown_options where category_key = 'rdc' and p like label || '%' limit 1 $$;
    create function public.loading_work_shift(p_at timestamptz default now()) returns table (work_date date, shift text) language sql stable as $$
      select case when t::time < (case when extract(isodow from t) = 1 then time '06:00' else time '08:00' end) then t::date - 1 else t::date end, 'Day' from (select p_at at time zone 'Asia/Bangkok' as t) x $$;
    create table public.loading_jobs (id uuid primary key default gen_random_uuid(), job_name text, load_type text, vehicle_type text, load_company text, team_members text[] not null default '{}', load_start_at timestamptz, load_end_at timestamptz, load_by uuid);
    create table public.loading_job_leads (job_id uuid references public.loading_jobs on delete cascade, lead_id uuid, primary key (job_id, lead_id));
    create function public.rec_lead() returns trigger language plpgsql as $$ begin if new.load_by is not null then insert into public.loading_job_leads values (new.id, new.load_by) on conflict do nothing; end if; return null; end $$;
    create trigger trg_loading_jobs_record_lead after insert or update on public.loading_jobs for each row execute function public.rec_lead();
    insert into public.roles values (1, 'loading_lead'), (2, 'admin');
    insert into public.profiles values ('${uuid(1)}', 'E32', 'หัวหน้า หนึ่ง', 1), ('${uuid(2)}', null, 'หัวหน้า สอง', 1), ('${uuid(3)}', null, 'แอดมิน', 2);
    insert into public.dropdown_options (category_key, label) values ('loading_type', 'เรียงมือ'), ('loading_type', 'เรียงมือ + สายรัด'), ('loading_type', 'พาเลท ใช้เครื่องพัน'), ('loading_type', 'ยังไม่ตั้ง'),
      ('lr_vehicle_type', '40FT'), ('lr_vehicle_type', '6 W'), ('rdc', 'RDC หาดใหญ่'), ('rdc', 'RDC ขอนแก่น');
    insert into public.loading_scores select id, case label when 'เรียงมือ' then 4 when 'เรียงมือ + สายรัด' then 4 when 'พาเลท ใช้เครื่องพัน' then 5 when '40FT' then 3 when '6 W' then 1 when 'RDC หาดใหญ่' then 1 end
      from public.dropdown_options where label not in ('ยังไม่ตั้ง', 'RDC ขอนแก่น');
  `);
  const read = (f) => fs.readFileSync(new URL("../integrations/warehouse-ops/" + f, import.meta.url), "utf8").replace(/create extension[^;]*;/g, "")
    .replaceAll("__BASE_URL__", "https://x.test").replaceAll("__API_KEY__", "pub").replaceAll("__TOKEN__", TOKEN).replaceAll("__SINCE__", "2026-12-01");
  return { ops, one: read("01_push_mistakes.sql"), two: read("02_push_loading_scores.sql") };
}

test("ตัวส่งคะแนน: กติกาเดียวกับ Dashboard 9/10 · โหลดจบ/แก้/ลบ ส่งทันที · ปลายทางรับได้จริง · ส่งไม่ได้ก็ยังบันทึกได้", async () => {
  const { ops, one, two } = await opsDb();
  await assert.rejects(ops.exec(two), /01_push_mistakes/);
  await ops.exec(one);
  await ops.exec(two);
  await ops.exec(two); // รันซ้ำได้
  const sent = async () => rows(ops, `select body from net.sent where url like '%ops_push_loading_scores' order by n`);
  const calc = async (f = "2026-12-01", t = "2026-12-31") =>
    (await rows(ops, `select work_date::text d, kind k, code c, name nm, score::float s, units::float u from public.workforce_loading_scores($1, $2) order by d, k, c, nm`, [f, t])).map((r) => [r.d, r.k, r.c, r.nm, r.s, r.u]);
  let n = (await sent()).length;
  // กำลังโหลด (ยังไม่จบ) = ไม่ส่ง
  await ops.exec(`insert into public.loading_jobs (id, job_name, load_type, vehicle_type, load_company, team_members, load_start_at, load_by)
    values ('${uuid(11)}', 'RDC หาดใหญ่ คันที่ 1', 'เรียงมือ', '40ft ', 'PCG', '{"0001234 สมชาย ใจดี","ก้อย "," ก้อย",""}', '2026-12-05 10:00+07', '${uuid(1)}')`);
  assert.equal((await sent()).length, n);
  await ops.exec(`update public.loading_jobs set load_end_at = '2026-12-05 12:00+07' where id = '${uuid(11)}'`);
  assert.equal((await sent()).length, ++n);
  const b = (await sent()).at(-1).body;
  assert.deepEqual([b.p_from, b.p_to], ["2026-12-05", "2026-12-05"], "ส่งเฉพาะวันที่ถูกกระทบ");
  assert.ok(!/หาดใหญ่|40FT|เรียงมือ/i.test(JSON.stringify(b)), "ไม่ส่งรายละเอียดงาน");
  // 4 + 3 + โบนัส 1 = 8 · ชื่อซ้ำในตู้นับครั้งเดียว
  assert.deepEqual(await calc(), [["2026-12-05", "crew", "", "ก้อย", 8, 1], ["2026-12-05", "crew", "0001234", "สมชาย ใจดี", 8, 1], ["2026-12-05", "lead", "E32", "หัวหน้า หนึ่ง", 8, 1]]);
  // หัวหน้าร่วมโหลด 2 คน = คนละครึ่ง · แอดมินไม่นับ · ลูกทีมได้เต็มเหมือนเดิม
  await ops.exec(`insert into public.loading_job_leads values ('${uuid(11)}', '${uuid(2)}'), ('${uuid(11)}', '${uuid(3)}')`);
  // PPL ไม่นับลูกทีม · สายรัดไม่มีโบนัส · ยังไม่ตั้งคะแนน = 0 · เช้ามืดนับวันก่อน · จันทร์ 06:30 นับวันจันทร์ (7 ธ.ค. 2026)
  await ops.exec(`insert into public.loading_jobs (job_name, load_type, vehicle_type, load_company, team_members, load_start_at, load_end_at, load_by) values
    ('RDC หาดใหญ่ 2', 'เรียงมือ + สายรัด', '6 W', 'PPL ผลัดดึก', '{"PPL ผลัดดึก"}', '2026-12-06 05:00+07', '2026-12-06 07:00+07', '${uuid(1)}'),
    ('ลูกค้า', 'ยังไม่ตั้ง', null, 'PCG', '{"ก้อย"}', '2026-12-07 05:59+07', '2026-12-07 07:00+07', null),
    ('ลูกค้า', 'พาเลท ใช้เครื่องพัน', '6 W', 'pcg', '{"ก้อย"}', '2026-12-07 06:30+07', '2026-12-07 07:00+07', '${uuid(3)}'),
    ('ลูกค้า', 'เรียงมือ', '6 W', 'PCG', '{"ก้อย"}', '2026-11-30 10:00+07', '2026-11-30 11:00+07', '${uuid(1)}')`);
  assert.deepEqual(await calc(), [
    ["2026-12-05", "crew", "", "ก้อย", 8, 1], ["2026-12-05", "crew", "0001234", "สมชาย ใจดี", 8, 1],
    ["2026-12-05", "lead", "", "หัวหน้า สอง", 4, 0.5], ["2026-12-05", "lead", "E32", "หัวหน้า หนึ่ง", 9, 1.5],
    ["2026-12-06", "crew", "", "ก้อย", 0, 1], ["2026-12-07", "crew", "", "ก้อย", 6, 1],
  ]);
  const s = (await sent()).at(-1).body;
  assert.equal(s.p_from, "2026-12-01", "ก่อนวันเริ่มเชื่อมไม่ส่ง");
  // ปลายทางรับได้จริง
  const db = await base();
  await db.exec(`update public.profiles set employee_code = '1234' where id = '${U.emp5}'`);
  const recv = async ({ body: x }) => push(db, x.p_rows, { token: x.p_token, at: x.p_sent_at, from: x.p_from, to: x.p_to });
  assert.deepEqual(await recv({ body: s }), { rows: 6, unmatched: 2 });
  assert.deepEqual((await board(db, U.emp5)).crew.map((x) => [x.rank, x.name, x.score, x.units, x.me]), [[1, "ก้อย", 14, 3, false], [2, "สมชาย ใจดี", 8, 1, true]]);
  // ลบงาน = คะแนนหาย
  await ops.exec(`delete from public.loading_jobs where id = '${uuid(11)}'`);
  await recv((await sent()).at(-1));
  assert.deepEqual((await board(db, U.emp5)).crew.map((x) => [x.name, x.score]), [["ก้อย", 6]]);
  // แก้เกณฑ์คะแนน = ส่งทั้งช่วง
  n = (await sent()).length;
  await ops.exec(`update public.loading_scores set score = 9 where option_id = (select id from public.dropdown_options where label = '6 W')`);
  assert.equal((await sent()).length, n + 1);
  // ส่งไม่ได้ก็ยังบันทึกได้ · คนทั่วไปเรียกเองไม่ได้
  await ops.exec(`drop function net.http_post(text, jsonb, jsonb, int)`);
  await ops.exec(`insert into public.loading_jobs (id, load_start_at, load_end_at) values ('${uuid(20)}', '2026-12-08 10:00+07', '2026-12-08 11:00+07')`);
  assert.equal((await rows(ops, `select 1 from public.loading_jobs where id = '${uuid(20)}'`)).length, 1);
  for (const q of [`select * from public.workforce_loading_scores('2026-12-01', '2026-12-02')`, `select public.push_loading_scores_full()`]) await assert.rejects(as(ops, U.emp5, () => ops.query(q)), /permission denied/);
});
