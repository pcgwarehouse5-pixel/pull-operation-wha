// ทดสอบการทำงานผิดพลาด (migration 0057 + ตัวส่งฝั่ง Warehouse Ops) — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { U, WH5, SUPABASE_STUB, setup, as, rows } from "./helpers.mjs";

const TOKEN = "t".repeat(64);
const id = (n) => `90000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const rec = (n, code, cause = "จำนวนผิด", date = "2026-12-05", queue_no = "Q1") => ({ id: id(n), code, incident_date: date, queue_no, cause });

async function base() {
  const db = await setup();
  await db.query(`insert into app_private.integration_tokens (name, token_hash) values ('warehouse_ops_push', $1)`, [crypto.createHash("sha256").update(TOKEN).digest("hex")]);
  return db;
}
let clock = Date.now() - 3_600_000;
const push = (db, list, { token = TOKEN, at = new Date((clock += 1000)).toISOString(), from = "2026-12-01", uid = null } = {}) =>
  as(db, uid, async () => (await rows(db, `select public.ops_push_mistakes($1, $2, $3, $4::jsonb) as r`, [token, at, from, JSON.stringify(list)]))[0].r);
const mine = (db, uid) => as(db, uid, () => rows(db, `select id, cause, acked_at from public.ops_mistakes order by id`));
const inbox = (db, uid) => rows(db, `select title, body, link from public.notifications where user_id = $1 and kind = 'mistake' order by id`, [uid]);
const ack = (db, uid, ids) => as(db, uid, async () => (await rows(db, `select public.ack_my_mistakes($1::uuid[]) as n`, [ids]))[0].n);
const rank = (db, uid, m = "2026-12-01") => as(db, uid, async () => (await rows(db, `select public.mistake_ranking($1) as r`, [m]))[0].r);

test("ความผิดพลาด: เห็นเฉพาะของตัวเอง · แจ้งเตือนไทย+พม่า · ส่งซ้ำไม่แจ้งซ้ำ · รหัสมีศูนย์นำหน้าก็เจอ", async () => {
  const db = await base();
  await db.exec(`update public.profiles set employee_code = '0001234' where id = '${U.emp5}'`);
  const list = [rec(1, "1234"), rec(2, "E32", "หยิบสินค้าผิด SKU"), rec(3, "9999"), rec(4, null)];
  assert.deepEqual(await push(db, list), { rows: 4, changed: 4, removed: 0, unmatched: 2 });
  assert.deepEqual(await push(db, list), { rows: 4, changed: 0, removed: 0, unmatched: 2 });
  assert.deepEqual((await mine(db, U.emp5)).map((r) => r.id), [id(1)]);
  assert.deepEqual((await mine(db, U.emp32)).map((r) => r.id), [id(2)]);
  for (const uid of [U.sup5, U.admin5, U.super]) assert.equal((await mine(db, uid)).length, 0, "หัวหน้า/แอดมินไม่เห็นรายการของคนอื่นในแอปนี้");
  const n = await inbox(db, U.emp5);
  assert.equal(n.length, 1);
  assert.equal(n[0].link, "/mistakes");
  assert.match(n[0].body, /^จำนวนผิด \/ .*[က-႟].* · 5 ธ\.ค\.$/);
  assert.equal((await inbox(db, U.sup5)).length, 0);
});

test("ความผิดพลาด: รับทราบได้เฉพาะของตัวเอง · แก้เนื้อหา = รับทราบใหม่ · ย้ายคน/ลบ = หายจากคนเดิม", async () => {
  const db = await base();
  await push(db, [rec(1, "E5"), rec(2, "E32")]);
  assert.equal(await ack(db, U.emp5, [id(1), id(2)]), 1);
  assert.equal(await ack(db, U.emp5, [id(1)]), 0);
  assert.equal((await mine(db, U.emp32))[0].acked_at, null, "กดแทนคนอื่นไม่ได้");
  await push(db, [rec(1, "E5"), rec(2, "E32")]);
  assert.ok((await mine(db, U.emp5))[0].acked_at, "ส่งทวนไม่ล้างการรับทราบ");
  await push(db, [rec(1, "E5", "MFG / Lot ผิด"), rec(2, "E32")]);
  assert.equal((await mine(db, U.emp5))[0].acked_at, null);
  assert.match((await inbox(db, U.emp5))[0].body, /MFG/);
  assert.equal((await inbox(db, U.emp5)).length, 1, "แจ้งเตือนเก่าไม่ค้าง");
  await push(db, [rec(1, "E32", "MFG / Lot ผิด")]); // ย้ายรายการ 1 ไปคนอื่น + ลบรายการ 2
  assert.equal((await mine(db, U.emp5)).length, 0);
  assert.equal((await inbox(db, U.emp5)).length, 0);
  assert.deepEqual((await mine(db, U.emp32)).map((r) => r.id), [id(1)]);
  // รายการก่อนช่วงที่ส่งมา ไม่ถูกลบ
  await push(db, [], { from: "2026-12-20" });
  assert.equal((await mine(db, U.emp32)).length, 1);
});

test("ความผิดพลาด: ต้องมีรหัสลับ · ชุดเก่ามาช้าไม่ทับชุดใหม่ · แก้ตาราง/ปลอมข้อมูลไม่ได้", async () => {
  const db = await base();
  for (const token of [null, "", "x".repeat(64)]) await assert.rejects(push(db, [rec(1, "E5")], { token }), /ไม่มีสิทธิ์ส่งข้อมูล/);
  await assert.rejects(push(db, [rec(1, "E5")], { uid: U.super }), /permission denied/);
  await assert.rejects(push(db, { a: 1 }), /รูปแบบข้อมูล/);
  await assert.rejects(push(db, [], { at: new Date(Date.now() + 3_600_000).toISOString() }), /รูปแบบข้อมูล/);
  const old = new Date((clock += 1000)).toISOString();
  await push(db, [rec(1, "E5"), rec(2, "E5")]);
  assert.deepEqual(await push(db, [rec(1, "E5")], { at: old }), { stale: true });
  assert.equal((await mine(db, U.emp5)).length, 2);
  for (const uid of [U.emp5, U.super]) {
    await assert.rejects(as(db, uid, () => db.query(`update public.ops_mistakes set acked_at = now()`)), /permission denied/);
    await assert.rejects(as(db, uid, () => db.query(`delete from public.ops_mistakes`)), /permission denied/);
    await assert.rejects(as(db, uid, () => db.query(`select employee_code from public.ops_mistakes`)), /permission denied/);
  }
  await assert.rejects(as(db, null, () => db.query(`select id from public.ops_mistakes`)), /permission denied/);
  await assert.rejects(ack(db, null, [id(1)]), /permission denied/);
  await assert.rejects(rank(db, null), /permission denied/);
});

test("ความผิดพลาด: สาเหตุใหม่เพิ่มในตัวเลือกให้ใส่คำแปล และไม่ทับคำแปลที่แก้แล้ว", async () => {
  const db = await base();
  await db.exec(`update public.dropdown_options set extra = '{"my":"ပြင်ပြီး"}' where category = 'mistake_cause' and value = 'จำนวนผิด'`);
  await push(db, [rec(1, "E5"), rec(2, "E5", "สาเหตุใหม่")]);
  const o = await rows(db, `select value, extra ->> 'my' as my from public.dropdown_options where category = 'mistake_cause' and value in ('จำนวนผิด', 'สาเหตุใหม่') order by value`);
  assert.deepEqual(o, [{ value: "จำนวนผิด", my: "ပြင်ပြီး" }, { value: "สาเหตุใหม่", my: null }]);
});

test("อันดับ: แยกตามตำแหน่ง ครั้งเท่ากัน = อันดับเดียวกัน ไม่มีชื่อ · อันดับตัวเอง/ไม่ติดอันดับ · ตำแหน่งคนน้อยไม่แสดง", async () => {
  const db = await base();
  const extra = [];
  for (let i = 1; i <= 6; i++) {
    const uid = `00000000-0000-0000-0000-0000000001${String(i).padStart(2, "0")}`;
    extra.push(uid);
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [uid, `r${i}@wha.local`]);
    await db.query(`insert into public.profiles (id, employee_code, first_name_th, role, warehouse_id, position) values ($1, $2, $3, 'employee', $4, 'RT')`, [uid, `R${i}`, `ลับ${i}`, WH5]);
  }
  await db.exec(`update public.profiles set position = 'CT' where id in ('${U.emp5}', '${U.sup5}')`);
  let n = 0;
  const times = (code, k, date) => Array.from({ length: k }, () => rec(++n, code, "จำนวนผิด", date));
  // R1 = 5, R2 = 3, R3 = 3, R4 = 2, R5 = 1, R6 = 0 (ธ.ค.) · R6 มี 9 ครั้งใน ม.ค. · E5 = 1
  await push(db, [...times("R1", 5), ...times("R2", 3), ...times("R3", 3), ...times("R4", 2), ...times("R5", 1), ...times("R6", 9, "2027-01-01"), ...times("E5", 1, "2026-12-31")]);
  const r = await rank(db, extra[3]);
  assert.deepEqual(r.positions, [{ position: "RT", people: 6, ranks: [{ rank: 1, times: 5, persons: 1 }, { rank: 2, times: 3, persons: 2 }, { rank: 3, times: 2, persons: 1 }] }], "ตำแหน่ง CT มี 2 คน ไม่แสดง");
  assert.deepEqual(r.me, { position: "RT", times: 2, rank: 3, total: 4 });
  assert.ok(!/ลับ|R1|0000/.test(JSON.stringify(r)), "ไม่มีชื่อ รหัส หรือ id");
  assert.deepEqual((await rank(db, extra[4])).me, { position: "RT", times: 1, rank: 4, total: 4 });
  assert.deepEqual((await rank(db, extra[5])).me, { position: "RT", times: 0, rank: null, total: 4 }, "ไม่ติดอันดับ");
  assert.deepEqual((await rank(db, extra[5], "2027-01-15")).me, { position: "RT", times: 9, rank: 1, total: 1 });
  assert.deepEqual((await rank(db, U.emp5)).me, { position: "CT", times: 1, rank: 1, total: 1 });
  assert.equal((await rank(db, U.super)).me, null);
  await db.exec(`update public.profiles set status = 'resigned' where id = '${extra[0]}'`);
  assert.deepEqual((await rank(db, extra[3])).me, { position: "RT", times: 2, rank: 2, total: 3 }, "คนลาออกไม่นับ");
});

test("ตัวส่งฝั่ง Warehouse Ops: บันทึก/แก้/ลบ ส่งทันที ไม่ส่งคนลง/รายละเอียด/ชื่อ · ส่งไม่ได้ก็ยังบันทึกได้ · ปลายทางรับได้จริง", async () => {
  const ops = new PGlite();
  await ops.exec(SUPABASE_STUB);
  await ops.exec(`
    create schema net; create schema cron;
    create table net.sent (n serial, url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into net.sent (url, body, headers) values (url, body, headers) returning n::bigint $$;
    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job values (a, b, c) on conflict (jobname) do update set schedule = b; select 1::bigint $$;
    create table public.profiles (id uuid primary key, employee_code text);
    create table public.dropdown_options (category_key text, label text, meta jsonb default '{}');
    create table public.employee_mistakes (id uuid primary key, incident_date date, queue_no text, cause text, details text, employee_name text, checker_profile_id uuid);
    insert into public.profiles values ('${U.emp32}', 'E32');
    insert into public.dropdown_options values ('employee_name', 'E5 สมมติ ห้า', '{"employee_code":"E5"}');
    insert into public.employee_mistakes values ('${id(9)}', '2026-11-30', null, 'จำนวนผิด', null, 'E5 สมมติ ห้า', null);
  `);
  const sql = fs
    .readFileSync(new URL("../integrations/warehouse-ops/01_push_mistakes.sql", import.meta.url), "utf8")
    .replace(/create extension[^;]*;/g, "")
    .replaceAll("__BASE_URL__", "https://x.test").replaceAll("__API_KEY__", "pub").replaceAll("__TOKEN__", TOKEN).replaceAll("__SINCE__", "2026-12-01");
  await ops.exec(sql);
  await ops.exec(sql); // รันซ้ำได้
  const last = async () => (await rows(ops, `select url, body, headers from net.sent order by n desc limit 1`))[0];
  await ops.exec(`insert into public.employee_mistakes values
    ('${id(1)}', '2026-12-05', 'Q7', 'จำนวนผิด', 'ลับ: หัวหน้าเอเป็นคนแจ้ง', 'E5 สมมติ ห้า', null),
    ('${id(2)}', '2026-12-06', null, 'อื่นๆ', null, 'ชื่อคุมรับ', '${U.emp32}'),
    ('${id(3)}', '2026-12-06', null, 'อื่นๆ', null, '0009999 ชื่อเก่า', null)`);
  const s = await last();
  assert.equal(s.url, "https://x.test/rest/v1/rpc/ops_push_mistakes");
  assert.equal(s.headers.apikey, "pub");
  assert.deepEqual(s.body.p_rows.map((r) => [r.id, r.code]), [[id(1), "E5"], [id(2), "E32"], [id(3), "0009999"]], "รายการก่อน 1 ธ.ค. ไม่ส่ง");
  assert.ok(!/ลับ|สมมติ|ชื่อ/.test(JSON.stringify(s.body)));
  const db = await base();
  const recv = async ({ body: b }) => push(db, b.p_rows, { token: b.p_token, at: b.p_sent_at, from: b.p_from });
  assert.deepEqual(await recv(s), { rows: 3, changed: 3, removed: 0, unmatched: 1 });
  await ops.exec(`delete from public.employee_mistakes where id = '${id(1)}'`);
  assert.deepEqual(await recv(await last()), { rows: 2, changed: 0, removed: 1, unmatched: 1 });
  assert.equal((await mine(db, U.emp5)).length, 0);
  await ops.exec(`drop function net.http_post(text, jsonb, jsonb, int); insert into public.employee_mistakes values ('${id(5)}', '2026-12-07', null, 'อื่นๆ', null, 'x', null)`);
  assert.equal((await rows(ops, `select 1 from public.employee_mistakes where id = '${id(5)}'`)).length, 1);
  await assert.rejects(as(ops, U.emp5, () => ops.query(`select * from public.workforce_link`)), /permission denied/);
  await assert.rejects(as(ops, U.emp5, () => ops.query(`select public.push_mistakes_to_workforce()`)), /permission denied/);
});
