// ทดสอบเอกสารพนักงาน MOU + สิทธิ์ HR (migration 0064) — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { U, WH5, setup, as, rows } from "./helpers.mjs";

const HR = "00000000-0000-0000-0000-0000000000a1"; // HR โดยเฉพาะ (บทบาทพนักงาน)
const MGR = "00000000-0000-0000-0000-0000000000a2"; // ผู้จัดการแผนก
const SHOP_HR = "00000000-0000-0000-0000-0000000000a3"; // HR ของอีกหน่วยงาน
const WH5S = "10000000-0000-0000-0000-0000000000a5";
const day = (n, from = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date(from.getTime() + n * 86_400_000));
const at = (date, hm = "10:00") => `${date}T${hm}:00+07:00`;

async function base() {
  const db = await setup();
  await db.exec(`
    insert into public.units (code, name, modules) values ('SHOPX', 'หน้าร้านทดสอบ', '{}');
    insert into public.warehouses (id, code, name, unit_id) values ('${WH5S}', 'WH5X', 'หน้าร้าน', (select id from public.units where code = 'SHOPX'));
    update public.profiles set employment_type = 'mou' where id in ('${U.emp5}', '${U.emp32}');`);
  for (const [id, code, role, wh] of [[HR, "HR1", "employee", WH5], [MGR, "M1", "dept_manager", WH5], [SHOP_HR, "HR2", "employee", WH5S]]) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${code}@wha.local`]);
    await db.query(`insert into public.profiles (id, employee_code, first_name_th, role, warehouse_id) values ($1, $2, $3, $4, $5)`, [id, code, `ชื่อ ${code}`, role, wh]);
  }
  await grant(db, HR, true);
  await grant(db, SHOP_HR);
  return db;
}
const grant = (db, uid, office = false, on = true, by = U.super) => as(db, by, () => db.query(`select public.set_hr_access($1, $2, $3)`, [uid, on, office]));
const save = (db, uid, docs, by = HR) => as(db, by, async () => (await rows(db, `select public.save_mou_docs($1, $2::jsonb) as n`, [uid, JSON.stringify(docs)]))[0].n);
const report = (db, uid) => as(db, uid, () => rows(db, `select * from public.mou_doc_report()`));
const mineAt = async (db, when, open = true, uid = U.emp5) => (await rows(db, `select public.my_mou_docs_at($1, $2, $3) as r`, [uid, open, when]))[0].r;
const popups = async (db, when, open = true) => (await mineAt(db, when, open)).filter((d) => d.popup).map((d) => d.type);
const replyAt = (db, type, reply, when, uid = U.emp5) => db.query(`select public.reply_my_mou_doc_at($1, $2, $3, $4)`, [uid, type, reply, when]);
const jobs = async (db, when) => (await rows(db, `select public.mou_doc_jobs_at($1) as r`, [when]))[0].r;
const inbox = (db, uid, kind) => rows(db, `select title, body, link from public.notifications where user_id = $1 and kind = $2 order by id`, [uid, kind]);

test("นับวันตามเวลาไทย: ข้ามวันตอนเที่ยงคืนกรุงเทพฯ ไม่ใช่เที่ยงคืน UTC", async () => {
  const db = await base();
  await save(db, U.emp5, { visa: "2027-03-01" });
  const left = async (when) => (await mineAt(db, when, false))[0].left;
  assert.equal(await left("2027-02-27T16:59:00Z"), 2, "23:59 น. ของ 27 ก.พ.");
  assert.equal(await left("2027-02-27T17:00:00Z"), 1, "00:00 น. ของ 28 ก.พ.");
  assert.equal(await left("2027-02-28T23:30:00Z"), 0, "06:30 น. ของ 1 มี.ค. = หมดวันนี้");
  assert.equal(await left("2027-03-03T05:00:00Z"), -2);
});

test("รอบเตือน: 60/30/15 วัน (90 วัน = 30/15) · ไม่เกิน 7 วันหรือหมดแล้ว = เตือนทุกวัน · ปรับในหน้าตั้งค่าได้", async () => {
  const db = await base();
  const stage = async (type, left) => (await rows(db, `select public.mou_doc_stage($1, $2, '2027-01-01') as s`, [type, left]))[0].s;
  const all = async (type, list) => Object.fromEntries(await Promise.all(list.map(async (n) => [n, await stage(type, n)])));
  assert.deepEqual(await all("passport", [61, 60, 31, 30, 16, 15, 8, 7, 0, -5]), { 61: null, 60: 60, 31: 60, 30: 30, 16: 30, 15: 15, 8: 15, 7: 0, 0: 0, "-5": 0 });
  assert.deepEqual(await all("report90", [31, 30, 16, 15, 8, 7]), { 31: null, 30: 30, 16: 30, 15: 15, 8: 15, 7: 0 });
  await db.exec(`insert into public.app_settings (key, effective_from, value) values
    ('mou_docs.remind_days', '2026-12-01', '90'), ('mou_docs.repeat_days', '2026-12-01', '[45]'), ('mou_docs.daily_days', '2026-12-01', '3')`);
  assert.deepEqual(await all("visa", [90, 46, 45, 4, 3]), { 90: 90, 46: 90, 45: 45, 4: 45, 3: 0 });
});

test("หน้าต่างเตือน: เด้งทุกครั้ง 3 วันนับจากวันแรกที่เห็น แล้วหยุด · เด้งใหม่เมื่อเข้ารอบถัดไป", async () => {
  const db = await base();
  await save(db, U.emp5, { passport: "2027-06-30" });
  assert.deepEqual(await popups(db, at("2027-04-30")), [], "เหลือ 61 วัน");
  assert.deepEqual(await popups(db, at("2027-05-01"), false), ["passport"], "เหลือ 60 วัน แต่ยังไม่ได้เปิดแอป");
  // ลาหยุดยาว เปิดแอปครั้งแรก 10 พ.ค.
  for (const d of ["2027-05-10", "2027-05-10", "2027-05-11", "2027-05-12"]) assert.deepEqual(await popups(db, at(d)), ["passport"], d);
  assert.deepEqual(await popups(db, at("2027-05-13", "00:01")), [], "ครบ 3 วัน");
  assert.deepEqual(await popups(db, at("2027-05-31")), ["passport"], "เหลือ 30 วัน");
  assert.deepEqual(await popups(db, at("2027-06-03")), []);
  assert.deepEqual(await popups(db, at("2027-06-15")), ["passport"], "เหลือ 15 วัน");
  for (const d of ["2027-06-23", "2027-06-26", "2027-06-30", "2027-07-20"]) assert.deepEqual(await popups(db, at(d)), ["passport"], `เตือนทุกวัน ${d}`);
});

test("ตอบแล้วหยุดเด้ง และแจ้ง HR · เหลือ 7 วันแล้ว HR ยังไม่แก้วัน = เด้งวันละครั้งจนกว่าจะแก้", async () => {
  const db = await base();
  await save(db, U.emp5, { visa: "2027-06-30", report90: "2027-08-30" });
  await assert.rejects(replyAt(db, "report90", "ask_hr", at("2027-05-02")), /ยังไม่ถึงกำหนดเตือน/);
  await assert.rejects(replyAt(db, "visa", "x", at("2027-05-02")), /คำตอบไม่ถูกต้อง/);
  await popups(db, at("2027-05-02"));
  await replyAt(db, "visa", "ask_hr", at("2027-05-02"));
  await replyAt(db, "visa", "ask_hr", at("2027-05-02", "10:05"));
  assert.deepEqual(await popups(db, at("2027-05-02")), []);
  assert.deepEqual(await popups(db, at("2027-05-31")), [], "ตอบแล้ว รอบ 30 วันไม่เด้งซ้ำ");
  const n = await inbox(db, HR, "mou_doc_reply");
  assert.equal(n.length, 1, "กดซ้ำไม่แจ้งซ้ำ");
  assert.equal(n[0].title, "ขอให้ HR ต่อให้ที่ออฟฟิศ HR: ชื่อ E5");
  assert.equal(n[0].body, "VISA เหลือ 59 วัน (30 มิ.ย. 2570) · รหัส E5 · WH5");
  assert.equal(n[0].link, "/mou-docs");
  assert.equal((await inbox(db, SHOP_HR, "mou_doc_reply")).length, 0, "HR หน่วยงานอื่นไม่ได้รับ");
  assert.equal((await inbox(db, U.super, "mou_doc_reply")).length, 0, "มี HR แล้ว ไม่รบกวนผู้ดูแลระบบ");

  assert.deepEqual(await popups(db, at("2027-06-23")), ["visa"], "เหลือ 7 วัน");
  await replyAt(db, "visa", "renewed", at("2027-06-23"));
  assert.deepEqual(await popups(db, at("2027-06-23", "20:00")), [], "วันนี้ตอบแล้ว");
  assert.deepEqual(await popups(db, at("2027-06-24")), ["visa"], "วันใหม่เตือนอีก");
  await replyAt(db, "visa", "renewed", at("2027-06-24"));
  assert.deepEqual((await inbox(db, HR, "mou_doc_reply")).map((x) => x.title.split(":")[0]), ["ขอให้ HR ต่อให้ที่ออฟฟิศ HR", "แจ้งว่าต่อแล้ว"], "คำตอบเดิมในช่วงเตือนทุกวัน ไม่แจ้ง HR ซ้ำ");
});

test("HR แก้วันใหม่: การเตือน คำตอบ และกระดิ่งเดิมหาย เริ่มนับรอบใหม่ · เอกสารอื่นไม่ถูกแตะ", async () => {
  const db = await base();
  await save(db, U.emp5, { passport: "2027-06-30", visa: "2027-06-30" });
  await popups(db, at("2027-05-02"));
  await replyAt(db, "visa", "renewed", at("2027-05-02"));
  await jobs(db, at("2027-05-03"));
  assert.equal((await inbox(db, U.emp5, "mou_doc")).length, 1, "กระดิ่งเฉพาะ Passport ที่ยังไม่ตอบ");
  assert.equal(await save(db, U.emp5, { passport: "2027-06-30", visa: "2028-06-29" }), 1, "ช่องที่ไม่เปลี่ยนไม่นับ");
  const docs = await mineAt(db, at("2027-05-04"), false);
  assert.deepEqual(docs.map((d) => [d.type, d.due, d.popup, d.reply]), [["passport", true, true, null], ["visa", false, false, null]]);
  assert.equal((await inbox(db, HR, "mou_doc_reply")).length, 0);
  assert.equal((await inbox(db, U.emp5, "mou_doc")).length, 1);
  await save(db, U.emp5, { passport: "2027-07-01" });
  assert.equal((await inbox(db, U.emp5, "mou_doc")).length, 0);
  assert.deepEqual(await popups(db, at("2028-04-30")), ["passport", "visa"], "รอบใหม่ตามวันใหม่");
  assert.equal(await save(db, U.emp5, { passport: null }), 1);
  assert.deepEqual((await mineAt(db, at("2027-05-04"), false)).map((d) => d.type), ["visa"]);
});

test("สิทธิ์ดู: HR และผู้จัดการทั้งหน่วยงาน · หัวหน้า/แอดมินเฉพาะคลัง · พนักงานเฉพาะของตัวเอง", async () => {
  const db = await base();
  await save(db, U.emp5, { visa: day(20) });
  await save(db, U.emp32, { visa: day(400) });
  const codes = async (uid) => (await report(db, uid)).map((r) => r.employee_code);
  const table = async (uid) => (await as(db, uid, () => rows(db, `select user_id from public.mou_documents order by user_id`))).map((r) => r.user_id);
  const want = [
    [HR, ["E32", "E5"], 2], [MGR, ["E32", "E5"], 2], [U.super, ["E32", "E5"], 2], [U.exec, ["E32", "E5"], 2],
    [U.sup5, ["E5"], 1], [U.admin5, ["E5"], 1], [U.admin32, ["E32"], 1], [U.emp5, [], 1], [U.emp32, [], 1], [SHOP_HR, [], 0],
  ];
  for (const [uid, list, n] of want) {
    assert.deepEqual(await codes(uid), list, uid);
    assert.equal((await table(uid)).length, n, `ตาราง ${uid}`);
  }
  assert.deepEqual(await table(U.emp5), [U.emp5]);
  const [e5] = await report(db, U.sup5);
  assert.deepEqual(e5.docs, [{ type: "visa", expires_on: day(20), left: 20, due: true, reply: null, replied_at: null }]);
  // คนไม่ใช่ MOU / ลาออก ไม่อยู่ในรายงาน และไม่ถูกเตือน
  await db.exec(`update public.profiles set status = 'resigned' where id = '${U.emp5}'; update public.profiles set employment_type = 'monthly_employee' where id = '${U.emp32}'`);
  assert.deepEqual(await codes(HR), []);
  assert.deepEqual(await mineAt(db, new Date().toISOString(), true, U.emp32), []);
});

test("สิทธิ์แก้: เฉพาะ HR ของหน่วยงานนั้น · แก้ตารางตรง ๆ ไม่ได้ทุกบทบาท · ไม่ล็อกอินเรียกไม่ได้", async () => {
  const db = await base();
  await save(db, U.emp5, { visa: day(20) });
  for (const uid of [U.super, MGR, U.exec, U.admin5, U.sup5, U.emp5]) await assert.rejects(save(db, U.emp5, { visa: day(99) }, uid), /เฉพาะผู้ใช้สิทธิ์ HR/, uid);
  await assert.rejects(save(db, U.emp5, { visa: day(99) }, SHOP_HR), /ไม่พบพนักงาน MOU/);
  await assert.rejects(save(db, U.sup5, { visa: day(99) }), /ไม่พบพนักงาน MOU/, "ไม่ใช่พนักงาน MOU");
  for (const uid of [HR, U.super, U.emp5]) {
    for (const sql of [`update public.mou_documents set expires_on = '2030-01-01'`, `delete from public.mou_documents`, `insert into public.hr_users (user_id) values ('${U.emp5}')`, `delete from public.hr_users`])
      await assert.rejects(as(db, uid, () => db.query(sql)), /permission denied/);
    for (const fn of [`mou_doc_rows_at(now())`, `mou_doc_jobs_at(now())`, `run_jobs()`, `my_mou_docs_at('${U.emp32}', true, now())`, `reply_my_mou_doc_at('${U.emp32}', 'visa', 'renewed', now())`, `hr_for('${U.emp5}')`])
      await assert.rejects(as(db, uid, () => db.query(`select public.${fn}`)), /permission denied/, fn);
  }
  for (const q of [`select * from public.mou_documents`, `select * from public.hr_users`, `select public.mou_doc_report()`, `select public.my_mou_docs(true)`, `select public.save_mou_docs('${U.emp5}', '{}')`, `select public.reply_my_mou_doc('visa', 'renewed')`, `select public.is_hr()`])
    await assert.rejects(as(db, null, () => db.query(q)), /permission denied/, q);
  await db.exec(`update public.profiles set status = 'resigned' where id = '${HR}'`);
  await assert.rejects(save(db, U.emp5, { visa: day(99) }), /เฉพาะผู้ใช้สิทธิ์ HR/, "HR ลาออกแล้ว");
});

test("กรอกผิดถูกกัน: ปี พ.ศ. วันที่ไม่มีจริง เอกสารที่ไม่รู้จัก", async () => {
  const db = await base();
  await assert.rejects(save(db, U.emp5, { visa: "2570-05-01" }), /ปีเป็น ค\.ศ\./);
  await assert.rejects(save(db, U.emp5, { visa: "2027-02-30" }), /ไม่ถูกต้อง/);
  await assert.rejects(save(db, U.emp5, { visa: "พรุ่งนี้" }), /ไม่ถูกต้อง/);
  await assert.rejects(save(db, U.emp5, { idcard: "2027-05-01" }), /ไม่รู้จักเอกสาร/);
  await assert.rejects(save(db, U.emp5, ["visa"]), /รูปแบบข้อมูล/);
  assert.equal((await rows(db, `select * from public.mou_documents`)).length, 0);
});

test("ประวัติ: รู้ว่าใครแก้วันไหนเป็นวันไหน · ไม่บันทึกเมื่อไม่มีอะไรเปลี่ยน", async () => {
  const db = await base();
  await save(db, U.emp5, { visa: "2027-05-01" });
  await save(db, U.emp5, { visa: "2028-05-01" });
  await save(db, U.emp5, { visa: "2028-05-01" });
  const log = await rows(db, `select actor_id, warehouse_id, old_data ->> 'visa' as o, new_data ->> 'visa' as n from public.audit_logs where table_name = 'mou_documents' order by id`);
  assert.deepEqual(log, [{ actor_id: HR, warehouse_id: WH5, o: null, n: "2027-05-01" }, { actor_id: HR, warehouse_id: WH5, o: "2027-05-01", n: "2028-05-01" }]);
});

test("ให้สิทธิ์ HR ได้เฉพาะผู้ดูแลระบบสูงสุด · HR โดยเฉพาะไม่อยู่ในตารางกะ · ถอนแล้วกลับมา", async () => {
  const db = await base();
  for (const uid of [MGR, U.admin5, U.sup5, HR, U.emp5]) await assert.rejects(grant(db, U.emp5, false, true, uid), /เฉพาะผู้ดูแลระบบสูงสุด/);
  const off = async (uid) => (await rows(db, `select exclude_from_shift as x from public.profiles where id = $1`, [uid]))[0].x;
  assert.equal(await off(HR), true);
  await grant(db, HR, false);
  assert.equal(await off(HR), false);
  await db.exec(`update public.profiles set exclude_from_shift = true where id = '${U.sup5}'`);
  await grant(db, U.sup5);
  await grant(db, U.sup5, false, false);
  assert.equal(await off(U.sup5), true, "คนที่ตั้งไม่แสดงในตารางกะไว้เดิม ไม่ถูกเปลี่ยน");
  const hr = async (uid) => as(db, uid, async () => (await rows(db, `select public.is_hr() as x`))[0].x);
  assert.deepEqual([await hr(HR), await hr(U.sup5), await hr(U.super)], [true, false, false]);
  assert.equal((await as(db, HR, () => rows(db, `select user_id from public.hr_users`))).length, 1, "HR เห็นเฉพาะสิทธิ์ของตัวเอง");
  assert.equal((await as(db, U.sup5, () => rows(db, `select user_id from public.hr_users`))).length, 0);
});

test("สรุปหัวหน้าและ HR: วันละครั้งหลัง 9 โมง เฉพาะวันที่มีรายการใหม่หรือวันจันทร์ · แยกตามคลัง", async () => {
  const db = await base();
  // 2027-05-04 = วันอังคาร
  await save(db, U.emp5, { passport: "2027-05-01", visa: "2027-06-20", work_permit: "2027-07-04" });
  await save(db, U.emp32, { report90: "2027-06-01" });
  assert.match((await jobs(db, at("2027-05-04", "08:59"))).skipped, /ยังไม่ถึงเวลา/);
  assert.deepEqual(await jobs(db, at("2027-05-04", "09:00")), { summaries: 4 }); // HR, sup5, admin5, admin32
  assert.match((await jobs(db, at("2027-05-04", "09:15"))).skipped, /ส่งแล้ว/);
  const [h] = await inbox(db, HR, "mou_doc_summary");
  assert.equal(h.title, "เอกสาร MOU ใกล้หมดอายุ 3 รายการ (2 คน) · หมดแล้ว 1");
  assert.equal(h.body, "ชื่อ E5 Passport หมดแล้ว 3 วัน · ชื่อ E32 รายงานตัว 90 วัน เหลือ 28 วัน · ชื่อ E5 VISA เหลือ 47 วัน");
  assert.equal(h.link, "/mou-docs");
  assert.equal((await inbox(db, U.sup5, "mou_doc_summary"))[0].title, "เอกสาร MOU ใกล้หมดอายุ 2 รายการ (1 คน) · หมดแล้ว 1");
  assert.equal((await inbox(db, U.admin32, "mou_doc_summary")).length, 1);
  assert.equal((await inbox(db, U.emp5, "mou_doc_summary")).length, 0);
  assert.equal((await inbox(db, SHOP_HR, "mou_doc_summary")).length, 0);
  assert.deepEqual(await jobs(db, at("2027-05-05")), { summaries: 3 }, "work permit เหลือ 60 วัน = รายการใหม่ของคลัง 5 → HR และหัวหน้า/แอดมินคลัง 5");
  assert.deepEqual(await jobs(db, at("2027-05-06")), { summaries: 0 }, "ไม่มีรายการใหม่");
  assert.deepEqual(await jobs(db, at("2027-05-10")), { summaries: 4 }, "วันจันทร์ ยังค้าง");
  assert.equal((await inbox(db, U.emp5, "mou_doc")).length, 3, "พนักงานได้กระดิ่งเอกสารละ 1 ข้อความต่อรอบ");
});

test("ยังไม่มี HR ในระบบ: คำตอบไปที่ผู้ดูแลระบบสูงสุด", async () => {
  const db = await base();
  await save(db, U.emp5, { visa: "2027-06-30" });
  await grant(db, HR, false, false);
  await replyAt(db, "visa", "ask_hr", at("2027-06-01"));
  assert.equal((await inbox(db, U.super, "mou_doc_reply")).length, 1);
});

test("งานเอกสารผิดพลาด ไม่ดึงงานลงเวลาล้มไปด้วย · ใช้ผ่านแอปจริงด้วยผู้ใช้ที่ล็อกอิน", async () => {
  const db = await base();
  await save(db, U.emp5, { visa: day(20) });
  const docs = await as(db, U.emp5, async () => (await rows(db, `select public.my_mou_docs(true) as r`))[0].r);
  assert.deepEqual([docs[0].left, docs[0].popup], [20, true]);
  await as(db, U.emp5, () => db.query(`select public.reply_my_mou_doc('visa', 'renewed')`));
  assert.equal((await report(db, HR)).find((r) => r.employee_code === "E5").docs[0].reply, "renewed");
  assert.ok("mou_docs" in (await rows(db, `select public.run_jobs() as r`))[0].r);
  await db.exec(`drop function public.mou_doc_jobs_at(timestamptz)`);
  assert.ok((await rows(db, `select public.run_jobs() as r`))[0].r);
});

test("ถอด migration 0064 ได้สะอาด", async () => {
  const db = await base();
  await db.exec(`create table if not exists app_private.migrations (name text primary key)`);
  // 0066 ใช้สิทธิ์ HR จาก 0064 จึงต้องถอดก่อน
  for (const f of ["0066_hr_register_warnings_down", "0064_mou_documents_down"]) await db.exec(fs.readFileSync(new URL(`../scripts/rollback/${f}.sql`, import.meta.url), "utf8"));
  assert.ok((await rows(db, `select public.run_jobs() as r`))[0].r);
  assert.equal((await rows(db, `select proname from pg_proc where proname like '%mou_doc%' or proname like '%hr_%access%'`)).length, 0);
});
