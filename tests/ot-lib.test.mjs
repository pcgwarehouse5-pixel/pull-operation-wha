// ทดสอบตัวรวมชั่วโมง OT แยกตามอัตรา (หน้ารายงาน)
import { test } from "node:test";
import assert from "node:assert/strict";
import { otBuckets, otParts, otTotal, ratesOf, rateLabel, fmtHours } from "../src/lib/ot.ts";

test("รวมชั่วโมงแยกตามอัตรา และเรียงจากน้อยไปมาก", () => {
  const rows = [
    { normal_hours: 0, normal_rate: null, ot_hours: 1.5, ot_rate: 1.5 },
    { normal_hours: 8, normal_rate: 1, ot_hours: 2.5, ot_rate: 3 },
    { normal_hours: 4, normal_rate: 2, ot_hours: 0, ot_rate: null },
    { normal_hours: 0, normal_rate: null, ot_hours: "2.0", ot_rate: "1.50" }, // ค่าจากฐานข้อมูลเป็นข้อความ
  ];
  assert.deepEqual([...otBuckets(rows).entries()], [[1, 8], [1.5, 3.5], [2, 4], [3, 2.5]]);
  assert.deepEqual(ratesOf(rows), [1, 1.5, 2, 3]);
  assert.equal(rateLabel(1.5), "OT 1.5");
  assert.equal(fmtHours(3), "3");
  assert.equal(fmtHours(2.5), "2.5");
});

test("เสาร์ทำต่อเลยเที่ยงคืน (0065): แยกก่อน/หลังเที่ยงคืน ไม่มีชั่วโมงหาย · แถวเก่าที่ไม่มีคอลัมน์ใหม่ยังใช้ได้", () => {
  const r = { normal_hours: 0, normal_rate: null, ot_hours: "1.0", ot_rate: "1.50", sun_ot_hours: "2.0", sun_ot_rate: "3.00" };
  assert.deepEqual(otParts(r), [{ rate: 1.5, hours: 1 }, { rate: 3, hours: 2 }]);
  assert.equal(otTotal(r), 3);
  assert.deepEqual([...otBuckets([r, { normal_hours: 8, normal_rate: 1, ot_hours: 2, ot_rate: 3 }]).entries()], [[1, 8], [1.5, 1], [3, 4]]);
  assert.equal(otTotal({ ot_hours: 2 }), 2);
});
