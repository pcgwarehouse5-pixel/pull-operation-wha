// ทดสอบ migration 0068: รายชื่อจองคนและงานทุก 15 นาทีต้องได้ผลเท่าแบบเดิมทุกแถว — ข้อมูลสมมติทั้งหมด
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { U, WH5, WH32, setup, as, rows } from "./helpers.mjs";

const down = fs.readFileSync(new URL("../scripts/rollback/0068_faster_pool_jobs_down.sql", import.meta.url), "utf8").replace(/\r/g, "");
// รุ่นเดิมตั้งชื่อใหม่ (_old) ให้เรียกเทียบกันได้ในฐานข้อมูลเดียว
const old = down.replace(/public\.(pull_shift_of|pull_pool|run_jobs_at)\(/g, "public.$1_old(");

async function base() {
  const db = await setup();
  await db.exec(`
    insert into public.dropdown_options (category, value, label, extra) values
      ('shift_type', 'D8', '08:00-17:00', '{"start_time":"08:00","end_time":"17:00"}'), ('shift_type', 'D13', '13:59-22:00', '{"start_time":"13:59","end_time":"22:00"}'),
      ('shift_type', 'D5', '05:59-14:00', '{"start_time":"05:59","end_time":"14:00"}'), ('shift_type', 'N20', '20:00-05:00', '{"start_time":"20:00","end_time":"05:00"}'),
      ('shift_type', 'OFF', 'หยุด', '{}'), ('shift_type', 'BAD', 'เวลาไม่ครบ', '{"start_time":"08:00"}')
      on conflict (category, value) do update set extra = excluded.extra;
    insert into public.skills (position, name) values ('RT', 'RT รับ'), ('Checker', 'Checker');
    insert into public.employee_skills (user_id, skill_id) select '${U.emp32}', id from public.skills;
    insert into public.app_settings (key, effective_from, value) values ('pull.morning_from_hour', '2026-12-10', '5'), ('pull.morning_to_hour', '2026-12-10', '14')
      on conflict (key, effective_from) do update set value = excluded.value;
  `);
  await db.exec(old);
  return db;
}
const CODES = ["D8", "D13", "D5", "N20", "OFF", "BAD", null];
const day = (d) => new Date(Date.UTC(2026, 11, 1 + d)).toISOString().slice(0, 10);

test("รายชื่อจองคน: เท่าแบบเดิมทุกแถวและเรียงเหมือนกัน ทุกรหัสกะ ทุกคลัง รวมวันที่เปลี่ยนเวลากะเช้า การลา และการจอง", async () => {
  const db = await base();
  const people = [U.emp5, U.emp32, U.sup5];
  for (let d = 0; d < 20; d++)
    for (const [i, u] of people.entries()) {
      const code = CODES[(d * 3 + i) % CODES.length];
      if (code) await db.query("insert into public.shift_schedules (user_id, work_date, shift_code) values ($1, $2, $3)", [u, day(d), code]);
    }
  await db.query("insert into public.leave_requests (user_id, leave_type, start_date, end_date, period, days, reason, status) values ($1, 'sick', '2026-12-04', '2026-12-05', 'full', 2, 'ทดสอบ', 'approved')", [U.emp5]);
  for (const [d, wh, shift] of [[2, WH5, "morning"], [6, WH32, "night"]])
    await db.query("insert into public.pull_bookings (work_date, shift, user_id, from_warehouse_id, to_warehouse_id, skill_name, status) values ($1, $2, $3, $4, $5, 'RT รับ', 'booked')", [day(d), shift, U.emp32, WH32, wh]);
  const read = (fn, wh, d, shift) => rows(db, `select row_to_json(x)::text as j from public.${fn}($1, $2, $3) x`, [wh, d, shift]).then((r) => r.map((x) => x.j));
  const seen = new Set();
  await as(db, U.exec, async () => {
    for (let d = 0; d < 21; d++)
      for (const wh of [WH5, WH32])
        for (const shift of ["morning", "night"]) {
          const want = await read("pull_pool_old", wh, day(d), shift);
          assert.deepEqual(await read("pull_pool", wh, day(d), shift), want, `${day(d)} ${shift}`);
          want.forEach((j) => seen.add(`${JSON.parse(j).status}/${JSON.parse(j).reason}`));
        }
  });
  assert.ok(seen.size >= 8, `ต้องครอบคลุมหลายสถานะ (${[...seen].join(" | ")})`);
  for (const c of [...CODES, "ไม่มีในรายการ"])
    for (const d of ["2026-12-05", "2026-12-15", null])
      assert.deepEqual(await rows(db, "select public.pull_shift_of($1, $2::date) as s", [c, d]), await rows(db, "select public.pull_shift_of_old($1, $2::date) as s", [c, d]), `${c} ${d}`);
});

test("งานทุก 15 นาที: แจ้งเตือนเท่าแบบเดิม (ขาดงานติดต่อกัน ยังไม่ลงเวลา ลืมลงเวลาออก)", async () => {
  const run = async (fn) => {
    const db = await base();
    await db.exec(`insert into public.app_settings (key, effective_from, value) values ('attendance.go_live_date', '2026-11-01', '"2026-11-01"') on conflict (key, effective_from) do update set value = excluded.value`);
    for (let d = 0; d < 16; d++)
      for (const [i, u] of [U.emp5, U.emp32, U.sup5].entries()) {
        const code = ["D8", "OFF", "N20", "BAD", "D13"][(d + i) % 5];
        await db.query("insert into public.shift_schedules (user_id, work_date, shift_code) values ($1, $2, $3)", [u, day(d), code]);
        // emp5 ขาดยาว · emp32 มาทุกวันแต่บางวันลืมออก · sup5 มาแค่ช่วงแรก
        if (u === U.emp32 || (u === U.sup5 && d < 7))
          await db.query("insert into public.attendance_punches (user_id, kind, punched_at, work_date, warehouse_id) values ($1, 'in', $2::date + interval '1 hour', $2::date, $3)", [u, day(d), u === U.emp32 ? WH32 : WH5]);
      }
    const out = [];
    for (const at of ["2026-12-14 08:45+07", "2026-12-14 09:00+07", "2026-12-15 21:00+07", "2026-12-16 10:15+07"])
      out.push((await rows(db, `select public.${fn}($1::timestamptz) as r`, [at]))[0].r);
    return { out, notes: await rows(db, "select user_id, kind, title, body, link, dedup_key from public.notifications order by dedup_key, user_id") };
  };
  const [was, now] = [await run("run_jobs_at_old"), await run("run_jobs_at")];
  assert.deepEqual(now, was);
  assert.ok(now.out.some((o) => o.absent_streak >= 2), "มีคนขาดงานติดต่อกันในข้อมูลทดสอบ");
  assert.ok(now.notes.some((n) => n.kind === "absent_streak") && now.notes.some((n) => n.kind === "missing_in"));
});

test("สิทธิ์: คนที่ไม่ได้ล็อกอินและพนักงานเรียกงานเบื้องหลังไม่ได้เหมือนเดิม", async () => {
  const db = await base();
  const acl = (await rows(db, `select has_function_privilege('anon', 'public.pull_pool(uuid,date,text)', 'execute') as a, has_function_privilege('authenticated', 'public.pull_pool(uuid,date,text)', 'execute') as b,
    has_function_privilege('authenticated', 'public.run_jobs_at(timestamptz)', 'execute') as c, has_function_privilege('anon', 'public.pull_shift_of(text,date)', 'execute') as d`))[0];
  assert.deepEqual(acl, { a: false, b: true, c: false, d: false });
});
