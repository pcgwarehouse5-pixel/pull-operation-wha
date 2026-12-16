// ทดสอบการมอบหมายงาน ECOM (สิทธิ์ เงื่อนไข แจ้งเตือน) บน Postgres จำลอง
import { test } from "node:test";
import assert from "node:assert/strict";
import { U, WH5, WH32, setup, as, rows } from "./helpers.mjs";

const D = "2099-12-02"; // วันในอนาคต (ฐานข้อมูลใช้วันที่จริง)
const D2 = "2099-12-03";

async function world() {
  const db = await setup();
  await db.exec(`
    insert into public.dropdown_options (category, value, label, extra) values
      ('shift_type', 'STD1', '08:00-17:00', '{"start_time":"08:00","end_time":"17:00"}'),
      ('shift_type', 'GN_5', '20:00-05:00', '{"start_time":"20:00","end_time":"05:00"}'),
      ('shift_type', 'OFF', 'หยุด', '{}') on conflict do nothing;
    update public.profiles set position = 'RT' where id in ('${U.emp5}', '${U.emp32}');
    update public.profiles set position = 'Checker Receive' where id = '${U.sup5}';
    insert into public.shift_schedules (user_id, work_date, shift_code) values
      ('${U.emp5}', '${D}', 'STD1'), ('${U.emp5}', '${D2}', 'STD1'), ('${U.sup5}', '${D}', 'STD1'), ('${U.emp32}', '${D}', 'STD1');
  `);
  return db;
}
const set = (db, uid, list, wh = WH5) =>
  as(db, uid, async () => (await rows(db, `select public.set_shift_ecom($1, $2::jsonb) as n`, [wh, JSON.stringify(list.map(([user_id, work_date, on = true]) => ({ user_id, work_date, on })))]))[0].n);
const seen = (db, uid) => as(db, uid, () => rows(db, `select user_id, work_date::text as d, task from public.shift_ecom order by user_id, work_date`));
const bell = (db, u) => rows(db, `select title, body from public.notifications where user_id = $1 and kind in ('ecom', 'ecom_off') order by id`, [u]);
const publish = (db, st = "published") => as(db, U.sup5, () => db.query(`select public.set_schedule_status($1, '2099-12-01', $2)`, [WH5, st]));

test("หัวหน้ามอบหมาย: ข้อความตามตำแหน่ง · กดซ้ำไม่นับ · ยกเลิกได้ · มีประวัติ", async () => {
  const db = await world();
  assert.equal(await set(db, U.sup5, [[U.emp5, D], [U.sup5, D]]), 2);
  assert.deepEqual((await seen(db, U.admin5)).map((r) => [r.user_id, r.task]).sort(), [[U.sup5, "เช็คงาน ECOM"], [U.emp5, "เติมงาน ECOM"]].sort());
  assert.equal(await set(db, U.sup5, [[U.emp5, D]]), 0);
  assert.equal(await set(db, U.admin5, [[U.emp5, D, false]]), 1);
  assert.equal(await set(db, U.admin5, [[U.emp5, D, false]]), 0);
  assert.equal((await rows(db, `select count(*)::int n from public.audit_logs where table_name = 'shift_ecom'`))[0].n, 3);
});

test("OP มอบหมายได้ = เติมงาน ECOM · แจ้งยกเลิกใช้ประเภทแยกจากแจ้งมอบหมาย", async () => {
  const db = await world();
  await db.exec(`update public.profiles set position = 'OP' where id = '${U.emp5}'`);
  await publish(db);
  assert.equal(await set(db, U.sup5, [[U.emp5, D]]), 1);
  assert.equal((await seen(db, U.sup5))[0].task, "เติมงาน ECOM");
  await set(db, U.sup5, [[U.emp5, D, false]]);
  const kinds = await rows(db, `select kind from public.notifications where user_id = $1 and kind like 'ecom%' order by id`, [U.emp5]);
  assert.deepEqual(kinds.map((k) => k.kind), ["ecom", "ecom_off"]);
});

test("สิทธิ์: พนักงาน/คลังอื่น/ไม่ล็อกอินมอบหมายไม่ได้ · แก้ตารางตรงไม่ได้", async () => {
  const db = await world();
  await assert.rejects(set(db, U.emp5, [[U.emp5, D]]), /ไม่มีสิทธิ์/);
  await assert.rejects(set(db, U.admin32, [[U.emp5, D]]), /ไม่มีสิทธิ์/);
  await assert.rejects(set(db, U.admin32, [[U.emp5, D]], WH32), /ไม่ได้อยู่ในคลังนี้/);
  await assert.rejects(set(db, null, [[U.emp5, D]]), /permission denied/);
  await assert.rejects(as(db, U.sup5, () => db.query(`insert into public.shift_ecom (user_id, work_date, task) values ($1, $2, 'x')`, [U.emp5, D])), /permission denied/);
  await assert.rejects(as(db, U.sup5, () => db.query(`delete from public.shift_ecom`)), /permission denied/);
  await assert.rejects(as(db, U.emp5, () => db.query(`select public.ecom_task($1)`, [U.emp5])), /permission denied/);
});

test("เงื่อนไข: คลัง 32 · ตำแหน่งอื่น · วันหยุด/ช่องว่าง · วันที่ผ่านแล้ว = ไม่ได้ · ผิดช่องเดียวไม่บันทึกทั้งชุด", async () => {
  const db = await world();
  await assert.rejects(set(db, U.admin32, [[U.emp32, D]], WH32), /มอบหมายงาน ECOM ได้/);
  await db.exec(`update public.profiles set position = 'CT' where id = '${U.emp5}'`);
  await assert.rejects(set(db, U.sup5, [[U.emp5, D]]), /มอบหมายงาน ECOM ได้/);
  await db.exec(`update public.profiles set position = 'RT' where id = '${U.emp5}'; update public.shift_schedules set shift_code = 'OFF' where user_id = '${U.emp5}' and work_date = '${D2}'`);
  await assert.rejects(set(db, U.sup5, [[U.emp5, D], [U.emp5, D2]]), /ไม่มีกะทำงาน/);
  await assert.rejects(set(db, U.sup5, [[U.emp5, "2099-12-09"]]), /ไม่มีกะทำงาน/);
  await assert.rejects(set(db, U.sup5, [[U.emp5, "2020-01-01"]]), /ผ่านไปแล้ว/);
  assert.equal((await seen(db, U.sup5)).length, 0);
});

test("พนักงานเห็นเฉพาะของตัวเองเมื่อประกาศแล้ว · กระดิ่งตอนประกาศ มอบหมาย ยกเลิก (รวมข้อความเดียว)", async () => {
  const db = await world();
  await set(db, U.sup5, [[U.emp5, D], [U.sup5, D]]);
  assert.equal((await seen(db, U.emp5)).length, 0, "ร่าง: พนักงานยังไม่เห็น");
  assert.equal((await bell(db, U.emp5)).length, 0, "ร่าง: ยังไม่แจ้ง");
  await publish(db);
  assert.deepEqual((await seen(db, U.emp5)).map((r) => [r.user_id, r.task]), [[U.emp5, "เติมงาน ECOM"]]);
  assert.deepEqual(await bell(db, U.emp5), [{ title: "หัวหน้ามอบหมาย: เติมงาน ECOM", body: "วันที่ 2 ธ.ค." }]);
  await set(db, U.sup5, [[U.emp5, D2], [U.emp5, D, false]]);
  assert.deepEqual((await bell(db, U.emp5)).slice(1).map((x) => x.title).sort(), ["ยกเลิกงาน ECOM", "หัวหน้ามอบหมาย: เติมงาน ECOM"].sort());
  await set(db, U.sup5, [[U.emp5, D2, false]]);
  await set(db, U.sup5, [[U.emp5, D], [U.emp5, D2]]);
  assert.equal((await bell(db, U.emp5)).at(-1).body, "วันที่ 2 ธ.ค., 3 ธ.ค.");
  assert.equal((await seen(db, U.emp32)).length, 0, "คลังอื่นไม่เห็น");
  assert.equal((await seen(db, U.admin32)).length, 0);
});

test("Pull: คนที่จองได้ทุกคลังเห็นแผน ECOM ของวันนั้น (รวมร่าง) · พนักงาน/ไม่ล็อกอิน/หน้าร้านไม่เห็น · ไม่กันการจอง", async () => {
  const db = await world();
  await set(db, U.sup5, [[U.emp5, D], [U.emp5, D2]]);
  const plan = (uid, wh, d = D) => as(db, uid, () => rows(db, `select user_id, task from public.pull_ecom($1, $2)`, [wh, d]));
  const want = [{ user_id: U.emp5, task: "เติมงาน ECOM" }];
  assert.deepEqual(await plan(U.sup5, WH5), want);
  assert.deepEqual(await plan(U.admin32, WH32), want, "คลัง 32 เห็นแผนของคลัง 5");
  assert.deepEqual(await plan(U.exec, WH5), want);
  assert.deepEqual(await plan(U.sup5, WH5, "2099-12-04"), []);
  await assert.rejects(plan(U.emp5, WH5), /ไม่มีสิทธิ์/);
  // ตั้งแต่ 0047: หัวหน้า/แอดมินคลังในหน่วยงานเดียวกันดูของอีกคลังได้ (ดูอย่างเดียว)
  assert.deepEqual(await plan(U.admin32, WH5), want, "คลัง 32 ดูแผนของคลัง 5 ได้ (0047)");
  await assert.rejects(plan(null, WH5), /permission denied/);
  // หน้าร้าน: คลังที่ไม่ใช้ระบบดึงคน และแผนของคนหน้าร้านไม่ปนกับคลัง
  await db.exec(`
    insert into public.units (id, code, name, modules) values ('20000000-0000-0000-0000-000000000002', 'SHOP5', 'หน้าร้านคลัง 5', '{}');
    insert into public.warehouses (id, code, name, unit_id) values ('10000000-0000-0000-0000-000000000055', 'WH5S', 'หน้าร้านคลัง 5', '20000000-0000-0000-0000-000000000002');`);
  await assert.rejects(plan(U.super, "10000000-0000-0000-0000-000000000055"), /ไม่ได้ใช้ระบบดึงคน/);
  await db.exec(`update public.profiles set warehouse_id = '10000000-0000-0000-0000-000000000055' where id = '${U.emp5}'`);
  assert.deepEqual(await plan(U.sup5, WH5), []);
});

test("เปลี่ยนกะเป็น OFF หรือลบกะ = ยกเลิก ECOM เอง · เปลี่ยนเป็นกะทำงานอื่น = คงไว้", async () => {
  const db = await world();
  await set(db, U.sup5, [[U.emp5, D], [U.emp5, D2]]);
  await publish(db);
  const apply = (list) => as(db, U.sup5, () => db.query(`select public.apply_shifts($1, $2::jsonb, 'test')`, [WH5, JSON.stringify(list)]));
  await apply([{ user_id: U.emp5, work_date: D, shift_code: "GN_5" }]);
  assert.equal((await seen(db, U.sup5)).length, 2);
  await apply([{ user_id: U.emp5, work_date: D, shift_code: "OFF" }, { user_id: U.emp5, work_date: D2, shift_code: null }]);
  assert.equal((await seen(db, U.sup5)).length, 0);
  assert.equal((await bell(db, U.emp5)).filter((x) => x.title === "ยกเลิกงาน ECOM").length, 2);
});
