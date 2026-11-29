// ทดสอบการมอบหมายงานพิเศษ (เช่น เปลี่ยน CT 4งา) ในหน้าผังตำแหน่ง — migration 0041 · ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import { U, WH5, WH32, setup, as, rows } from "./helpers.mjs";

const q1 = async (db, sql, params) => (await db.query(sql, params)).rows[0];

// emp5 (WH5) และ emp32 (WH32) เข้ากะเช้าวันนี้ · หัวหน้า WH5 จองทั้งสองคนเข้า WH5
async function world() {
  const db = await setup();
  await db.exec(`
    insert into public.dropdown_options (category, value, label, extra) values ('shift_type', 'D8', '08:00-17:00', '{"start_time":"08:00","end_time":"17:00"}');
    insert into public.skills (position, name) values ('CT', 'CT4F');
    insert into public.employee_skills (user_id, skill_id) select u, (select id from public.skills where name = 'CT4F')
      from unnest(array['${U.emp5}', '${U.emp32}']::uuid[]) u;
  `);
  const d = (await q1(db, `select public.pull_today()::text as d`)).d;
  await db.query(`insert into public.shift_schedules (user_id, work_date, shift_code) select u, $1, 'D8' from unnest($2::uuid[]) u`, [d, [U.emp5, U.emp32]]);
  await as(db, U.super, async () => {
    await db.query(`select public.set_pull_skills($1, '{CT4F}')`, [WH5]);
    await db.query(`select public.set_pull_skills($1, '{CT4F}')`, [WH32]);
  });
  await as(db, U.sup5, () =>
    db.query(`select public.book_pull($1, $2, 'morning', $3)`, [WH5, d, JSON.stringify([{ user_id: U.emp5, skill: "CT4F" }, { user_id: U.emp32, skill: "CT4F" }])]),
  );
  const ids = Object.fromEntries((await rows(db, `select user_id, id from public.pull_bookings`)).map((r) => [r.user_id, r.id]));
  return { db, a: ids[U.emp5], b: ids[U.emp32] };
}
const setDuty = (db, uid, ids, duty) => as(db, uid, async () => (await q1(db, `select public.set_pull_duty($1::uuid[], $2) as n`, [ids, duty])).n);
const duties = async (db) => Object.fromEntries((await rows(db, `select id, duty from public.pull_bookings order by id`)).map((r) => [r.id, r.duty]));

test("งานพิเศษ: หัวหน้าคลังปลายทางมอบหมายหลายคนพร้อมกัน · ค่าเดิมไม่นับซ้ำ · ล้างได้ · มีประวัติ", async () => {
  const { db, a, b } = await world();
  assert.equal(await setDuty(db, U.sup5, [a, b], "เปลี่ยน CT 4งา"), 2);
  assert.deepEqual(await duties(db), { [a]: "เปลี่ยน CT 4งา", [b]: "เปลี่ยน CT 4งา" });
  assert.equal(await setDuty(db, U.sup5, [a], "เปลี่ยน CT 4งา"), 0, "ค่าเดิม = ไม่บันทึกซ้ำ");
  assert.equal(await setDuty(db, U.sup5, [b], null), 1);
  assert.deepEqual(await duties(db), { [a]: "เปลี่ยน CT 4งา", [b]: null });
  const audit = await q1(db, `select count(*)::int n from public.audit_logs where table_name = 'pull_bookings' and new_data ->> 'duty' = 'เปลี่ยน CT 4งา'`);
  assert.ok(audit.n >= 1);
});

test("งานพิเศษ: คลังอื่น/พนักงาน/ไม่ล็อกอินทำไม่ได้ · ชื่องานต้องมีในตั้งค่า · รายการที่ยกเลิก", async () => {
  const { db, a, b } = await world();
  await assert.rejects(setDuty(db, U.admin32, [b], "เปลี่ยน CT 4งา"), /คลังที่คุณดูแล/, "คลังต้นทางไม่ใช่คลังที่จอง");
  await assert.rejects(setDuty(db, U.emp5, [a], "เปลี่ยน CT 4งา"), /คลังที่คุณดูแล/);
  await assert.rejects(as(db, null, () => db.query(`select public.set_pull_duty($1::uuid[], 'เปลี่ยน CT 4งา')`, [[a]])), /permission denied/);
  await assert.rejects(setDuty(db, U.sup5, [a], "งานที่ไม่มี"), /ไม่พบงานพิเศษ/);
  await db.exec(`update public.dropdown_options set is_active = false where category = 'pull_duty'`);
  await assert.rejects(setDuty(db, U.sup5, [a], "เปลี่ยน CT 4งา"), /ไม่พบงานพิเศษ/, "ปิดใช้งานแล้วมอบหมายใหม่ไม่ได้");
  assert.equal(await setDuty(db, U.sup5, [a], null), 0, "ล้างได้เสมอ");
  await db.exec(`update public.dropdown_options set is_active = true where category = 'pull_duty'`);
  await db.query(`update public.pull_bookings set status = 'cancelled' where id = $1`, [b]);
  await assert.rejects(setDuty(db, U.sup5, [b], "เปลี่ยน CT 4งา"), /ยกเลิกการจอง/);
});
