// ทดสอบสิทธิ์รูปพนักงาน (migration 0042) — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import { U, setup, as, rows } from "./helpers.mjs";

const q1 = async (db, sql, params) => (await db.query(sql, params)).rows[0];
const path = (uid) => `${uid}/a1b2c3.webp`;
const seen = (db, uid, users) => as(db, uid, async () => (await rows(db, `select user_id from public.photo_paths($1::uuid[]) order by user_id`, [users])).map((r) => r.user_id));
const canEdit = (db, uid, owner) => as(db, uid, async () => (await q1(db, `select public.can_edit_photo($1) as ok`, [owner])).ok);

test("รูปพนักงาน: เจ้าของใส่รูปตัวเองได้ · path ต้องเป็นรูปแบบที่กำหนด · แอดมินคลังใส่ให้ได้ · พนักงานคนอื่นแก้ไม่ได้", async () => {
  const db = await setup();
  await as(db, U.emp5, () => db.query(`update public.profiles set avatar_url = $1 where id = $2`, [path(U.emp5), U.emp5]));
  assert.equal((await q1(db, `select avatar_url from public.profiles where id = $1`, [U.emp5])).avatar_url, path(U.emp5));
  await assert.rejects(as(db, U.emp5, () => db.query(`update public.profiles set avatar_url = 'https://evil.example/x.png' where id = $1`, [U.emp5])), /profiles_avatar_path_check/);
  await as(db, U.admin5, () => db.query(`update public.profiles set avatar_url = $1 where id = $2`, [path(U.sup5), U.sup5]));
  assert.equal(await canEdit(db, U.emp5, U.emp5), true);
  assert.equal(await canEdit(db, U.admin5, U.emp5), true, "แอดมินคลัง 5");
  assert.equal(await canEdit(db, U.emp32, U.emp5), false, "พนักงานคลังอื่น");
  assert.equal(await canEdit(db, U.sup5, U.emp5), true, "หัวหน้างาน = แอดมินคลังตัวเอง (ตั้งแต่ 0020)");
  assert.equal(await canEdit(db, U.admin32, U.emp5), false, "แอดมินคลังอื่น");
});

test("รูปพนักงาน: หัวหน้างานขึ้นไปในหน่วยงานเดียวกันเห็น (ใช้จัดผังข้ามคลัง) · พนักงานเห็นแค่ของตัวเอง · ไม่ล็อกอินเรียกไม่ได้", async () => {
  const db = await setup();
  await db.query(`update public.profiles set avatar_url = id::text || '/p.webp' where id = any ($1::uuid[])`, [[U.emp5, U.emp32]]);
  const all = [U.emp5, U.emp32].sort();
  assert.deepEqual(await seen(db, U.admin5, all), all, "แอดมินคลัง 5 เห็นคนคลัง 32 ที่ถูกดึงมาด้วย (หน่วยงานเดียวกัน)");
  assert.deepEqual(await seen(db, U.sup5, all), all);
  assert.deepEqual(await seen(db, U.emp5, all), [U.emp5], "พนักงานเห็นแค่รูปตัวเอง");
  assert.deepEqual(await seen(db, U.emp32, all), [U.emp32]);
  await assert.rejects(as(db, null, () => db.query(`select * from public.photo_paths($1::uuid[])`, [all])), /permission denied/);
});
