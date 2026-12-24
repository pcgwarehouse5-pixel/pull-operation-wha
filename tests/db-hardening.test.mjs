// 0053: ความปลอดภัยและกฎสิทธิ์แบบคำนวณครั้งเดียว (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { U, WH5, WH32, as, rows, setup } from "./helpers.mjs";

const db = await setup();
const n = async (uid, sql) => as(db, uid, async () => (await rows(db, sql)).length);

test("บัญชีที่ไม่ผูกพนักงาน หรือลาออกแล้ว อ่านข้อมูลกลางไม่ได้", async () => {
  const ghost = "00000000-0000-0000-0000-0000000000aa";
  await db.query(`insert into auth.users (id, email) values ($1, 'ghost@example.com')`, [ghost]);
  for (const t of ["app_settings", "dropdown_options", "warehouses"]) {
    assert.ok((await n(U.emp5, `select 1 from public.${t}`)) > 0, `พนักงานอ่าน ${t} ได้ตามเดิม`);
    assert.equal(await n(ghost, `select 1 from public.${t}`), 0, `บัญชีลอยอ่าน ${t} ไม่ได้`);
  }
  await db.query(`update public.profiles set status = 'resigned' where id = $1`, [U.emp32]);
  assert.equal(await n(U.emp32, `select 1 from public.app_settings`), 0);
  await db.query(`update public.profiles set status = 'active' where id = $1`, [U.emp32]);
});

test("ผู้ใช้ทั่วไปล้างทั้งตารางหรือสร้างทริกเกอร์ไม่ได้", async () => {
  const bad = await rows(db, `select table_name, privilege_type from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')`);
  assert.deepEqual(bad, []);
});

test("ชุดคลังที่ดูแล = เช็กทีละคลังด้วยกฎเดิม ทุกบทบาท", async () => {
  for (const [who, uid] of Object.entries(U)) {
    const r = await as(db, uid, () => rows(db, `select w.id, public.can_supervise_warehouse(w.id) a, w.id in (select public.supervised_warehouse_ids()) b,
      (public.can_supervise_warehouse(w.id) or public.can_view_pull_warehouse(w.id)) c, w.id in (select public.pull_view_warehouse_ids()) d
      from (values ('${WH5}'::uuid), ('${WH32}'::uuid)) w(id)`));
    for (const x of r) assert.deepEqual([x.a, x.c], [x.b, x.d], `${who} ${x.id}`);
  }
});

test("คนไม่ล็อกอินเรียกฟังก์ชันใหม่ไม่ได้", async () => {
  for (const f of ["supervised_warehouse_ids", "pull_view_warehouse_ids", "note_visible_user_ids"])
    await assert.rejects(as(db, null, () => db.query(`select * from public.${f}()`)), /permission denied/);
});
