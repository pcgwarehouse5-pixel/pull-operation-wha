// ทดสอบการมอบหมายงาน ECOM ฝั่งหน้าจอ (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { ECOM_COLOR, ECOM_OT_COLOR, ecomBlock, ecomColor, ecomTurnOn, mergeEcom, parseEcomRule } from "../src/lib/shift-ecom.ts";

const rule = parseEcomRule({ warehouses: "WH5", fill: "RT, OP", fill_text: "เติมงาน ECOM", check: "Checker Receive, Checker Dispatch", check_text: "เช็คงาน ECOM" });
const cell = (x = {}) => ({ position: "RT", working: true, date: "2026-12-02", onLeave: false, ...x });

test("งานตามตำแหน่ง: RT, OP = เติมงาน · คุมรับคุมจ่าย = เช็คงาน", () => {
  assert.deepEqual(rule.warehouses, ["WH5"]);
  assert.deepEqual(Object.fromEntries(rule.tasks), { RT: "เติมงาน ECOM", OP: "เติมงาน ECOM", "Checker Receive": "เช็คงาน ECOM", "Checker Dispatch": "เช็คงาน ECOM" });
  for (const v of [null, undefined, "x", { fill: "RT" }]) assert.equal(parseEcomRule(v).tasks.size, 0);
});

test("ติ๊กได้เฉพาะตำแหน่งที่กำหนด กะทำงาน วันนี้เป็นต้นไป และไม่ลาเต็มวัน", () => {
  assert.equal(ecomBlock(cell(), rule, "2026-12-02"), null);
  assert.match(ecomBlock(cell({ date: "2026-12-01" }), rule, "2026-12-02"), /ผ่านไปแล้ว/);
  assert.match(ecomBlock(cell({ position: "CT" }), rule, "2026-12-02"), /ตำแหน่ง/);
  assert.match(ecomBlock(cell({ position: null }), rule, "2026-12-02"), /ตำแหน่ง/);
  assert.match(ecomBlock(cell({ working: false }), rule, "2026-12-02"), /กะทำงาน/);
  assert.match(ecomBlock(cell({ onLeave: true }), rule, "2026-12-02"), /ลา/);
});

test("สี: ปกติพื้นฟ้าตัวแดง · OT พื้นเขียวตัวน้ำเงิน", () => {
  assert.equal(ecomColor(null), ECOM_COLOR);
  assert.equal(ecomColor("OFF"), ECOM_OT_COLOR);
  assert.equal(ecomColor("HOL"), ECOM_OT_COLOR);
});

test("แตะซ้ำ = ยกเลิก · เลือกหลายช่องที่ปนกัน = มอบหมายทั้งหมด", () => {
  assert.equal(ecomTurnOn([false]), true);
  assert.equal(ecomTurnOn([true]), false);
  assert.equal(ecomTurnOn([true, false]), true);
  const m = mergeEcom(new Map([["a", "x"], ["b", "x"]]), { b: null, c: "y" });
  assert.deepEqual([...m], [["a", "x"], ["c", "y"]]);
});
