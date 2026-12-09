// ทดสอบ 0047: หัวหน้าคลังดูความต้องการ/คลังกลาง/การจองของอีกคลังในหน่วยงานเดียวกันได้ (อ่านอย่างเดียว)
import { test } from "node:test";
import assert from "node:assert/strict";
import { U, WH5, WH32, setup, as, rows } from "./helpers.mjs";

const q1 = async (db, sql, params) => (await db.query(sql, params)).rows[0];
const SHOP_WH = "10000000-0000-0000-0000-000000000055";
const SHOP_SUP = "00000000-0000-0000-0000-000000000022";

async function world() {
  const db = await setup();
  await db.exec(`
    insert into public.dropdown_options (category, value, label, extra) values ('shift_type', 'D8', '08:00-17:00', '{"start_time":"08:00","end_time":"17:00"}');
    insert into public.skills (position, name) values ('RT', 'RT รับ');
    insert into public.employee_skills (user_id, skill_id) select '${U.emp5}', id from public.skills where name = 'RT รับ';
    insert into public.units (id, code, name, modules) values ('20000000-0000-0000-0000-000000000002', 'SHOP5', 'หน้าร้านคลัง 5', '{}');
    insert into public.warehouses (id, code, name, unit_id) values ('${SHOP_WH}', 'WH5S', 'หน้าร้านคลัง 5', '20000000-0000-0000-0000-000000000002');
  `);
  await db.query(`insert into auth.users (id, email) values ($1, 'ss@wha.local')`, [SHOP_SUP]);
  await db.query(`insert into public.profiles (id, employee_code, first_name_th, role, warehouse_id) values ($1, 'SS', 'ชื่อ SS', 'supervisor', $2)`, [SHOP_SUP, SHOP_WH]);
  const d = (await q1(db, `select public.pull_today()::text as d`)).d;
  await db.query(`insert into public.shift_schedules (user_id, work_date, shift_code) values ($1, $2, 'D8')`, [U.emp5, d]);
  await as(db, U.admin32, () => db.query(`select public.set_pull_skills($1, $2)`, [WH32, ["RT รับ"]]));
  // คลัง 32 จอง emp5 (คนของคลัง 5) เข้าคลัง 32
  await as(db, U.admin32, () => db.query(`select public.book_pull($1, $2, 'morning', $3)`, [WH32, d, JSON.stringify([{ user_id: U.emp5, skill: "RT รับ" }])]));
  return { db, d };
}

test("หัวหน้าคลัง 5 ดูความต้องการ คลังกลาง และการจองของคลัง 32 ได้", async () => {
  const { db, d } = await world();
  const reqs = await as(db, U.sup5, () => rows(db, `select skill_name from public.pull_requirements($1, $2, 'morning')`, [WH32, d]));
  assert.deepEqual(reqs.map((r) => r.skill_name), ["RT รับ"]);
  await as(db, U.sup5, () => rows(db, `select * from public.pull_requirement_rows($1, $2, 'morning')`, [WH32, d]));
  const pool = await as(db, U.sup5, () => rows(db, `select employee_code, status from public.pull_pool($1, $2, 'morning')`, [WH32, d]));
  assert.equal(pool.find((p) => p.employee_code === "E5").status, "booked_here", "มองจากคลัง 32 = จองเข้าคลังนี้แล้ว");
  await as(db, U.sup5, () => rows(db, `select * from public.pull_ecom($1, $2)`, [WH32, d]));
  const seen = await as(db, U.sup5, () => rows(db, `select skill_name from public.pull_bookings where to_warehouse_id = $1`, [WH32]));
  assert.equal(seen.length, 1);
});

test("ดูอย่างเดียว: จอง/ยกเลิก/กรอกยอดงานของอีกคลังไม่ได้ · พนักงานและหน่วยงานอื่นดูไม่ได้", async () => {
  const { db, d } = await world();
  await assert.rejects(as(db, U.sup5, () => db.query(`select public.book_pull($1, $2, 'morning', '[]')`, [WH32, d])));
  const id = (await q1(db, `select id from public.pull_bookings limit 1`)).id;
  await assert.rejects(as(db, U.sup5, () => db.query(`select public.cancel_pull_booking($1, 'x')`, [id])).then(async () => {
    // ถ้าไม่ error ต้องยังไม่ถูกยกเลิก
    const s = (await q1(db, `select status from public.pull_bookings where id = $1`, [id])).status;
    if (s === "booked") throw new Error("ยกเลิกไม่ได้ (ถูกต้อง)");
  }));
  await assert.rejects(as(db, U.sup5, () => db.query(`select public.save_pull_workloads($1, $2, 'morning', '[]')`, [WH32, d])));
  await assert.rejects(as(db, U.emp5, () => db.query(`select * from public.pull_requirements($1, $2, 'morning')`, [WH32, d])), /ไม่มีสิทธิ์/);
  await assert.rejects(as(db, SHOP_SUP, () => db.query(`select * from public.pull_pool($1, $2, 'morning')`, [WH5, d])), /ไม่มีสิทธิ์/);
  assert.equal((await as(db, SHOP_SUP, () => rows(db, `select 1 from public.pull_bookings`))).length, 0);
  assert.equal((await as(db, U.emp32, () => rows(db, `select 1 from public.pull_bookings`))).length, 0, "พนักงานเห็นเฉพาะของตัวเอง");
});
