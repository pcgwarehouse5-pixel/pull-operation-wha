// ทดสอบการแปลงลายเซ็นเป็นลายเส้น และวันที่ต้องมีลายเซ็นในใบลงเวลา
import { test } from "node:test";
import assert from "node:assert/strict";
import { PAD_H, PAD_W, SIG_PAD, penWidth, signatureProblem, strokePath, toSignature } from "../src/lib/signature.ts";
import { buildDays, needsSign } from "../src/lib/timesheet.ts";

const wave = (n, x0, y0, w, h, turns = 4) => Array.from({ length: n }, (_, i) => ({ x: x0 + (w * i) / (n - 1), y: y0 + (h / 2) * (1 + Math.sin((i / (n - 1)) * Math.PI * 2 * turns)) }));
const DB_CHECK = /^M[0-9MLQ ]+$/; // ตรงกับ check ในฐานข้อมูล

test("ลายเซ็น: ยังไม่เซ็น / จุดเดียว / ขีดตรง = ยังใช้ไม่ได้ · ลายเซ็นปกติใช้ได้", () => {
  assert.equal(signatureProblem([]), "empty");
  assert.equal(signatureProblem([[]]), "empty");
  assert.equal(signatureProblem([[{ x: 10, y: 10 }]]), "small");
  assert.equal(signatureProblem([[{ x: 20, y: 100 }, { x: 560, y: 102 }]]), "small", "ขีดตรงเส้นเดียว");
  assert.equal(signatureProblem([wave(80, 100, 60, 300, 120)]), null);
});

test("ลายเซ็น: เซ็นตัวเล็กหรือใหญ่ ได้ขนาดเท่ากัน · ตัดขอบว่าง · ผ่านเงื่อนไขฐานข้อมูล", () => {
  const big = toSignature([wave(200, 0, 0, PAD_W, PAD_H)]);
  const small = toSignature([wave(200, 300, 100, PAD_W / 3, PAD_H / 3)]);
  assert.deepEqual([big.width, big.height], [small.width, small.height]);
  for (const s of [big, small]) {
    assert.match(s.path, DB_CHECK);
    assert.ok(s.width <= 600 && s.height <= 240 && s.path.length >= 20);
    const nums = s.path.match(/\d+/g).map(Number);
    assert.ok(Math.max(...nums) <= 600 && Math.min(...nums) >= 0, "ไม่มีจุดหลุดกรอบ");
  }
});

test("ลายเซ็น: ขีดเยอะมากก็ไม่เกิน 16,000 ตัวอักษร · จุดบนตัวอักษรไม่หาย", () => {
  const many = Array.from({ length: 40 }, (_, i) => wave(600, i * 5, i * 3, 380, 140, 9));
  const s = toSignature(many);
  assert.ok(s.path.length <= 16000, String(s.path.length));
  assert.match(s.path, DB_CHECK);
  assert.equal(strokePath([{ x: 5, y: 6 }], 4), "M5 6L5 6");
});

test("ลายเซ็น: เส้นหนาเท่ากันบนกระดาษ ไม่ว่าลายเซ็นกว้างหรือสูง", () => {
  const mm = (s, w, h) => penWidth(s, w, h) * Math.min(w / (s.width + SIG_PAD * 2), h / (s.height + SIG_PAD * 2));
  for (const s of [{ path: "", width: 600, height: 120 }, { path: "", width: 200, height: 240 }]) assert.ok(Math.abs(mm(s, 17, 6.5) - 0.32) < 0.01);
});

test("ลายเซ็นในใบ: เฉพาะวันที่มี OT อนุมัติแล้ว (วันทำงาน/วันหยุด) · วันไม่มี OT, รออนุมัติ, วันที่ยังไม่ถึง = ไม่มี", () => {
  const d = (n) => `2026-12-${String(n).padStart(2, "0")}`;
  const att = (n) => ({ user_id: "u", work_date: d(n), shift_code: "STD1", shift_start: `${d(n)}T08:00:00+07:00`, shift_end: `${d(n)}T17:00:00+07:00`, first_in: `${d(n)}T07:55:00+07:00`, last_out: `${d(n)}T19:05:00+07:00`, leave_type: null, leave_period: null, status: "ok" });
  const ot = (n, o) => ({ user_id: "u", work_date: d(n), day_type: "normal", normal_hours: 0, normal_rate: null, ot_hours: 2, ot_rate: 1.5, approval: "approved", ...o });
  const days = [1, 2, 3, 4, 5, 6].map(d);
  const rows = buildDays(days, [1, 2, 3, 4, 5].map(att), [ot(2), ot(3, { approval: "pending" }), ot(4, { approval: "changed" }), ot(5, { day_type: "OFF", normal_hours: 8, normal_rate: 2, ot_hours: 0, ot_rate: null }), ot(6)], d(5), (c) => c);
  assert.deepEqual(rows.map(needsSign), [false, true, false, false, true, false]);
});
