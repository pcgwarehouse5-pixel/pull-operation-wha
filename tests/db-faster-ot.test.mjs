// ทดสอบ migration 0067: คำนวณ OT แบบใหม่ต้องได้ผลเท่าแบบเดิมทุกแถว · งานทุก 15 นาทีไม่คำนวณซ้ำเมื่อแจ้งครบแล้ว — ข้อมูลสมมติทั้งหมด
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { U, WH5, WH32, setup, rows } from "./helpers.mjs";

const down = fs.readFileSync(new URL("../scripts/rollback/0067_faster_ot_down.sql", import.meta.url), "utf8").replace(/\r/g, "");
const oldCore = down.slice(down.indexOf("CREATE OR REPLACE FUNCTION public.ot_rows_core"), down.indexOf("CREATE OR REPLACE FUNCTION public.run_jobs_at"))
  .replace("FUNCTION public.ot_rows_core", "FUNCTION public.ot_rows_old");

async function base() {
  const db = await setup();
  await db.exec(`
    update public.warehouses set latitude = 13.0, longitude = 100.0, checkin_radius_m = 100;
    insert into public.dropdown_options (category, value, label, extra) values
      ('shift_type', '08:00-17:00', '08:00-17:00', '{"start_time":"08:00","end_time":"17:00"}'),
      ('shift_type', '20:00-05:00', '20:00-05:00', '{"start_time":"20:00","end_time":"05:00"}'),
      ('shift_type', 'OFF', 'หยุด', '{}'), ('shift_type', 'HOL', 'นักขัตฤกษ์', '{}'), ('shift_type', 'TRN', 'อบรม', '{"no_ot":true}')
      on conflict (category, value) do update set extra = excluded.extra;
    insert into public.holidays (holiday_date, name) values ('2026-12-10', 'ทดสอบ 1'), ('2027-01-01', 'ทดสอบ 2') on conflict do nothing;
    update public.profiles set employment_type = 'monthly_employee' where id in ('${U.emp5}', '${U.sup5}');
    update public.profiles set employment_type = 'daily_employee' where id = '${U.emp32}';
    update public.profiles set ot_eligible = false where id = '${U.admin5}';
  `);
  return db;
}

test("ผลลัพธ์เท่าสูตรเดิมทุกแถวและเรียงเหมือนกัน: หลายกะ วันหยุด อาสา อนุมัติแล้ว และเปลี่ยนอัตรากลางเดือน", async () => {
  const db = await base();
  await db.exec(oldCore);
  const codes = ["08:00-17:00", "20:00-05:00", "OFF", "HOL", "TRN", null];
  const people = [U.emp5, U.emp32, U.sup5, U.admin5];
  let n = 0;
  for (let d = 0; d < 48; d++) {
    const day = new Date(Date.UTC(2026, 10, 20 + d)).toISOString().slice(0, 10);
    for (const u of people) {
      n += 1;
      const code = codes[(n * 7 + d) % codes.length];
      if (code) await db.query("insert into public.shift_schedules (user_id, work_date, shift_code, holiday_work, is_volunteer) values ($1, $2, $3, $4, $5)", [u, day, code, code.includes(":") ? [null, null, "OFF", "HOL"][n % 4] : null, n % 11 === 0]);
      const start = code === "20:00-05:00" ? 20 : 8;
      const minutes = 240 + ((n * 37) % 560);
      if (n % 9 !== 0) await db.query("insert into public.attendance_punches (user_id, kind, punched_at, work_date, warehouse_id) values ($1, 'in', $2::date + make_interval(hours => $3 - 7), $2::date, $4)", [u, day, start, u === U.emp32 ? WH32 : WH5]);
      if (n % 13 !== 0) await db.query("insert into public.attendance_punches (user_id, kind, punched_at, work_date, warehouse_id) values ($1, 'out', $2::date + make_interval(hours => $3 - 7, mins => $4), $2::date, $5)", [u, day, start, minutes, u === U.emp32 ? WH32 : WH5]);
    }
  }
  // อัตราและเกณฑ์เปลี่ยนกลางช่วง
  await db.exec(`
    insert into public.app_settings (key, effective_from, value) values ('ot.round_minutes', '2026-12-15', '15'), ('ot.min_minutes', '2026-12-20', '{"default": 45, "daily_employee": 90}')
      on conflict (key, effective_from) do update set value = excluded.value;
    insert into public.ot_approvals (user_id, work_date, normal_hours, normal_rate, ot_hours, ot_rate, sun_ot_hours, sun_ot_rate, status, decided_by_name)
      select o.user_id, o.work_date, o.normal_hours, o.normal_rate, o.ot_hours + case when extract(day from o.work_date)::int % 5 = 0 then 1 else 0 end, o.ot_rate, o.sun_ot_hours, o.sun_ot_rate,
             case when extract(day from o.work_date)::int % 3 = 0 then 'rejected' else 'approved' end, 'ผู้อนุมัติ'
      from public.ot_rows_old(array['${people.join("','")}']::uuid[], '2026-11-20', '2027-01-06', '2027-01-20 12:00+07') o where extract(day from o.work_date)::int % 2 = 0;
  `);
  const read = (fn, list, a, b) => rows(db, `select row_to_json(x)::text as j from public.${fn}($1::uuid[], $2, $3, '2027-01-20 12:00+07') x`, [list, a, b]).then((r) => r.map((x) => x.j));
  for (const [list, a, b] of [[people, "2026-11-20", "2027-01-06"], [[...people].reverse(), "2026-12-14", "2026-12-21"], [[U.emp5], "2026-12-01", "2026-12-31"], [[], "2026-12-01", "2026-12-31"]]) {
    const old = await read("ot_rows_old", list, a, b);
    assert.deepEqual(await read("ot_rows_core", list, a, b), old, `${a} ถึง ${b}`);
    if (list.length > 1 && a === "2026-11-20") {
      assert.ok(old.length > 40, "ข้อมูลทดสอบต้องมากพอ");
      for (const s of ["pending", "approved", "rejected", "changed"]) assert.ok(old.some((j) => JSON.parse(j).approval === s), s);
      for (const s of ["normal", "OFF", "HOL"]) assert.ok(old.some((j) => JSON.parse(j).day_type === s), s);
    }
  }
});

test("OT รออนุมัติ: แจ้งวันละครั้ง · แจ้งครบแล้วไม่คำนวณซ้ำ · มีผู้อนุมัติเพิ่มระหว่างวันยังได้รับ · วันใหม่แจ้งใหม่", async () => {
  const db = await base();
  await db.query("insert into public.shift_schedules (user_id, work_date, shift_code) values ($1, '2026-12-08', '08:00-17:00')", [U.emp32]);
  for (const [k, t] of [["in", "07:55"], ["out", "19:30"]]) await db.query("select public.punch_core($1, $2, $3::timestamptz, 13.0, 100.0, 5)", [U.emp32, k, `2026-12-08 ${t}+07`]);
  const run = async (at) => (await rows(db, "select public.run_jobs_at($1::timestamptz) as r", [at]))[0].r.ot_pending;
  const got = async (u) => (await rows(db, "select count(*)::int as n from public.notifications where user_id = $1 and kind = 'ot_pending'", [u]))[0].n;
  assert.equal(await run("2026-12-09 09:15+07"), 1);
  assert.equal(await got(U.admin32), 1);
  assert.equal(await run("2026-12-09 09:30+07"), 0, "แจ้งครบแล้ว ไม่คำนวณซ้ำ");
  await db.query("insert into public.user_warehouses (user_id, warehouse_id) values ($1, $2)", [U.sup5, WH32]);
  assert.equal(await run("2026-12-09 09:45+07"), 1);
  assert.deepEqual([await got(U.admin32), await got(U.sup5)], [1, 1]);
  assert.equal(await run("2026-12-10 09:15+07"), 1);
  assert.deepEqual([await got(U.admin32), await got(U.sup5)], [2, 2]);
});
