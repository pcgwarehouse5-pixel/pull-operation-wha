// ทดสอบสถิติจองคน & คนเหลือ (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { positionStats, roundPoints, skillStats } from "../src/lib/pull-stats.ts";

const P = (id, pos, status, skills, wh = "w5") => ({ user_id: id, employee_code: id, name: id, nickname: null, emp_position: pos, warehouse_id: wh, warehouse_code: wh, shift_code: "D8", start_min: 480, status, reason: null, skills, booking_id: null, booked_to: null, booked_to_code: null, booked_skill: null });
const R = (skill, required, order = 1) => ({ skill_name: skill, skill_order: order, fte: required, required, complete: required !== null, missing: required === null ? "ยังไม่กรอกยอดงาน" : null });
const B = (user, skill, wh = "w5") => ({ id: user + skill, work_date: "2026-12-01", shift: "morning", user_id: user, from_warehouse_id: wh, to_warehouse_id: wh, skill_name: skill, status: "booked", break_time: null, booked_at: "" });

const day1 = {
  date: "2026-12-01", shift: "morning",
  pool: [P("a", "RT", "booked_here", ["RT รับ"]), P("b", "RT", "ready", ["RT รับ"]), P("c", "RT", "busy", ["RT รับ"], "w32"), P("d", "RT", "unavailable", ["RT รับ"]), P("e", "แอดมิน", "ready", ["แอดมิน"]), P("f", "OP", "ready", ["OP ลาก"])],
  boards: [{ wh: "w5", reqs: [R("RT รับ", 3), R("OP ลาก", 1, 2)], bookings: [B("a", "RT รับ")] }, { wh: "w32", reqs: [R("RT รับ", 1)], bookings: [B("c", "RT รับ", "w32")] }],
};
const day2 = {
  date: "2026-12-02", shift: "morning",
  pool: [P("a", "RT", "ready", ["RT รับ"]), P("b", "RT", "ready", ["RT รับ"])],
  boards: [{ wh: "w5", reqs: [R("RT รับ", null), R("OP ลาก", 0, 2)], bookings: [] }],
};

test("ตามตำแหน่งของพนักงาน: นับคนละครั้ง ไม่นับคนลา/หยุด และคนที่ไม่มีทักษะบนบอร์ด · รอบที่ไม่มีคนนับเป็น 0", () => {
  const s = positionStats([day1, day2], null);
  assert.deepEqual(s.map((x) => x.position), ["RT", "OP"]);
  const rt = s[0];
  assert.equal(rt.rounds, 2);
  assert.equal(rt.avgWorking, 2.5, "รอบ 1: a b c (d ลา) · รอบ 2: a b");
  assert.equal(rt.avgBooked, 1, "รอบ 1: a (คลังนี้) + c (คลังอื่น) · รอบ 2: 0");
  assert.equal(rt.avgLeft, 1.5);
  assert.equal(rt.minLeft, 1);
  assert.equal(rt.maxLeft, 2);
  assert.equal(rt.usePct, 40);
  const op = s[1];
  assert.deepEqual([op.rounds, op.avgWorking, op.avgLeft, op.minLeft], [2, 0.5, 0.5, 0]);
});

test("เลือกคลังเดียว: นับเฉพาะพนักงานต้นสังกัดคลังนั้น", () => {
  const s = positionStats([day1], "w5");
  assert.equal(s.find((x) => x.position === "RT").avgWorking, 2, "c สังกัด w32 ไม่นับ");
});

test("รายรอบ: เข้ากะ = จองแล้ว + เหลือ", () => {
  assert.deepEqual(roundPoints([day1, day2], null).map((p) => [p.working, p.booked, p.left]), [[4, 2, 2], [2, 0, 2]]);
});

test("ตามการ์ดตำแหน่ง: ต้องการรวมทุกคลัง · ต้องการเฉลี่ยเฉพาะรอบที่คำนวณได้ · นับรอบที่ขาด", () => {
  const s = skillStats([day1, day2]);
  assert.deepEqual(s[0], { skill: "RT รับ", rounds: 2, known: 1, avgNeed: 4, avgBooked: 1, shortRounds: 1, shortPeople: 2 });
  assert.deepEqual(s[1], { skill: "OP ลาก", rounds: 2, known: 2, avgNeed: 0.5, avgBooked: 0, shortRounds: 1, shortPeople: 1 });
});
