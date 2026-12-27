// ทดสอบใบเตือน (migration 0063) — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { U, setup, as, rows } from "./helpers.mjs";

const TOKEN = "t".repeat(64);
const id = (n) => `91000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const rec = (n, code, acked_at = null) => ({ id: id(n), code, issued_on: "2026-12-05", acked_at });
let clock = Date.now() - 3_600_000;
const push = (db, list, { token = TOKEN, at = new Date((clock += 1000)).toISOString(), uid = null } = {}) =>
  as(db, uid, async () => (await rows(db, `select public.ops_push_warnings($1, $2, $3::jsonb) as r`, [token, at, JSON.stringify(list)]))[0].r);
const mine = (db, uid) => as(db, uid, () => rows(db, `select id, acked_at from public.ops_warnings order by id`));
const inbox = (db, uid) => rows(db, `select title, body, link from public.notifications where user_id = $1 and kind = 'warning'`, [uid]);
async function base() {
  const db = await setup();
  await db.query(`insert into app_private.integration_tokens (name, token_hash) values ('warehouse_ops_push', $1)`, [crypto.createHash("sha256").update(TOKEN).digest("hex")]);
  return db;
}

test("ใบเตือน: เห็นเฉพาะของตัวเอง · แจ้งเตือนครั้งเดียว ไม่บอกเนื้อหา · รหัสมีศูนย์นำหน้าก็เจอ", async () => {
  const db = await base();
  await db.exec(`update public.profiles set employee_code = '0001234' where id = '${U.emp5}'`);
  assert.deepEqual(await push(db, [rec(1, "1234"), rec(2, "E32"), rec(3, "9999")]), { rows: 3, unmatched: 1 });
  await push(db, [rec(1, "1234"), rec(2, "E32"), rec(3, "9999")]);
  assert.deepEqual((await mine(db, U.emp5)).map((r) => r.id), [id(1)]);
  for (const uid of [U.sup5, U.admin5, U.super]) assert.equal((await mine(db, uid)).length, 0, "หัวหน้า/แอดมินไม่เห็นของคนอื่นในแอปนี้");
  const n = await inbox(db, U.emp5);
  assert.equal(n.length, 1);
  assert.equal(n[0].link, "/mistakes");
  assert.equal((await inbox(db, U.sup5)).length, 0);
});

test("ใบเตือน: เซ็นแล้ว/ยกเลิก = กระดิ่งหาย · ชุดเก่ามาช้าไม่ทับชุดใหม่", async () => {
  const db = await base();
  await push(db, [rec(1, "E5"), rec(2, "E5")]);
  const old = new Date((clock += 1000)).toISOString();
  await push(db, [rec(1, "E5", "2026-12-06T03:00:00Z")]);
  const left = await mine(db, U.emp5);
  assert.equal(left.length, 1);
  assert.ok(left[0].acked_at);
  assert.equal((await inbox(db, U.emp5)).length, 0);
  assert.deepEqual(await push(db, [rec(1, "E5")], { at: old }), { stale: true });
  assert.ok((await mine(db, U.emp5))[0].acked_at);
});

test("ใบเตือน: ต้องมีรหัสลับ · แก้ตารางเองไม่ได้", async () => {
  const db = await base();
  for (const token of [null, "", "x".repeat(64)]) await assert.rejects(push(db, [rec(1, "E5")], { token }), /ไม่มีสิทธิ์ส่งข้อมูล/);
  await assert.rejects(push(db, [rec(1, "E5")], { uid: U.super }), /permission denied/);
  await assert.rejects(push(db, { a: 1 }), /รูปแบบข้อมูล/);
  await push(db, [rec(1, "E5")]);
  for (const uid of [U.emp5, U.super]) {
    await assert.rejects(as(db, uid, () => db.query(`update public.ops_warnings set acked_at = now()`)), /permission denied/);
    await assert.rejects(as(db, uid, () => db.query(`delete from public.ops_warnings`)), /permission denied/);
    await assert.rejects(as(db, uid, () => db.query(`select employee_code from public.ops_warnings`)), /permission denied/);
  }
  await assert.rejects(as(db, null, () => db.query(`select id from public.ops_warnings`)), /permission denied/);
});
