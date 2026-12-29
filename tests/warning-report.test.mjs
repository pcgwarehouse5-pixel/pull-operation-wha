// สรุปใบเตือน (ส่วนคำนวณบนหน้าเว็บ) — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import { byPerson, byTopic, byWarehouse, periodRange } from "../src/lib/warning-report.ts";

let no = 0;
const row = (user_id, warehouse_id, topic, issued_on, o = {}) => ({
  id: `w${++no}`, user_id, employee_code: user_id, name: `ชื่อ ${user_id}`, nickname: null, position: null, warehouse_id, resigned: false,
  letter_no: 1100 + no, level: "verbal", level_no: 1, topic, hr_code: "5.1", hr_detail: "-", incident_date: issued_on, issued_on, acked_at: null, ...o,
});
const ROWS = [
  row("a", "w5", "โทรศัพท์", "2027-01-05"), row("a", "w5", "โทรศัพท์", "2027-02-01", { acked_at: "x" }), row("a", "w5", "สูบบุหรี่", "2027-01-09"),
  row("b", "w5", "โทรศัพท์", "2027-02-03"), row("c", "w32", "สูบบุหรี่", "2027-02-10"),
  row(null, null, "สูบบุหรี่", "2027-01-01", { employee_code: null, name: "คนนอก" }), row(null, null, "สูบบุหรี่", "2027-01-02", { employee_code: null, name: "คนนอก" }),
];

test("แยกคลัง: นับใบและนับคนไม่ซ้ำ · ไม่พบในทะเบียนแยกกลุ่ม", () => {
  assert.deepEqual(byWarehouse(ROWS), [{ key: "w5", cases: 4, people: 2 }, { key: "-", cases: 2, people: 1 }, { key: "w32", cases: 1, people: 1 }]);
});

test("แยกเรื่อง: จำนวนต่อคลัง และผลรวมทุกมุมเท่ากับจำนวนใบ", () => {
  const t = byTopic(ROWS);
  assert.deepEqual(t.map((x) => [x.key, x.cases, x.people, Object.fromEntries(x.byWh)]), [["สูบบุหรี่", 4, 3, { w5: 1, w32: 1, "-": 2 }], ["โทรศัพท์", 3, 2, { w5: 3 }]]);
  for (const list of [t, byWarehouse(ROWS)]) assert.equal(list.reduce((n, x) => n + x.cases, 0), ROWS.length);
  assert.equal(byPerson(ROWS).reduce((n, p) => n + p.rows.length, 0), ROWS.length);
});

test("รายคน: โดนมากสุดก่อน บอกเรื่องละกี่ใบ ใบล่าสุดอยู่บน และยังไม่เซ็นกี่ใบ", () => {
  const p = byPerson(ROWS);
  assert.deepEqual(p.map((x) => [x.key, x.rows.length, x.unsigned]), [["a", 3, 2], ["คนนอก", 2, 2], ["c", 1, 1], ["b", 1, 1]]);
  assert.deepEqual(p[0].topics, [{ topic: "โทรศัพท์", n: 2 }, { topic: "สูบบุหรี่", n: 1 }]);
  assert.equal(p[0].rows[0].issued_on, "2027-02-01");
});

test("ช่วงวันที่: ข้ามปีและปลายเดือนถูกต้อง", () => {
  assert.deepEqual(periodRange("year", "2027-01-01"), ["2027-01-01", "2027-01-01"]);
  assert.deepEqual(periodRange("month", "2027-03-31"), ["2027-03-01", "2027-03-31"]);
  assert.deepEqual(periodRange("last_month", "2027-01-15"), ["2026-12-01", "2026-12-31"]);
  assert.deepEqual(periodRange("last_month", "2028-03-31"), ["2028-02-01", "2028-02-29"]);
  assert.deepEqual(periodRange("12m", "2027-12-31"), ["2027-01-01", "2027-12-31"]);
});
