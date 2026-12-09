// ทดสอบการใช้คนร่วมกัน 2 คลัง (ภาพรวมพอไม่พอ + แนวทางดึงคน) · ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import { adviceText, groupPlan, peerWarehouses, poolFor, pullAdvice, pullViewWarehouses } from "../src/lib/pull-group.ts";

const P = (id, home, status, skills, booked_to = null, booked_skill = null) => ({
  user_id: id, employee_code: id, name: id, nickname: null, emp_position: null, warehouse_id: home, warehouse_code: home.toUpperCase(),
  shift_code: "D8", start_min: 480, status, reason: null, skills, booking_id: booked_to ? `b-${id}` : null, booked_to, booked_to_code: booked_to?.toUpperCase() ?? null, booked_skill,
});
const R = (skill, required, complete = true) => ({ skill_name: skill, skill_order: 1, fte: required, required: complete ? required : null, complete, missing: complete ? null : "ยังไม่กรอกยอดงาน" });
const B = (user, to, skill) => ({ id: user, work_date: "2026-12-09", shift: "morning", user_id: user, from_warehouse_id: null, to_warehouse_id: to, skill_name: skill, status: "booked", break_time: null, booked_at: "" });
const board = (wh, reqs, bookings = []) => ({ wh, code: wh.toUpperCase(), reqs, bookings });

test("poolFor: มองสถานะจากคลังปลายทาง (จองเข้าคลังนี้ / คลังอื่นจองไป)", () => {
  const pool = [P("a", "wh5", "booked_here", ["RT"], "wh5", "RT"), P("b", "wh32", "busy", ["RT"], "wh32", "RT"), P("c", "wh5", "ready", ["RT"])];
  const v = poolFor(pool, "wh32");
  assert.deepEqual(v.map((p) => p.status), ["busy", "booked_here", "ready"]);
  assert.equal(v[0].reason, "ถูกจองโดย WH5");
});

test("ภาพรวม 2 คลัง: แต่ละคลังต้องการกี่คน + คนทั้ง 2 คลังรวมกันพอไหม", () => {
  // WH5 ต้องการ RT 3 · WH32 ต้องการ RT 1 → รวม 4 · มีคน RT ว่าง 3 (WH5 1, WH32 2) + WH5 จองไว้แล้ว 1 = 4 → พอ
  const pool = [P("a", "wh5", "ready", ["RT"]), P("b", "wh32", "ready", ["RT"]), P("c", "wh32", "ready", ["RT"]), P("d", "wh32", "booked_here", ["RT"], "wh5", "RT")];
  const g = groupPlan([board("wh5", [R("RT", 3)], [B("d", "wh5", "RT")]), board("wh32", [R("RT", 1)])], pool);
  assert.deepEqual(g.perWh.map((w) => [w.code, w.need, w.booked, w.waiting, w.filled]), [["WH5", 3, 1, 2, true], ["WH32", 1, 0, 1, true]]);
  assert.equal(g.need, 4);
  assert.equal(g.booked, 1);
  assert.equal(g.free, 3);
  assert.deepEqual([g.lack.need, g.lack.fill, g.lack.short], [4, 4, 0]);
  assert.equal(g.partial, false);
});

test("ภาพรวม: คนที่คลังอื่นในกลุ่มจองไว้ นับเป็นคนของกลุ่ม (ลงได้เฉพาะทักษะที่จอง) · ขาดเมื่อรวมแล้วไม่พอ", () => {
  // โหลดคลังกลางจากมุม WH5: คนที่ WH32 จองไว้เป็น busy → ต้องนับให้ WH32
  const pool = [P("a", "wh32", "busy", ["RT", "OP"], "wh32", "RT"), P("b", "wh5", "ready", ["OP"])];
  const g = groupPlan([board("wh5", [R("OP", 2)]), board("wh32", [R("RT", 1)], [B("a", "wh32", "RT")])], pool);
  assert.deepEqual(g.lack.rows, [{ skill: "OP", need: 2, have: 1, short: 1 }, { skill: "RT", need: 1, have: 1, short: 0 }]);
  assert.equal(g.lack.short, 1, "a ถูกจองเป็น RT แล้ว ไปลง OP ไม่ได้");
});

test("ภาพรวม: คลังที่ยังไม่กรอกยอดงาน ไม่ทำให้ของอีกคลังหาย (บอกว่ายังไม่ครบ)", () => {
  const g = groupPlan([board("wh5", [R("RT", 2)]), board("wh32", [R("RT", null, false)])], [P("a", "wh5", "ready", ["RT"])]);
  assert.equal(g.need, null);
  assert.equal(g.partial, true);
  assert.deepEqual([g.lack.need, g.lack.short], [2, 1]);
  assert.equal(g.perWh[1].filled, false);
});

test("แนะนำ: คนคลังตัวเองพอ → ใช้คนตัวเอง", () => {
  const a = pullAdvice([board("wh5", [R("RT", 1)]), board("wh32", [R("RT", 0)])], [P("a", "wh5", "ready", ["RT"]), P("b", "wh32", "ready", ["RT"])], "wh5");
  assert.deepEqual(a, [{ skill: "RT", waiting: 1, own: 1, borrow: [], short: 0, contact: [] }]);
  assert.equal(adviceText(a[0], "WH5"), "ใช้คนว่างของ WH5 ได้ (ว่าง 1 คน)");
});

test("แนะนำ: คนตัวเองไม่พอ แต่อีกคลังเหลือ → ขอจากอีกคลัง (หักที่อีกคลังต้องใช้เองก่อน)", () => {
  // WH5 ต้องการ RT 3 มีคนตัวเอง 1 · WH32 มีคนว่าง RT 3 แต่ต้องใช้เอง 1 → เหลือ 2 → ขอได้ 2 พอดี
  const pool = [P("a", "wh5", "ready", ["RT"]), P("b", "wh32", "ready", ["RT"]), P("c", "wh32", "ready", ["RT"]), P("d", "wh32", "ready", ["RT"])];
  const [a] = pullAdvice([board("wh5", [R("RT", 3)]), board("wh32", [R("RT", 1)])], pool, "wh5");
  assert.deepEqual(a.borrow, [{ wh: "wh32", code: "WH32", n: 2, spare: 2, unsure: false }]);
  assert.equal(a.short, 0);
  assert.equal(adviceText(a, "WH5"), "คนว่างของ WH5 มี 1 คน ไม่พอ · ขอจาก WH32 2 คน (WH32 ยังเหลือ 2)");
});

test("แนะนำ: ภาพรวมไม่พอ → ติดต่ออีกคลัง", () => {
  // WH32 มีคนว่าง 1 แต่ต้องใช้เองครบ → ขอไม่ได้ · WH5 ขาด 2
  const pool = [P("b", "wh32", "ready", ["RT"])];
  const [a] = pullAdvice([board("wh5", [R("RT", 2)]), board("wh32", [R("RT", 1)])], pool, "wh5");
  assert.deepEqual([a.own, a.borrow.length, a.short, a.contact], [0, 0, 2, ["WH32"]]);
  assert.match(adviceText(a, "WH5"), /ภาพรวมทุกคลังยังขาด 2 คน · ติดต่อ WH32/);
});

test("แนะนำ: อีกคลังยังไม่กรอกยอดงาน → ขอได้แต่ให้ติดต่อก่อน · ทักษะที่จองครบแล้วไม่แสดง", () => {
  const pool = [P("b", "wh32", "ready", ["RT"]), P("x", "wh5", "booked_here", ["OP"], "wh5", "OP")];
  const a = pullAdvice([board("wh5", [R("RT", 1), R("OP", 1)], [B("x", "wh5", "OP")]), board("wh32", [R("RT", null, false)])], pool, "wh5");
  assert.equal(a.length, 1, "OP จองครบแล้ว");
  assert.deepEqual(a[0].borrow, [{ wh: "wh32", code: "WH32", n: 1, spare: 1, unsure: true }]);
  assert.deepEqual(a[0].contact, ["WH32"]);
  assert.match(adviceText(a[0], "WH5"), /WH32 ยังไม่กรอกยอดงาน ควรโทรถามก่อน/);
});

test("คลังที่เลือกดูได้: หัวหน้าเห็นคลังอื่นในหน่วยงานเดียวกันที่ใช้ระบบดึงคน · หน่วยงานอื่นไม่เห็น", () => {
  const W = (id, unit, is_active = true) => ({ id, code: id.toUpperCase(), unit_id: unit, is_active });
  const all = [W("wh32", "wha"), W("wh5", "wha"), W("wh5s", "shop"), W("old", "wha", false)];
  const pull = new Set(["wha"]);
  assert.deepEqual(pullViewWarehouses(all, ["wh5"], false, pull).map((w) => w.id), ["wh5", "wh32"]);
  assert.deepEqual(pullViewWarehouses(all, ["wh5s"], false, pull).map((w) => w.id), ["wh5s"], "หน้าร้านไม่ใช้ Pull เห็นแค่ของตัวเอง");
  assert.deepEqual(pullViewWarehouses(all, [], true, pull).map((w) => w.id), ["wh5", "wh5s", "wh32"]);
  assert.deepEqual(peerWarehouses(all, pull, "wh32").map((w) => w.id), ["wh5", "wh32"]);
  assert.deepEqual(peerWarehouses(all, pull, "wh5s").map((w) => w.id), ["wh5s"]);
});
