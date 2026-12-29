// ทดสอบ migration 0065: หน้าร้าน เสาร์ทำต่อเลยเที่ยงคืนเข้าวันอาทิตย์ = 3 แรง · ฟอร์มกะ 8 · สายอนุมัติอุดมศักดิ์ — ข้อมูลสมมติทั้งหมด
import { test } from "node:test";
import assert from "node:assert/strict";
import { U, WH5, setup, as, rows } from "./helpers.mjs";

const SHOP_UNIT = "20000000-0000-0000-0000-000000000002";
const SHOP_WH = "10000000-0000-0000-0000-0000000000a5";
const P = { sup: "00000000-0000-0000-0000-0000000000a1", emp: "00000000-0000-0000-0000-0000000000a2" };

async function base() {
  const db = await setup();
  await db.exec(`
    insert into public.units (id, code, name, modules) values ('${SHOP_UNIT}', 'SHOP5', 'หน้าร้านคลัง 5', '{leave_hours,shop_forms}');
    insert into public.warehouses (id, code, name, unit_id, latitude, longitude, checkin_radius_m) values ('${SHOP_WH}', 'WH5S', 'หน้าร้านคลัง 5', '${SHOP_UNIT}', 13.0, 100.0, 100);
    update public.warehouses set latitude = 13.0, longitude = 100.0, checkin_radius_m = 100 where id = '${WH5}';
    insert into public.dropdown_options (category, value, label, extra) values
      ('shift_type', 'T15', '15:00-23:00', '{"start_time":"15:00","end_time":"23:00"}'),
      ('shift_type', 'T16', '16:00-00:00', '{"start_time":"16:00","end_time":"00:00"}'),
      ('shift_type', 'T17', '17:00-01:00', '{"start_time":"17:00","end_time":"01:00"}'),
      ('shift_type', 'OFF', 'หยุด', '{}');
  `);
  for (const [id, code, role, pos] of [[P.sup, "SS1", "supervisor", "ผู้จัดการฝ่าย"], [P.emp, "SE1", "employee", "พนักงาน"]]) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, code.toLowerCase() + "@wha.local"]);
    await db.query("insert into public.profiles (id, employee_code, first_name_th, role, position, warehouse_id, employment_type) values ($1, $2, $3, $4, $5, $6, 'monthly_employee')", [id, code, "ชื่อ " + code, role, pos, SHOP_WH]);
  }
  return db;
}
const work = async (db, u, d, code, from, to) => {
  await db.query("insert into public.shift_schedules (user_id, work_date, shift_code) values ($1, $2, $3)", [u, d, code]);
  for (const [k, at] of [["in", from], ["out", to]]) await db.query("select public.punch_core($1, $2, $3::timestamptz, 13.0, 100.0, 5)", [u, k, at + "+07"]);
};
const core = async (db, u, a, b = a) =>
  (await rows(db, "select work_date::text d, normal_hours::float nh, ot_hours::float oh, ot_rate::float r, sun_ot_hours::float sh, sun_ot_rate::float sr, approval from public.ot_rows_core($1::uuid[], $2, $3, '2027-02-15 12:00+07') order by work_date", [[u], a, b]))
    .map((x) => [x.d.slice(5), x.oh, x.r, x.sh, x.sr]);

test("ตัวอย่างผู้ใช้: เสาร์ 26/12/2026 กะ 15-23 ทำถึง 02:00 → 1.5 เท่า 1 ชม. + 3 เท่า 2 ชม. · กะอื่นและวันอื่น", async () => {
  const db = await base();
  await work(db, P.emp, "2026-12-05", "T16", "2026-12-05 15:55", "2026-12-06 02:03"); // เลิกเที่ยงคืน → ทั้งหมดเป็นอาทิตย์
  await work(db, P.emp, "2026-12-12", "T15", "2026-12-12 14:55", "2026-12-12 23:58"); // ไม่ถึงเที่ยงคืน
  await work(db, P.emp, "2026-12-18", "T15", "2026-12-18 14:55", "2026-12-19 02:05"); // ศุกร์ → เสาร์ ไม่เข้าเงื่อนไข
  await work(db, P.emp, "2026-12-19", "T17", "2026-12-19 16:55", "2026-12-20 03:10"); // เลิก 01:00 อาทิตย์
  await work(db, P.emp, "2026-12-26", "T15", "2026-12-26 14:50", "2026-12-27 02:04");
  assert.deepEqual(await core(db, P.emp, "2026-12-01", "2026-12-31"), [
    ["12-05", 0, null, 2, 3],
    ["12-12", 0.5, 1.5, 0, null],
    ["12-18", 3, 1.5, 0, null],
    ["12-19", 0, null, 2, 3],
    ["12-26", 1, 1.5, 2, 3],
  ]);
});

test("ปัดชั่วโมงรวมเหมือนเดิม · ก่อนวันเริ่มใช้ · คลัง WHA · วันเสาร์ที่เป็นวันหยุด ไม่เปลี่ยน", async () => {
  const db = await base();
  await work(db, P.emp, "2026-12-26", "T15", "2026-12-26 14:50", "2026-12-27 00:20"); // 80 นาที → 1 ชม. อยู่ก่อนเที่ยงคืนทั้งหมด
  await work(db, P.emp, "2027-01-02", "T15", "2027-01-02 14:50", "2027-01-03 00:35"); // 95 นาที → 1 + 0.5
  await work(db, P.emp, "2026-11-28", "T15", "2026-11-28 14:50", "2026-11-29 02:04"); // ก่อน 1 ธ.ค.
  await work(db, P.emp, "2027-01-09", "OFF", "2027-01-09 15:00", "2027-01-10 02:00"); // มาทำวันหยุด: 3 เท่าส่วนเกินอยู่แล้ว
  await work(db, U.emp5, "2026-12-26", "T15", "2026-12-26 14:50", "2026-12-27 02:04");
  assert.deepEqual(await core(db, P.emp, "2026-11-28"), [["11-28", 3, 1.5, 0, null]]);
  assert.deepEqual(await core(db, P.emp, "2026-12-26", "2027-01-09"), [["12-26", 1, 1.5, 0, null], ["01-02", 1, 1.5, 0.5, 3], ["01-09", 2, 3, 0, null]]);
  assert.deepEqual(await core(db, U.emp5, "2026-12-26"), [["12-26", 3, 1.5, 0, null]], "คลัง WHA เหมือนเดิม");
  await db.exec(`insert into public.app_settings (key, effective_from, value) values ('ot.sunday_midnight', '2027-01-01', '{"units": ""}')`);
  assert.deepEqual(await core(db, P.emp, "2027-01-02"), [["01-02", 1.5, 1.5, 0, null]], "ปิดกฎในหน้าตั้งค่าได้");
});

test("อนุมัติเก็บชั่วโมงทั้ง 2 ช่อง · ใบที่อนุมัติแบบเดิมต้องอนุมัติใหม่ · รายงานและพนักงานเห็นช่องใหม่", async () => {
  const db = await base();
  await work(db, P.emp, "2026-12-26", "T15", "2026-12-26 14:50", "2026-12-27 02:04");
  await db.query("insert into public.ot_approvals (user_id, work_date, normal_hours, ot_hours, ot_rate, status, decided_by) values ($1, '2026-12-26', 0, 3, 1.5, 'approved', $2)", [P.emp, P.sup]);
  const st = async () => (await rows(db, "select approval from public.ot_rows_core($1::uuid[], '2026-12-26', '2026-12-26', '2027-02-15 12:00+07')", [[P.emp]]))[0].approval;
  assert.equal(await st(), "changed");
  await as(db, P.sup, () => db.query("select public.decide_ot($1, true)", [JSON.stringify([{ user_id: P.emp, work_date: "2026-12-26" }])]));
  assert.equal(await st(), "approved");
  const q = "ot_hours::float oh, sun_ot_hours::float sh, sun_ot_rate::float sr";
  const want = [{ oh: 1, sh: 2, sr: 3 }];
  assert.deepEqual(await rows(db, "select " + q + " from public.ot_approvals"), want);
  assert.deepEqual(await as(db, P.emp, () => rows(db, "select " + q + " from public.my_ot('2026-12-01', '2026-12-31')")), want);
  const w = await as(db, P.sup, () => rows(db, "select " + q + ", employee_code c from public.warehouse_ot($1, '2026-12-01', '2026-12-31')", [SHOP_WH]));
  assert.deepEqual(w, [{ ...want[0], c: "SE1" }]);
  await assert.rejects(as(db, P.emp, () => db.query("select * from public.ot_rows_core('{}', '2026-12-01', '2026-12-31', now())")), /permission denied/);
  await assert.rejects(as(db, null, () => db.query("select * from public.my_ot('2026-12-01', '2026-12-31')")), /permission denied/);
});

test("ค่าตั้งค่า: กะ STD1 ในฟอร์มเป็น 8 · อุดมศักดิ์ไม่มีผู้อนุมัติขั้นต่ำรายคนแล้ว", async () => {
  const db = await setup();
  const [r] = await rows(db, "select public.setting('shop.shift_form') -> 'codes' ->> 'STD1' as c, public.setting('approval.person_min_level') -> 'SHOP5' ->> '0008886' as m");
  assert.deepEqual(r, { c: "8", m: null });
});
