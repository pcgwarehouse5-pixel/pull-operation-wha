// ทดสอบเวลาไปทำงาน Ecom ของคุมรับ-คุมจ่าย (0062) บน Postgres จำลอง — ข้อมูลสมมติทั้งหมด
import { test } from "node:test";
import assert from "node:assert/strict";
import { U, setup, as, rows } from "./helpers.mjs";

const TOKEN = "t".repeat(40);
const bkk = (n = 0) => new Date(Date.now() + 7 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const Y = bkk(-1); // เมื่อวาน (เจ้าตัวแก้ได้)
const OLD = bkk(-5);

async function world() {
  const db = await setup();
  await db.exec(`
    create schema if not exists extensions;
    create or replace function extensions.digest(t text, a text) returns bytea language sql immutable as $$ select sha256(convert_to(t, 'UTF8')) $$;
    insert into app_private.integration_tokens (name, token_hash) values ('warehouse_ops', encode(extensions.digest('${TOKEN}', 'sha256'), 'hex'))
      on conflict (name) do update set token_hash = excluded.token_hash;
    update public.profiles set position = 'Checker Receive' where id in ('${U.emp5}', '${U.emp32}');
    update public.profiles set position = 'Checker Dispatch' where id = '${U.sup5}';
  `);
  return db;
}
const punches = (db, user, date, inAt, outAt) =>
  db.query(`insert into public.attendance_punches (user_id, kind, punched_at, work_date) select $1::uuid, k, t::timestamptz, $2::date from (values ('in', $3), ('out', $4)) v(k, t) where t is not null`, [user, date, inAt, outAt]);
const save = (db, uid, date, ranges, user = null) =>
  as(db, uid, async () => (await rows(db, `select public.set_ecom_worktimes($1, $2::jsonb, $3) as n`, [date, JSON.stringify(ranges.map(([from, to]) => ({ from, to }))), user]))[0].n);
const saved = (db, user) =>
  rows(db, `select to_char(start_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI') s, to_char(end_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI') e from public.ecom_worktimes where user_id = $1 order by start_at`, [user]).then((r) => r.map((x) => [x.s, x.e]));
const feed = (db, token = TOKEN, codes = ["E5", "S5"], from = Y, to = Y) =>
  as(db, null, () => rows(db, `select employee_code, work_date::text d, start_at, end_at from public.ops_ecom_feed($1, $2, $3, $4)`, [token, codes, from, to]));

test("กะเช้า: บันทึก แก้ ยกเลิกได้ · กดซ้ำไม่สร้างประวัติซ้ำ", async () => {
  const db = await world();
  await punches(db, U.emp5, Y, `${Y} 07:55:40+07`, `${Y} 17:05+07`);
  assert.equal(await save(db, U.emp5, Y, [["13:00", "15:00"], ["16:00", "16:30"]]), 2);
  assert.deepEqual(await saved(db, U.emp5), [[`${Y} 13:00`, `${Y} 15:00`], [`${Y} 16:00`, `${Y} 16:30`]]);
  const logs = async () => (await rows(db, `select count(*)::int n from public.audit_logs where table_name = 'ecom_worktimes'`))[0].n;
  assert.equal(await logs(), 2);
  await save(db, U.emp5, Y, [["13:00", "15:00"], ["16:00", "16:30"]]);
  assert.equal(await logs(), 2);
  await save(db, U.emp5, Y, [["13:00", "14:30"]]); // แก้เวลาจบของช่วงเดิม
  assert.deepEqual(await saved(db, U.emp5), [[`${Y} 13:00`, `${Y} 14:30`]]);
  await save(db, U.emp5, Y, [["07:55", "09:00"]]); // เริ่มในนาทีเดียวกับที่กดเข้า
  assert.deepEqual(await saved(db, U.emp5), [[`${Y} 07:55`, `${Y} 09:00`]]);
  assert.equal(await save(db, U.emp5, Y, []), 0);
  assert.deepEqual(await saved(db, U.emp5), []);
});

test("กะดึก: ข้ามเที่ยงคืนถูกวัน", async () => {
  const db = await world();
  const D = bkk(-2);
  await punches(db, U.emp5, D, `${D} 19:50+07`, `${Y} 05:10+07`);
  await save(db, U.sup5, D, [["23:00", "01:30"], ["02:00", "03:00"]], U.emp5);
  assert.deepEqual(await saved(db, U.emp5), [[`${D} 23:00`, `${Y} 01:30`], [`${Y} 02:00`, `${Y} 03:00`]]);
});

test("กันกรอกผิด: นอกเวลาทำงาน ทับกัน ไม่ครบ ยังไม่เข้างาน เกิน 4 ช่วง", async () => {
  const db = await world();
  await assert.rejects(save(db, U.emp5, Y, [["13:00", "15:00"]]), /ยังไม่มีเวลาเข้างาน/);
  await punches(db, U.emp5, Y, `${Y} 08:00+07`, `${Y} 17:00+07`);
  await assert.rejects(save(db, U.emp5, Y, [["16:00", "17:30"]]), /ระหว่างเวลาเข้างาน 08:00 ถึงเวลาออกงาน 17:00/);
  await assert.rejects(save(db, U.emp5, Y, [["07:00", "09:00"]]), /ระหว่างเวลาเข้างาน/);
  await assert.rejects(save(db, U.emp5, Y, [["15:00", "13:00"]]), /ระหว่างเวลาเข้างาน/);
  await assert.rejects(save(db, U.emp5, Y, [["13:00", "15:00"], ["14:00", "16:00"]]), /ทับกัน/);
  for (const bad of [["13:00", ""], ["", "13:00"], ["25:00", "26:00"], ["13:00", "13:00"]]) await assert.rejects(save(db, U.emp5, Y, [bad]), /ครบทั้งเริ่มและจบ/);
  await assert.rejects(save(db, U.emp5, Y, [1, 2, 3, 4, 5].map((h) => [`0${h}:00`, `0${h}:10`])), /ไม่เกิน 4 ช่วง/);
  assert.deepEqual(await saved(db, U.emp5), []);
});

test("สิทธิ์: เฉพาะคุมรับ-คุมจ่ายคลัง 5 ของตัวเอง · หัวหน้าแก้แทนย้อนหลังได้ · คลังอื่นไม่เห็น", async () => {
  const db = await world();
  for (const u of [U.emp5, U.emp32]) for (const d of [Y, OLD]) await punches(db, u, d, `${d} 08:00+07`, `${d} 17:00+07`);
  const R = [["13:00", "15:00"]];
  await assert.rejects(save(db, U.emp32, Y, R), /ตำแหน่งนี้ไม่ต้องบันทึก/);
  await assert.rejects(save(db, U.emp5, OLD, R), /แจ้งหัวหน้า/);
  await assert.rejects(save(db, U.emp5, bkk(1), R), /ไม่ได้แล้ว/);
  await assert.rejects(save(db, U.emp32, Y, R, U.emp5), /ไม่มีสิทธิ์/);
  await assert.rejects(save(db, U.admin32, Y, R, U.emp5), /ไม่มีสิทธิ์/);
  await assert.rejects(save(db, null, Y, R), /permission denied/);
  await save(db, U.sup5, OLD, R, U.emp5);
  await save(db, U.emp5, Y, R);
  const see = (uid) => as(db, uid, async () => (await rows(db, `select 1 from public.ecom_worktimes`)).length);
  assert.deepEqual([await see(U.emp5), await see(U.sup5), await see(U.exec), await see(U.emp32), await see(U.admin32)], [2, 2, 2, 0, 0]);
  await assert.rejects(as(db, U.emp5, () => db.query(`delete from public.ecom_worktimes`)), /permission denied/);
  await assert.rejects(see(null), /permission denied/);
  await db.query(`update public.profiles set position = 'RT' where id = $1`, [U.emp5]);
  await assert.rejects(save(db, U.emp5, Y, []), /ตำแหน่งนี้ไม่ต้องบันทึก/);
});

test("ท่อของ Warehouse Ops: ต้องมีรหัสลับ จำกัดจำนวน และได้เฉพาะช่วงเวลา", async () => {
  const db = await world();
  await punches(db, U.emp5, Y, `${Y} 08:00+07`, `${Y} 17:00+07`);
  await save(db, U.emp5, Y, [["13:00", "15:00"]]);
  const r = await feed(db);
  assert.equal(r.length, 1);
  assert.deepEqual(Object.keys(r[0]).sort(), ["d", "employee_code", "end_at", "start_at"]);
  assert.equal(new Date(r[0].end_at) - new Date(r[0].start_at), 2 * 3600_000);
  await assert.rejects(feed(db, "x".repeat(40)), /ไม่มีสิทธิ์/);
  await assert.rejects(feed(db, null), /ไม่มีสิทธิ์/);
  await assert.rejects(feed(db, TOKEN, []), /1–30/);
  await assert.rejects(feed(db, TOKEN, ["E5"], "2026-01-01", "2026-06-01"), /62 วัน/);
  await assert.rejects(as(db, U.emp5, () => db.query(`select * from public.ops_ecom_feed($1, array['E5'], $2, $2)`, [TOKEN, Y])), /permission denied/);
});
