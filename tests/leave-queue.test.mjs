// ทดสอบคิวอนุมัติใบลา: ลำดับวันลา และป้ายความเร่งด่วน (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelInfo, defaultHistoryRange, leaveDue, matchesLeave, sortLeaveQueue } from "../src/lib/leave-queue.ts";

const row = (id, start_date, end_date = start_date, created_at = "2026-11-01T00:00:00Z") => ({ id, start_date, end_date, created_at });

test("เรียงจากวันลาก่อนไปวันลาหลัง ข้ามเดือนและข้ามปีได้", () => {
  const list = [row("jan", "2027-01-02"), row("dec", "2026-12-01"), row("nov", "2026-11-25"), row("past", "2026-11-10")];
  assert.deepEqual(sortLeaveQueue(list).map((r) => r.id), ["past", "nov", "dec", "jan"]);
  assert.equal(list[0].id, "jan", "ไม่แก้ลำดับของรายการเดิม");
});

test("วันเริ่มลาเท่ากัน: จบก่อนขึ้นก่อน แล้วตามเวลาที่ยื่น", () => {
  const list = [
    row("long", "2026-11-25", "2026-11-28"),
    row("late", "2026-11-25", "2026-11-25", "2026-11-03T00:00:00Z"),
    row("early", "2026-11-25", "2026-11-25", "2026-11-02T00:00:00Z"),
  ];
  assert.deepEqual(sortLeaveQueue(list).map((r) => r.id), ["early", "late", "long"]);
});

test("ป้ายความเร่งด่วนเทียบกับวันนี้", () => {
  const t = "2026-11-21";
  const d = (s, e = s) => leaveDue(s, e, t);
  assert.deepEqual(d("2026-11-12"), { kind: "overdue", text: "เลยมาแล้ว 9 วัน", level: "urgent" });
  assert.deepEqual(d("2026-11-18", "2026-11-20"), { kind: "overdue", text: "เลยมาแล้ว 1 วัน", level: "urgent" }, "นับจากวันสุดท้ายของใบลา");
  assert.equal(d("2026-11-20", "2026-11-24").kind, "ongoing");
  assert.equal(d("2026-11-20", "2026-11-21").kind, "ongoing", "วันนี้เป็นวันสุดท้าย");
  assert.deepEqual(d("2026-11-21", "2026-11-23"), { kind: "today", text: "ลาวันนี้", level: "urgent" });
  assert.deepEqual(d("2026-11-22"), { kind: "tomorrow", text: "ลาพรุ่งนี้", level: "soon" });
  assert.deepEqual(d("2026-11-24"), { kind: "soon", text: "อีก 3 วัน", level: "soon" });
  assert.deepEqual(d("2026-11-25"), { kind: "later", text: "อีก 4 วัน", level: "normal" });
  assert.equal(leaveDue("2027-01-01", "2027-01-01", "2026-12-31").kind, "tomorrow", "ข้ามปี");
});

test("ประวัติ: ช่วงเริ่มต้นเมื่อวาน–วันนี้ ข้ามเดือนและข้ามปีได้", () => {
  assert.deepEqual(defaultHistoryRange("2026-12-19"), { from: "2026-12-18", to: "2026-12-19" });
  assert.deepEqual(defaultHistoryRange("2027-01-01"), { from: "2026-12-31", to: "2027-01-01" });
});

test("ประวัติ: ค้นหาชื่อ ชื่อเล่น รหัส หลายคำ ไม่สนตัวพิมพ์", () => {
  const f = ["D0001", "ผู้ทดลอง", "ตัวอย่าง", null, "RT", "ป่วย"];
  for (const q of ["", "  ", "ทดลอง", "d0001", "rt ผู้ทดลอง", "ผู้ทดลอง ตัวอย่าง", "ป่วย"]) assert.ok(matchesLeave(q, f), q);
  assert.equal(matchesLeave("ทดลอง พักผ่อน", f), false);
});

test("ประวัติ: บอกว่าใครยกเลิก", () => {
  const act = (action, actor_name, created_at, note = null) => ({ action, actor_name, created_at, note });
  const ok = act("approve", "หัวหน้า ก", "2026-12-01T01:00:00Z");
  assert.equal(cancelInfo([ok]), null);
  assert.deepEqual(cancelInfo([ok, act("cancel", "หัวหน้า ข", "2026-12-02T01:00:00Z", "งานด่วน")]), { by: "หัวหน้า ข", at: "2026-12-02T01:00:00Z", reason: "งานด่วน", how: "approver" });
  const req = act("cancel_request", "พนักงาน", "2026-12-02T01:00:00Z", "ไม่ไปแล้ว");
  assert.equal(cancelInfo([req]).how, "self");
  assert.deepEqual(cancelInfo([act("cancel_approve", "หัวหน้า ข", "2026-12-03T01:00:00Z"), ok, req]), { by: "หัวหน้า ข", at: "2026-12-03T01:00:00Z", reason: "ไม่ไปแล้ว", how: "request" });
});
