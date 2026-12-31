// ทดสอบ HR ดูทะเบียน + รายงานใบเตือน (migration 0066) และตัวส่งฝั่ง Warehouse Ops — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { SUPABASE_STUB, U, WH5, WH32, setup, as, rows } from "./helpers.mjs";

const TOKEN = "t".repeat(64);
const HR = "00000000-0000-0000-0000-0000000000a1";
const MGR = "00000000-0000-0000-0000-0000000000a2";
const SHOP_HR = "00000000-0000-0000-0000-0000000000a3";
const SHOP_EMP = "00000000-0000-0000-0000-0000000000a4";
const WH5S = "10000000-0000-0000-0000-0000000000a5";
const id = (n) => `92000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const rec = (n, code, o = {}) => ({ id: id(n), code, name: `ชื่อในใบ ${n}`, letter_no: 1100 + n, level: "verbal", level_no: 1, topic: "RU-GE3 สูบบุหรี่ (ตัวอย่าง)", hr_code: "5.1.1.5", hr_detail: "ห้ามสูบบุหรี่ (ตัวอย่าง)", incident_date: "2027-01-04", issued_on: "2027-01-05", acked_at: null, ...o });
let clock = Date.now() - 3_600_000;
const push = (db, list, { token = TOKEN, at = new Date((clock += 1000)).toISOString(), uid = null } = {}) =>
  as(db, uid, async () => (await rows(db, `select public.ops_push_warning_report($1, $2, $3::jsonb) as r`, [token, at, JSON.stringify(list)]))[0].r);
const report = (db, uid, from = "2027-01-01", to = "2027-12-31") => as(db, uid, async () => (await rows(db, `select public.warning_report($1, $2) as r`, [from, to]))[0].r);
const seen = (db, uid) => as(db, uid, async () => (await rows(db, `select employee_code from public.profiles order by 1`)).map((r) => r.employee_code));

async function base() {
  const db = await setup();
  await db.query(`insert into app_private.integration_tokens (name, token_hash) values ('warehouse_ops_push', $1)`, [crypto.createHash("sha256").update(TOKEN).digest("hex")]);
  await db.exec(`
    insert into public.units (code, name, modules) values ('SHOPX', 'หน้าร้านทดสอบ', '{}');
    insert into public.warehouses (id, code, name, unit_id) values ('${WH5S}', 'WH5X', 'หน้าร้าน', (select id from public.units where code = 'SHOPX'));`);
  for (const [uid, code, role, wh] of [[HR, "HR1", "employee", WH5], [MGR, "M1", "dept_manager", WH5], [SHOP_HR, "HR2", "employee", WH5S], [SHOP_EMP, "SH1", "employee", WH5S]]) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [uid, `${code}@wha.local`]);
    await db.query(`insert into public.profiles (id, employee_code, first_name_th, role, warehouse_id) values ($1, $2, $3, $4, $5)`, [uid, code, `ชื่อ ${code}`, role, wh]);
  }
  for (const uid of [HR, SHOP_HR]) await as(db, U.super, () => db.query(`select public.set_hr_access($1, true, true)`, [uid]));
  return db;
}

test("ทะเบียน: HR เห็นทุกคลังในหน่วยงานตัวเอง ไม่ข้ามหน่วยงาน · ถอนสิทธิ์/ลาออกแล้วเห็นแค่ตัวเอง", async () => {
  const db = await base();
  const wha = await seen(db, HR);
  for (const c of ["E5", "E32", "A32", "M1", "HR1"]) assert.ok(wha.includes(c), c);
  for (const c of ["SH1", "HR2"]) assert.ok(!wha.includes(c), c);
  assert.deepEqual(await seen(db, SHOP_HR), ["HR2", "SH1"]);
  assert.deepEqual(await seen(db, U.emp5), ["E5"], "พนักงานทั่วไปเหมือนเดิม");
  assert.ok(!(await seen(db, U.sup5)).includes("E32"), "หัวหน้าเหมือนเดิม");
  await as(db, U.super, () => db.query(`select public.set_hr_access($1, false, false)`, [HR]));
  assert.deepEqual(await seen(db, HR), ["HR1"]);
  await db.exec(`update public.profiles set status = 'resigned' where id = '${SHOP_HR}'`);
  assert.ok(!(await seen(db, SHOP_HR)).includes("SH1"));
});

test("ทะเบียน: HR แก้ข้อมูลคนอื่น ทักษะ หรือรูปไม่ได้ · เห็นทักษะและรูปได้", async () => {
  const db = await base();
  const skill = (await rows(db, `insert into public.skills (position, name) values ('ทดสอบ', 'ทักษะทดสอบ') returning id`))[0].id;
  await db.query(`insert into public.employee_skills (user_id, skill_id) values ($1, $2)`, [U.emp32, skill]);
  await as(db, HR, async () => {
    await db.query(`update public.profiles set nickname = 'แก้' where id = $1`, [U.emp32]).catch(() => {});
    await db.query(`delete from public.employee_skills where user_id = $1`, [U.emp32]).catch(() => {});
    assert.equal((await rows(db, `select 1 from public.employee_skills where user_id = $1`, [U.emp32])).length, 1);
    const can = async (fn, who) => (await rows(db, `select public.${fn}($1) as ok`, [who]))[0].ok;
    assert.deepEqual([await can("can_see_photo", U.emp32), await can("can_edit_photo", U.emp32), await can("can_see_photo", SHOP_EMP)], [true, false, false]);
  });
  await assert.rejects(as(db, HR, () => db.query(`select public.set_employee_skills($1, '{}')`, [U.emp32])));
  assert.equal((await rows(db, `select nickname from public.profiles where id = $1`, [U.emp32]))[0].nickname, null);
  assert.equal(await as(db, U.emp5, async () => (await rows(db, `select public.can_see_photo($1) as ok`, [U.emp32]))[0].ok), false);
});

test("รายงานใบเตือน: เห็นเฉพาะ HR และผู้ดูแลระบบสูงสุด · อ่านตารางตรงไม่ได้", async () => {
  const db = await base();
  assert.equal((await report(db, HR)).synced_at, null, "ยังไม่เคยได้รับข้อมูล");
  await push(db, [rec(1, "E5"), rec(2, "E32")]);
  for (const uid of [U.emp5, U.sup5, U.admin5, U.exec, MGR]) await assert.rejects(report(db, uid), /เฉพาะผู้ใช้สิทธิ์ HR/);
  await assert.rejects(report(db, null), /permission denied/);
  for (const uid of [HR, U.super]) {
    assert.equal((await report(db, uid)).rows.length, 2);
    await assert.rejects(as(db, uid, () => db.query(`select * from public.ops_warning_report`)), /permission denied/);
  }
  assert.ok((await report(db, HR)).synced_at);
});

test("รายงานใบเตือน: คลังจากทะเบียน · ศูนย์นำหน้า · ไม่พบรหัสยังนับ · ไม่ข้ามหน่วยงาน · ช่วงวันที่", async () => {
  const db = await base();
  await db.exec(`update public.profiles set employee_code = '0001234' where id = '${U.emp5}'`);
  assert.deepEqual(await push(db, [rec(1, "1234"), rec(2, "E32", { issued_on: "2027-02-01", topic: null }), rec(3, "9999"), rec(4, null), rec(5, "SH1")]), { rows: 5, unmatched: 2 });
  const r = (await report(db, HR)).rows;
  assert.deepEqual(r.map((x) => [x.letter_no, x.warehouse_id, x.employee_code]), [[1102, WH32, "E32"], [1104, null, null], [1103, null, "9999"], [1101, WH5, "0001234"]]);
  assert.deepEqual([r[0].topic, r[1].name, r[3].name], ["ห้ามสูบบุหรี่ (ตัวอย่าง)", "ชื่อในใบ 4", "ชื่อ E5"]);
  assert.deepEqual((await report(db, SHOP_HR)).rows.map((x) => x.letter_no), [1105]);
  assert.equal((await report(db, U.super)).rows.length, 5);
  assert.deepEqual((await report(db, HR, "2027-02-01", "2027-02-28")).rows.map((x) => x.letter_no), [1102]);
  await assert.rejects(report(db, HR, "2027-03-01", "2027-02-01"), /ช่วงวันที่/);
  await db.exec(`update public.profiles set status = 'resigned' where id = '${U.emp32}'`);
  assert.equal((await report(db, HR)).rows[0].resigned, true, "ลาออกแล้วยังอยู่ในรายงาน");
});

test("รับข้อมูล: ต้องมีรหัสลับ · ส่งซ้ำไม่ซ้ำแถว · ยกเลิกแล้วหาย · ชุดเก่าไม่ทับ · ไม่กระทบใบเตือนฝั่งพนักงาน", async () => {
  const db = await base();
  for (const token of [null, "", "x".repeat(64)]) await assert.rejects(push(db, [rec(1, "E5")], { token }), /ไม่มีสิทธิ์ส่งข้อมูล/);
  await assert.rejects(push(db, [rec(1, "E5")], { uid: U.super }), /permission denied/);
  await assert.rejects(push(db, { a: 1 }), /รูปแบบข้อมูล/);
  await push(db, [rec(1, "E5"), rec(2, "E5")]);
  const old = new Date((clock += 1000)).toISOString();
  await push(db, [rec(1, "E5", { acked_at: "2027-01-06T03:00:00Z" })]);
  assert.deepEqual(await push(db, [rec(1, "E5"), rec(2, "E5")], { at: old }), { stale: true });
  const r = (await report(db, HR)).rows;
  assert.equal(r.length, 1);
  assert.ok(r[0].acked_at);
  assert.equal((await rows(db, `select 1 from public.ops_warnings`)).length + (await rows(db, `select 1 from public.notifications where kind = 'warning'`)).length, 0);
});

test("ตัวส่งฝั่ง Warehouse Ops: ออก/เซ็น/ยกเลิก ส่งทันที · ไม่ส่งข้อเท็จจริง คนออกใบ ลายเซ็น · ส่งไม่ได้ก็ยังออกใบเตือนได้", async () => {
  const ops = new PGlite();
  await ops.exec(SUPABASE_STUB);
  await ops.exec(`
    create schema net; create schema cron;
    create table net.sent (n serial, url text, body jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into net.sent (url, body) values (url, body); select 1::bigint $$;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job values (a, b, c) on conflict (jobname) do update set schedule = b; select 1::bigint $$;
    create table public.employee_mistakes (id uuid primary key);
    create table public.workforce_link (id int primary key);
    create function public.workforce_send(p_fn text, p_body jsonb) returns void language sql security definer as
      $$ select net.http_post('https://x.test/rest/v1/rpc/' || p_fn, p_body || jsonb_build_object('p_token', '${TOKEN}', 'p_sent_at', clock_timestamp()), '{}', 1) $$;
    create table public.warning_letters (id uuid primary key, letter_no int, employee_code text, employee_name text, level text, level_no smallint, hr_code text, hr_detail text,
      rule_label text, fact text, points numeric, incident_date date, issued_on date, issued_by_name text, status text default 'issued', acked_at timestamptz, sig_path text);`);
  const sql = fs.readFileSync(new URL("../integrations/warehouse-ops/03_push_warning_report.sql", import.meta.url), "utf8");
  const wrong = new PGlite();
  await assert.rejects(wrong.exec(sql), /เปิดผิดโปรเจกต์/);
  assert.doesNotMatch(sql, /\bdrop\b/i, "Supabase จะขึ้นกล่องเตือนขวางการรัน");
  await ops.exec(sql);
  await ops.exec(sql); // รันซ้ำได้
  const last = async () => (await rows(ops, `select url, body from net.sent order by n desc limit 1`))[0];
  const add = (n, code, on = "current_date") => ops.exec(`insert into public.warning_letters values ('${id(n)}', ${1100 + n}, ${code ? `'${code}'` : "null"}, 'ชื่อ ${n}', 'written', 2, '5.1', 'ระเบียบ', 'กฎคลัง', 'ลับ: ข้อเท็จจริง', 50, ${on}, ${on}, 'ลับ: หัวหน้าเอ', 'issued', null, null)`);
  await add(1, "E5");
  await add(2, null);
  await add(3, "E32", "current_date - 800");
  const s = await last();
  assert.equal(s.url, "https://x.test/rest/v1/rpc/ops_push_warning_report");
  assert.deepEqual(s.body.p_rows.map((r) => r.letter_no).sort(), [1101, 1102], "เกิน 2 ปีไม่ส่ง · ไม่มีรหัสก็ส่ง");
  assert.ok(!/ลับ|fact|sig|issued_by|points/.test(JSON.stringify(s.body)));
  // ข้อมูลที่ส่งจริง ต้องเข้าฝั่งรับได้พอดี
  const db = await base();
  const recv = ({ body: b }) => push(db, b.p_rows, { token: b.p_token, at: b.p_sent_at });
  assert.deepEqual(await recv(s), { rows: 2, unmatched: 1 });
  await ops.exec(`update public.warning_letters set status = 'cancelled' where id = '${id(2)}'`);
  assert.deepEqual(await recv(await last()), { rows: 1, unmatched: 0 });
  await ops.exec(`drop function public.workforce_send(text, jsonb)`);
  await add(4, "E5");
  assert.equal((await rows(ops, `select 1 from public.warning_letters where id = '${id(4)}'`)).length, 1);
  await assert.rejects(as(ops, U.emp5, () => ops.query(`select public.push_warning_report_to_workforce()`)), /permission denied/);
});

test("ย้อนกลับ 0066 ได้ และรันใหม่ได้", async () => {
  const db = await base();
  const run = (f) => db.exec(fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
  await db.exec(`create table if not exists app_private.migrations (name text primary key)`);
  await run("scripts/rollback/0066_hr_register_warnings_down.sql");
  assert.deepEqual(await seen(db, HR), ["HR1"]);
  await run("supabase/migrations/0066_hr_register_warnings.sql");
  assert.ok((await seen(db, HR)).includes("E32"));
});
