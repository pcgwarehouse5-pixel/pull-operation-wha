// ทดสอบสิทธิ์ลายเซ็นพนักงาน (migration 0056) — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import { U, WH5, WH32, setup, as, rows } from "./helpers.mjs";

const PATH = "M0 10Q20 40 60 80L120 30M200 10L260 90";
const save = (db, uid, path = PATH, w = 260, h = 90) => as(db, uid, () => db.query(`select public.save_my_signature($1, $2, $3)`, [path, w, h]));
const own = (db, uid) => as(db, uid, () => rows(db, `select user_id, path from public.employee_signatures`));
const team = (db, uid, wh) => as(db, uid, async () => (await rows(db, `select user_id from public.warehouse_signatures($1)`, [wh])).map((r) => r.user_id));

test("ลายเซ็น: เจ้าของบันทึก/เซ็นใหม่/ลบเองได้ · เห็นแค่ของตัวเอง · ประวัติไม่เก็บลายเส้น", async () => {
  const db = await setup();
  await save(db, U.emp5);
  await save(db, U.emp32);
  assert.deepEqual((await own(db, U.emp5)).map((r) => r.user_id), [U.emp5]);
  assert.equal((await own(db, U.sup5)).length, 0, "หัวหน้าอ่านตารางตรงๆ ไม่ได้ ต้องผ่านรายงาน");
  await save(db, U.emp5, "M1 1Q20 40 60 80L120 30");
  assert.equal((await own(db, U.emp5))[0].path, "M1 1Q20 40 60 80L120 30");
  await as(db, U.emp5, () => db.query(`select public.remove_my_signature()`));
  await as(db, U.emp5, () => db.query(`select public.remove_my_signature()`)); // กดซ้ำไม่พัง ไม่เพิ่มประวัติ
  assert.equal((await own(db, U.emp5)).length, 0);
  const log = await rows(db, `select action, record_id, old_data::text || coalesce(new_data::text, '') as body from public.audit_logs where table_name = 'employee_signatures' and record_id = '${U.emp5}' order by id`);
  assert.deepEqual(log.map((l) => l.action), ["insert", "update", "delete"]);
  assert.ok(!log.some((l) => (l.body ?? "").includes("Q20")), "ไม่มีลายเส้นในประวัติ");
});

test("ลายเซ็น: ไม่มีใครเซ็นแทนหรือแก้ตารางตรงๆ ได้ · คนไม่ล็อกอิน/บัญชีปิดแล้ว ใช้ไม่ได้", async () => {
  const db = await setup();
  await save(db, U.emp5);
  for (const uid of [U.emp5, U.admin5]) {
    await assert.rejects(as(db, uid, () => db.query(`update public.employee_signatures set path = $1`, [PATH])), /permission denied/);
    await assert.rejects(as(db, uid, () => db.query(`insert into public.employee_signatures (user_id, path, width, height) values ($1, $2, 1, 1)`, [U.emp32, PATH])), /permission denied/);
    await assert.rejects(as(db, uid, () => db.query(`delete from public.employee_signatures`)), /permission denied/);
  }
  await assert.rejects(save(db, null), /permission denied/);
  await assert.rejects(as(db, null, () => db.query(`select * from public.employee_signatures`)), /permission denied/);
  await assert.rejects(team(db, null, WH5), /permission denied/);
  await db.exec(`update public.profiles set status = 'resigned' where id = '${U.emp32}'`);
  await assert.rejects(save(db, U.emp32), /บันทึกลายเซ็นไม่ได้/);
});

test("ลายเซ็น: รับเฉพาะลายเส้น ไม่รับโค้ด/ข้อความอื่น/ขนาดผิด", async () => {
  const db = await setup();
  for (const bad of ['M0 0"/><script>alert(1)</script>', "hello hello hello hello", "M0 0", "M" + "1 ".repeat(9000)]) await assert.rejects(save(db, U.emp5, bad), /check constraint/);
  await assert.rejects(save(db, U.emp5, PATH, 0, 90), /check constraint/);
  await assert.rejects(save(db, U.emp5, PATH, 260, 5000), /check constraint/);
});

test("ลายเซ็น: พิมพ์ใบลงเวลาได้เฉพาะหัวหน้า/แอดมินของคลังนั้น", async () => {
  const db = await setup();
  await save(db, U.emp5);
  await save(db, U.emp32);
  assert.deepEqual(await team(db, U.sup5, WH5), [U.emp5]);
  assert.deepEqual(await team(db, U.admin32, WH32), [U.emp32]);
  await assert.rejects(team(db, U.sup5, WH32), /ไม่มีสิทธิ์/);
  await assert.rejects(team(db, U.emp5, WH5), /ไม่มีสิทธิ์/);
});
