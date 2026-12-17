// ทดสอบ migration 0045: ลำดับอนุมัติตามตำแหน่ง (หน้าร้าน) + กะที่ใช้เฉพาะหน่วยงาน — ข้อมูลสมมติทั้งหมด
import { test } from "node:test";
import assert from "node:assert/strict";
import { U, setup, as, rows } from "./helpers.mjs";

const SHOP_UNIT = "20000000-0000-0000-0000-000000000002";
const SHOP_WH = "10000000-0000-0000-0000-0000000000a5";
// ตำแหน่งตามหน้าร้านจริง (บทบาทในแอป: ผู้จัดการทุกคนเป็นหัวหน้างาน · แอดมินตำแหน่งพนักงาน)
const P = {
  gm: ["00000000-0000-0000-0000-0000000000b1", "GM1", "supervisor", "ผู้จัดการทั่วไป"],
  mgr: ["00000000-0000-0000-0000-0000000000b2", "MG1", "supervisor", "ผู้จัดการฝ่าย"],
  dep: ["00000000-0000-0000-0000-0000000000b3", "DP1", "supervisor", "รองผู้จัดการฝ่าย"],
  admin: ["00000000-0000-0000-0000-0000000000b4", "AD1", "admin", "พนักงาน"],
  sect: ["00000000-0000-0000-0000-0000000000b5", "SC1", "employee", "ผู้จัดการแผนก"],
  emp: ["00000000-0000-0000-0000-0000000000b6", "EM1", "employee", "พนักงาน"],
};
const id = (k) => P[k][0];
const q1 = async (db, sql, params) => (await db.query(sql, params)).rows[0];

async function shop() {
  const db = await setup();
  await db.exec(`
    insert into public.units (id, code, name, modules) values ('${SHOP_UNIT}', 'SHOP5', 'หน้าร้านคลัง 5', '{leave_hours,shop_forms}');
    insert into public.warehouses (id, code, name, unit_id) values ('${SHOP_WH}', 'WH5S', 'หน้าร้านคลัง 5', '${SHOP_UNIT}');
    insert into public.dropdown_options (category, value, label, extra) values
      ('shift_type', 'STD1', '08:00-17:00', '{"start_time":"08:00","end_time":"17:00"}'),
      ('leave_type', 'sick', 'ป่วย', '{}'), ('leave_type', 'vacation', 'พักผ่อน', '{}');
  `);
  for (const [uid, code, role, position] of Object.values(P)) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [uid, `${code.toLowerCase()}@wha.local`]);
    await db.query(`insert into public.profiles (id, employee_code, first_name_th, role, position, warehouse_id) values ($1, $2, $3, $4, $5, $6)`, [uid, code, `ชื่อ ${code}`, role, position, SHOP_WH]);
  }
  return db;
}

const can = (db, who, target) => as(db, who, async () => (await q1(db, `select public.can_approve_user($1) as ok`, [target])).ok);
const submit = (db, uid, s, e = s, type = "sick") =>
  as(db, uid, () => rows(db, `select public.submit_leave($1, $2, $3, 'full', 'ทดสอบ') as id`, [type, s, e])).then((r) => r[0].id);
const decide = (db, uid, rid, ok = true, note = null) => as(db, uid, () => rows(db, `select public.decide_leave($1, $2, $3) as s`, [rid, ok, note])).then((r) => r[0].s);
const notified = (db, rid) =>
  rows(db, `select distinct user_id from public.notifications where dedup_key like $1 order by user_id`, [`leave:${rid}:new:%`]).then((r) => r.map((x) => x.user_id));

test("หน้าร้าน: ใครอนุมัติคำขอของใครได้ตามตำแหน่ง", async () => {
  const db = await shop();
  // พนักงานทั่วไป (รวมผู้จัดการแผนกและแอดมินที่ตำแหน่งพนักงาน): รอง/ผู้จัดการฝ่าย/ผู้จัดการทั่วไป
  for (const t of ["emp", "sect", "admin"]) {
    for (const ok of ["dep", "mgr", "gm"]) assert.equal(await can(db, id(ok), id(t)), true, `${ok} อนุมัติ ${t}`);
  }
  // แอดมินหน้าร้าน (ตำแหน่งพนักงาน) อนุมัติไม่ได้ แม้บทบาทสูงกว่าพนักงาน
  assert.equal(await can(db, id("admin"), id("emp")), false);
  assert.equal(await can(db, id("sect"), id("emp")), false, "ผู้จัดการแผนกระดับเดียวกับพนักงาน");
  // รองผู้จัดการฝ่าย / ผู้จัดการฝ่าย: ผู้จัดการทั่วไปเท่านั้น
  for (const t of ["dep", "mgr"]) assert.equal(await can(db, id("gm"), id(t)), true);
  assert.equal(await can(db, id("mgr"), id("dep")), false, "ระดับเดียวกัน");
  assert.equal(await can(db, id("dep"), id("mgr")), false);
  // ผู้จัดการทั่วไป: ไม่มีใครในหน้าร้านสูงกว่า → ผู้ดูแลระบบสูงสุด
  assert.equal(await can(db, id("mgr"), id("gm")), false);
  assert.equal(await can(db, U.super, id("gm")), true);
  assert.equal(await can(db, U.super, id("emp")), true, "ผู้ดูแลระบบสูงสุดยังอนุมัติได้");
  // คนนอกหน่วยงานอนุมัติไม่ได้
  assert.equal(await can(db, U.sup5, id("emp")), false);
  assert.equal(await can(db, U.admin5, id("emp")), false);
  // อนุมัติตัวเองไม่ได้
  assert.equal(await can(db, id("gm"), id("gm")), false);
});

test("หน้าร้าน: แจ้งเตือนไปที่ระดับถัดไป · ลายาวอนุมัติขั้นเดียวจบ", async () => {
  const db = await shop();
  const a = await submit(db, id("emp"), "2026-12-10", "2026-12-15"); // 6 วัน (เดิมต้อง 2 ขั้น)
  assert.deepEqual(await notified(db, a), [id("mgr"), id("dep")].sort(), "แจ้งรอง/ผู้จัดการฝ่าย ไม่แจ้งผู้จัดการทั่วไป");
  await assert.rejects(decide(db, id("admin"), a), /ไม่มีสิทธิ์/);
  assert.equal(await decide(db, id("dep"), a), "approved", "ขั้นเดียวจบ");

  const b = await submit(db, id("dep"), "2026-12-20");
  assert.deepEqual(await notified(db, b), [id("gm")], "คำขอของรองผู้จัดการฝ่ายแจ้งผู้จัดการทั่วไป");
  await assert.rejects(decide(db, id("mgr"), b), /ไม่มีสิทธิ์/);
  assert.equal(await decide(db, id("gm"), b), "approved");

  // ผู้จัดการทั่วไปยื่นเอง → ผู้ดูแลระบบสูงสุด
  const c = await submit(db, id("gm"), "2026-12-21");
  assert.deepEqual(await notified(db, c), [U.super]);

  // ผู้จัดการทั่วไปอนุมัติแทนพนักงานได้ (ไม่ได้รับแจ้งเตือน)
  const d = await submit(db, id("sect"), "2026-12-22");
  assert.equal(await decide(db, id("gm"), d, false, "ไม่สะดวก"), "rejected");
});

test("หน้าร้าน: ขอแก้เวลาและ OT ใช้ลำดับเดียวกัน · หน้าเว็บถามสิทธิ์ได้", async () => {
  const db = await shop();
  const today = (await q1(db, `select (now() at time zone 'Asia/Bangkok')::date::text as d`)).d;
  const req = (user) => as(db, user, () => q1(db, `select public.request_correction($1, '08:00', null, 'ลืมกด') as id`, [today])).then((r) => r.id);
  const c1 = await req(id("mgr"));
  await assert.rejects(as(db, id("dep"), () => db.query(`select public.decide_correction($1, true)`, [c1])), /ไม่มีสิทธิ์/);
  await as(db, id("gm"), () => db.query(`select public.decide_correction($1, true)`, [c1]));
  const c2 = await req(id("emp"));
  await assert.rejects(as(db, id("admin"), () => db.query(`select public.decide_correction($1, true)`, [c2])), /ไม่มีสิทธิ์/);
  await as(db, id("mgr"), () => db.query(`select public.decide_correction($1, true)`, [c2]));

  await assert.rejects(as(db, id("dep"), () => db.query(`select public.decide_ot($1, true)`, [JSON.stringify([{ user_id: id("mgr"), work_date: today }])])), /ไม่มีสิทธิ์/);

  const r = await as(db, id("dep"), () => rows(db, `select user_id, can, final from public.approval_rights($1)`, [[id("emp"), id("mgr"), id("gm")]]));
  const m = Object.fromEntries(r.map((x) => [x.user_id, x]));
  assert.equal(m[id("emp")].can, true);
  assert.equal(m[id("emp")].final, true);
  assert.equal(m[id("mgr")].can, false);
  assert.equal(m[id("gm")].can, false);
  await assert.rejects(as(db, null, () => db.query(`select * from public.approval_rights($1)`, [[id("emp")]])), /permission denied|กรุณาเข้าสู่ระบบ/);
});

test("หน่วยงานที่ไม่ตั้งค่าตำแหน่ง (WHA): ใช้ระดับบทบาทเหมือนเดิม", async () => {
  const db = await shop();
  assert.equal(await can(db, U.sup5, U.emp5), true, "หัวหน้างานอนุมัติพนักงาน");
  assert.equal(await can(db, U.admin5, U.emp5), true, "แอดมินคลังอนุมัติพนักงาน");
  assert.equal(await can(db, U.admin5, U.sup5), false, "หัวหน้างานต้องรอผู้จัดการแผนก");
  const r = await as(db, U.sup5, () => rows(db, `select can, final from public.approval_rights($1)`, [[U.emp5]]));
  assert.deepEqual(r[0], { can: true, final: false }, "ลายาวยังต้องผู้จัดการแผนกอนุมัติขั้นที่ 2");
  assert.equal((await q1(db, `select public.pos_level($1) as lv`, [U.emp5])).lv, null);
});

test("กะใหม่ของหน้าร้าน: ระบุหน่วยงาน SHOP5 และเวลาข้ามเที่ยงคืนถูกต้อง", async () => {
  const db = await shop();
  const s = await rows(db, `select value, label, extra from public.dropdown_options where category = 'shift_type' and value like 'SH1%' order by value`);
  assert.deepEqual(s.map((x) => [x.value, x.label, x.extra.units]), [
    ["SH11", "11:00-20:00", ["SHOP5"]],
    ["SH16", "16:00-24:00", ["SHOP5"]],
    ["SH17", "17:00-01:00", ["SHOP5"]],
  ]);
  const m = await rows(db, `select x.code, s.start_min, s.end_min from unnest(array['SH11','SH16','SH17']) x(code), public.shift_minutes(x.code) s order by 1`);
  assert.deepEqual(m.map((x) => [x.start_min, x.end_min]), [[660, 1200], [960, 1440], [1020, 1500]]);
});

test("ตั้งค่าว่างในหน้าตั้งค่า = กลับไปใช้ระดับบทบาท · ค่าที่ไม่ใช่ตัวเลข = 0", async () => {
  const db = await shop();
  await db.query(`insert into public.app_settings (key, effective_from, value) values ('approval.position_levels', '2001-01-01', $1)`, [JSON.stringify({ SHOP5: {} })]);
  assert.equal((await q1(db, `select public.pos_level($1) as lv`, [id("gm")])).lv, null);
  assert.equal(await can(db, id("admin"), id("emp")), true, "บทบาทเดิม: แอดมินอนุมัติพนักงาน");
  await db.query(`insert into public.app_settings (key, effective_from, value) values ('approval.position_levels', '2002-01-01', $1)`, [JSON.stringify({ SHOP5: { "ผู้จัดการทั่วไป": "x", "ผู้จัดการฝ่าย": "3" } })]);
  assert.equal((await q1(db, `select public.pos_level($1) as lv`, [id("gm")])).lv, 0);
  assert.equal(await can(db, id("mgr"), id("gm")), true);
});

test("ผู้อนุมัติขั้นต่ำรายคน (0051): แอดมินหน้าร้านให้ผู้จัดการทั่วไปอนุมัติ · คนอื่นเหมือนเดิม · แอดมินไม่ได้สิทธิ์อนุมัติเพิ่ม", async () => {
  const db = await shop();
  const setMin = (v) => db.query(`update public.app_settings set value = $1 where key = 'approval.person_min_level'`, [JSON.stringify(v)]);
  await setMin({ SHOP5: { AD1: "2" } });
  for (const k of ["dep", "mgr"]) assert.equal(await can(db, id(k), id("admin")), false, `${k} อนุมัติแอดมินไม่ได้แล้ว`);
  assert.equal(await can(db, id("gm"), id("admin")), true);
  assert.equal(await can(db, U.super, id("admin")), true, "ผู้ดูแลระบบสูงสุดยังอนุมัติได้");
  assert.equal(await can(db, id("dep"), id("emp")), true, "พนักงานคนอื่นยังให้ระดับ 1 อนุมัติ");
  assert.equal(await can(db, id("admin"), id("emp")), false, "แอดมินยังอนุมัติใครไม่ได้");

  const a = await submit(db, id("admin"), "2026-12-29");
  assert.deepEqual(await notified(db, a), [id("gm")], "แจ้งเตือนไปที่ผู้จัดการทั่วไปเท่านั้น");
  await assert.rejects(decide(db, id("dep"), a), /ไม่มีสิทธิ์/);
  assert.equal(await decide(db, id("gm"), a), "approved");
  const e = await submit(db, id("emp"), "2026-12-29");
  assert.deepEqual(await notified(db, e), [id("mgr"), id("dep")].sort());

  // ค่าต่ำกว่าระดับถัดไป / ไม่ใช่ตัวเลข / ว่าง = ใช้กติกาเดิม
  for (const v of [{ SHOP5: { AD1: "0" } }, { SHOP5: { AD1: "x" } }, {}]) {
    await setMin(v);
    assert.equal(await can(db, id("dep"), id("admin")), true, JSON.stringify(v));
  }
  // ไม่มีใครถึงขั้นต่ำในหน่วยงาน → ผู้ดูแลระบบสูงสุด
  await setMin({ SHOP5: { AD1: "9" } });
  const b = await submit(db, id("admin"), "2026-12-30");
  assert.deepEqual(await notified(db, b), [U.super]);
  assert.equal(await can(db, id("gm"), id("admin")), false);
});
