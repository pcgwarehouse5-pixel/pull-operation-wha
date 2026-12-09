// ทดสอบตัวเลขหน้าสรุปกำลังพล (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize, hhmm, onBoard, mergeBoards } from "../src/lib/pull.ts";

const P = (code, status, skills) => ({ user_id: code, employee_code: code, name: code, nickname: null, emp_position: null, warehouse_id: "w", warehouse_code: "W", shift_code: "D8", start_min: 480, status, reason: null, skills, booking_id: null, booked_to: null, booked_to_code: null, booked_skill: null });
const B = (user, skill, status = "booked") => ({ id: user, work_date: "2026-11-08", shift: "morning", user_id: user, from_warehouse_id: "w", to_warehouse_id: "w", skill_name: skill, status, break_time: null, booked_at: "" });
const R = (skill, required, complete = true) => ({ skill_name: skill, skill_order: 1, fte: required, required: complete ? required : null, complete, missing: complete ? null : "ยังไม่กรอกยอดงาน" });

test("สรุปต่อทักษะ: ต้องการ/จองแล้ว/รอจอง/คนเหลือ/อัตราการจอง", () => {
  const pool = [P("a", "ready", ["RT"]), P("b", "ready", ["RT", "Checker"]), P("c", "booked_here", ["RT"]), P("d", "busy", ["RT"]), P("e", "unavailable", ["RT"]), P("f", "ready", ["Checker"])];
  const s = summarize([R("RT", 5), R("Checker", 1)], pool, [B("c", "RT"), B("x", "RT", "cancelled")]);
  assert.deepEqual(s.rows[0], { skill: "RT", total: 4, need: 5, booked: 1, waiting: 4, left: 2, rate: 20 });
  assert.deepEqual(s.rows[1], { skill: "Checker", total: 2, need: 1, booked: 0, waiting: 1, left: 2, rate: 0 });
  assert.equal(s.total, 4, "จองแล้ว 1 + เหลือ 3 · คนหลายทักษะนับครั้งเดียว · ไม่นับคนไม่พร้อมและคนที่คลังอื่นจองไป");
  assert.equal(s.need, 6);
  assert.equal(s.booked, 1, "ไม่นับรายการที่ยกเลิกแล้ว");
  assert.equal(s.waiting, 5);
  assert.equal(s.left, 3);
  assert.equal(s.rate, 17);
});

test("สรุป: ยังคำนวณไม่ได้ = ไม่มีตัวเลข / จองเกินไม่ติดลบ / ต้องการ 0 = ครบ 100%", () => {
  const s = summarize([R("RT", null, false), R("OP", 1), R("CT", 0)], [P("a", "ready", ["OP"])], [B("a", "OP"), B("b", "OP")]);
  assert.equal(s.rows[0].need, null);
  assert.equal(s.rows[0].waiting, null);
  assert.equal(s.rows[0].rate, null);
  assert.equal(s.rows[1].waiting, 0, "จองเกินที่ต้องการ = รอจอง 0");
  assert.equal(s.rows[1].rate, 100);
  assert.equal(s.rows[2].rate, 100);
  assert.equal(s.need, null, "มีทักษะที่ยังไม่รู้ = รวมแสดง —");
  assert.equal(s.waiting, null);
});

test("เวลาเข้างาน", () => {
  assert.equal(hhmm(480), "08:00");
  assert.equal(hhmm(1230), "20:30");
  assert.equal(hhmm(1500), "01:00");
  assert.equal(hhmm(null), "—");
});

test("นับเฉพาะคนและการจองของตำแหน่งบนบอร์ด · กำลังคนทั้งหมด = จองแล้ว + เหลือ", () => {
  // g มีแต่ทักษะที่ไม่อยู่บนบอร์ด (เช่น แอดมิน) → ไม่นับ · การจองทักษะนอกบอร์ดไม่นับ
  const pool = [P("a", "ready", ["RT"]), P("c", "booked_here", ["RT"]), P("d", "busy", ["Checker"]), P("g", "ready", ["แอดมิน"]), P("h", "booked_here", ["แอดมิน"])];
  const s = summarize([R("RT", 2), R("Checker", 1)], pool, [B("c", "RT"), B("h", "แอดมิน")]);
  assert.equal(s.booked, 1);
  assert.equal(s.elsewhere, 1);
  assert.equal(s.left, 1);
  assert.equal(s.total, s.booked + s.left, "กำลังคนทั้งหมด = จองแล้ว + คนคงเหลือ (ไม่นับคนที่คลังอื่นจองไป)");
  assert.deepEqual(onBoard(pool, ["RT", "Checker"]).map((p) => p.user_id), ["a", "c", "d"]);
});

test("รวมทุกคลัง: ตำแหน่งชื่อเดียวกันรวมยอด · คลังไหนยังไม่รู้ = ยังไม่รู้ · คนที่คลังอื่นจองนับเป็นจองแล้ว", () => {
  const Rq = (skill, order, required, complete = true) => ({ ...R(skill, required, complete), skill_order: order });
  const w5 = { reqs: [Rq("OP", 1, 2), Rq("RT D", 2, 1), Rq("Picker", 3, null, false)], bookings: [B("a", "OP")] };
  const w32 = { reqs: [Rq("OP", 1, 3), Rq("RT E", 2, 2)], bookings: [B("b", "RT E")] };
  const pool = [P("a", "busy", ["OP"]), P("b", "booked_here", ["RT E"]), P("c", "ready", ["OP", "RT D"])];
  const m = mergeBoards([w5, w32], pool);
  assert.deepEqual(m.reqs.map((q) => [q.skill_name, q.required]), [["OP", 5], ["RT D", 1], ["RT E", 2], ["Picker", null]]);
  assert.equal(m.pool.find((p) => p.user_id === "a").status, "booked_here");
  const s = summarize(m.reqs, m.pool, m.bookings);
  assert.equal(s.booked, 2);
  assert.equal(s.elsewhere, 0, "ภาพรวมทุกคลังไม่มีคลังอื่น");
  assert.equal(s.left, 1);
  assert.equal(s.total, 3);
  assert.equal(s.need, null, "มีตำแหน่งที่ยังคำนวณไม่ได้");
});
