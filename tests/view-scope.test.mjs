// ทดสอบมุมมองของผู้ดูแลระบบสูงสุด: สลับหน่วยงาน ดูในมุมมองพนักงาน และตัวกันการบันทึก (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { applyView, canViewAs, inScope } from "../src/lib/view-scope.ts";
import { guardedFetch, setViewOnly, viewOnlyAllows } from "../src/lib/view-only.ts";
import { hideUnpublished, monthsBetween } from "../src/lib/my-data-mask.ts";

const units = [
  { id: "u-wha", code: "WHA", name: "WHA", modules: ["pull"], is_default: true },
  { id: "u-shop", code: "SHOP5", name: "หน้าร้าน", modules: ["leave_hours", "shop_forms"], is_default: false },
];
const warehouses = [
  { id: "w5", code: "WH5", unit_id: "u-wha" },
  { id: "w32", code: "WH32", unit_id: "u-wha" },
  { id: "w5s", code: "WH5S", unit_id: "u-shop" },
];
const person = (role, warehouse_id, status = "active") => ({ id: `${role}-${warehouse_id}`, role, warehouse_id, status });
const admin = person("super_admin", null);
const base = (profile) => ({ profile, warehouses, myWarehouseIds: profile.warehouse_id ? [profile.warehouse_id] : [], units, modules: ["leave_hours", "pull", "shop_forms"] });
const isGlobal = (r) => !["employee", "supervisor", "admin"].includes(r);
const codes = (v) => v.warehouses.map((w) => w.code);

test("ทุกหน่วยงาน: ไม่กรองอะไร", () => {
  const v = applyView(base(admin), null, null, isGlobal);
  assert.equal(v.scope, null);
  assert.deepEqual(codes(v), ["WH5", "WH32", "WH5S"]);
  assert.ok(inScope(v.scope, "w5") && inScope(v.scope, null));
});

test("ดูหน้าร้าน: เหลือคลังหน้าร้าน ไม่มี Pull และไม่รวมคนไม่มีคลัง", () => {
  const v = applyView(base(admin), "u-shop", null, isGlobal);
  assert.deepEqual(codes(v), ["WH5S"]);
  assert.deepEqual(v.modules, ["leave_hours", "shop_forms"]);
  assert.equal(v.profile.role, "super_admin");
  assert.ok(inScope(v.scope, "w5s"));
  assert.ok(!inScope(v.scope, "w5") && !inScope(v.scope, null));
});

test("ดู WHA: ไม่เห็นหน้าร้าน แต่รวมคนส่วนกลางที่ไม่มีคลัง", () => {
  const v = applyView(base(admin), "u-wha", null, isGlobal);
  assert.deepEqual(codes(v), ["WH5", "WH32"]);
  assert.ok(inScope(v.scope, null) && !inScope(v.scope, "w5s"));
});

test("คนที่ไม่ใช่ผู้ดูแลระบบสูงสุด สลับมุมมองไม่ได้แม้มีค่าค้างในเครื่อง", () => {
  for (const role of ["employee", "supervisor", "admin", "dept_manager", "gm"]) {
    const b = base(person(role, "w5"));
    const v = applyView(b, "u-shop", { profile: person("employee", "w5s"), warehouseIds: ["w5s"] }, isGlobal);
    assert.equal(v.profile, b.profile);
    assert.equal(v.scope, null);
    assert.equal(v.viewAs, null);
    assert.deepEqual(codes(v), ["WH5", "WH32", "WH5S"]);
  }
});

test("หน่วยงานที่ถูกลบไปแล้ว = กลับไปดูทุกหน่วยงาน", () => {
  assert.equal(applyView(base(admin), "u-gone", null, isGlobal).scope, null);
});

test("มุมมองพนักงาน: เปลี่ยนเป็นคนนั้น และเห็นเฉพาะคลังของเขาในหน่วยงานนั้น", () => {
  const p = person("supervisor", "w5s");
  const v = applyView(base(admin), "u-shop", { profile: p, warehouseIds: ["w5s", "w5"] }, isGlobal);
  assert.equal(v.profile, p);
  assert.deepEqual(v.myWarehouseIds, ["w5s"]);
  assert.deepEqual(v.scope, { ids: ["w5s"], noWarehouse: false });
});

test("เปิดมุมมองได้เฉพาะคนที่ทำงานอยู่ของหน้าร้าน ไม่รวม WHA และผู้ดูแลระบบ", () => {
  const [wha, shop] = units;
  assert.ok(canViewAs(person("employee", "w5s"), shop, warehouses));
  assert.ok(!canViewAs(person("employee", "w5s", "resigned"), shop, warehouses));
  assert.ok(!canViewAs(person("super_admin", "w5s"), shop, warehouses));
  assert.ok(!canViewAs(person("employee", "w5"), shop, warehouses));
  assert.ok(!canViewAs(person("employee", "w5"), wha, warehouses));
  assert.ok(!canViewAs(person("employee", "w5s"), null, warehouses));
  const v = applyView(base(admin), "u-shop", { profile: person("employee", "w5"), warehouseIds: ["w5"] }, isGlobal);
  assert.equal(v.viewAs, null, "คนละหน่วยงาน ใช้ไม่ได้");
});

const API = "https://x.supabase.co";
test("โหมดดูอย่างเดียว: อ่านได้ บันทึกไม่ได้", () => {
  const ok = (p, m = "POST") => assert.ok(viewOnlyAllows(API + p, m), `ควรได้: ${m} ${p}`);
  const no = (p, m = "POST") => assert.ok(!viewOnlyAllows(API + p, m), `ควรกัน: ${m} ${p}`);
  ok("/rest/v1/profiles?select=*", "GET");
  ok("/rest/v1/leave_requests?select=id", "HEAD");
  ok("/rest/v1/rpc/warehouse_attendance?user_id=eq.1");
  ok("/rest/v1/rpc/leave_balance");
  ok("/storage/v1/object/sign/avatars");
  ok("/auth/v1/token?grant_type=refresh_token");
  ok("/auth/v1/logout?scope=local");
  for (const m of ["POST", "PATCH", "PUT", "DELETE"]) no("/rest/v1/profiles?id=eq.1", m);
  for (const f of ["punch", "submit_leave", "cancel_leave", "cancel_approved_leave", "request_correction", "cancel_correction", "decide_leave", "decide_ot", "decide_correction", "apply_shifts", "set_user_access", "mark_notifications_read", "log_login", "my_attendance", "my_ot", "not_yet_invented"])
    no(`/rest/v1/rpc/${f}`);
  no("/storage/v1/object/leave-attachments/a.jpg");
  no("/storage/v1/object/sign/leave-attachments/a.jpg");
  no("/storage/v1/object/avatars/a.jpg");
  no("/storage/v1/object/avatars", "DELETE");
  no("/storage/v1/object/authenticated/leave-attachments/a.jpg", "GET");
  no("/auth/v1/user", "PUT");
  no("/auth/v1/token?grant_type=password");
});

test("ตัวกันคำขอ: ปิด = ส่งปกติ / เปิด = ตอบปฏิเสธโดยไม่ส่งออกเครื่อง", async () => {
  const real = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (u) => (sent.push(String(u)), new Response("{}"));
  try {
    await guardedFetch(`${API}/rest/v1/rpc/punch`, { method: "POST" });
    assert.equal(sent.length, 1);
    setViewOnly(true);
    const r = await guardedFetch(`${API}/rest/v1/rpc/punch`, { method: "POST" });
    assert.equal(r.status, 403);
    assert.match((await r.json()).message, /อ่านอย่างเดียว/);
    const r2 = await guardedFetch(new Request(`${API}/rest/v1/profiles`, { method: "POST", body: "{}" }));
    assert.equal(r2.status, 403);
    assert.equal(sent.length, 1, "ไม่มีคำขอออกไป");
    await guardedFetch(`${API}/rest/v1/profiles`);
    assert.equal(sent.length, 2);
  } finally {
    setViewOnly(false);
    globalThis.fetch = real;
  }
});

test("ฟอร์มที่บันทึกคลังทั้งชุดต้องใช้ทุกคลัง (กันคลังของอีกหน่วยงานหาย)", () => {
  const users = fs.readFileSync(new URL("../src/app/users/UsersPage.tsx", import.meta.url), "utf8");
  assert.match(users, /isGlobal\(me\.role\) \? allWarehouses/);
  const rules = fs.readFileSync(new URL("../src/components/RulesManager.tsx", import.meta.url), "utf8");
  assert.equal(rules.match(/allWarehouses: warehouses/g).length, 2);
});

test("กะของเดือนที่ยังไม่ประกาศถูกซ่อนในมุมมองพนักงาน", () => {
  assert.deepEqual(monthsBetween("2026-11-30", "2027-01-02"), ["2026-11", "2026-12", "2027-01"]);
  const rows = [
    { work_date: "2026-11-30", shift_code: "STD1", shift_start: "a", shift_end: "b", first_in: "x" },
    { work_date: "2026-12-01", shift_code: "STD1", shift_start: "a", shift_end: "b", first_in: "y" },
  ];
  const out = hideUnpublished(rows, new Set(["2026-11"]));
  assert.equal(out[0].shift_code, "STD1");
  assert.deepEqual(out[1], { work_date: "2026-12-01", shift_code: null, shift_start: null, shift_end: null, first_in: "y" });
});
