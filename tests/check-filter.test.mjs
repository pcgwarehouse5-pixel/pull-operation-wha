// ทดสอบตัวกรองติ๊กหลายค่าแบบ Excel (ตำแหน่งในตารางกะ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { allState, isChecked, isFiltering, passes, selLabel, toggleAll, toggleOne } from "../src/lib/check-filter.ts";

const ALL = ["Picker", "Packer", "หัวหน้าทีม"];

test("เริ่มต้น = ติ๊กทั้งหมด แสดงทุกคน", () => {
  assert.equal(allState(null, ALL), "all");
  assert.ok(ALL.every((p) => isChecked(null, p) && passes(null, p, ALL)));
  assert.equal(selLabel(null, ALL, "ทุกตำแหน่ง", "ตำแหน่ง"), "ทุกตำแหน่ง");
  assert.equal(isFiltering(null, ALL), false);
});

test("เอาติ๊กออกทีละตำแหน่ง / ติ๊กกลับครบ = ทั้งหมด", () => {
  const a = toggleOne(null, "Packer", ALL);
  assert.deepEqual(a, ["Picker", "หัวหน้าทีม"]);
  assert.equal(allState(a, ALL), "some");
  assert.equal(passes(a, "Packer", ALL), false);
  assert.equal(passes(a, "Picker", ALL), true);
  assert.equal(selLabel(a, ALL, "ทุกตำแหน่ง", "ตำแหน่ง"), "2 ตำแหน่ง");
  assert.equal(toggleOne(a, "Packer", ALL), null);
});

test("(เลือกทั้งหมด): ติ๊กครบ → เอาออกหมด (ตารางยังแสดงทุกคน) · แล้วเลือกเฉพาะที่ต้องการ", () => {
  const none = toggleAll(null, ALL);
  assert.deepEqual(none, []);
  assert.equal(allState(none, ALL), "none");
  assert.ok(ALL.every((p) => !isChecked(none, p) && passes(none, p, ALL)), "ไม่ติ๊กเลย = แสดงทั้งหมด");
  assert.equal(isFiltering(none, ALL), false);
  const one = toggleOne(none, "หัวหน้าทีม", ALL);
  assert.deepEqual(one, ["หัวหน้าทีม"]);
  assert.equal(selLabel(one, ALL, "ทุกตำแหน่ง", "ตำแหน่ง"), "หัวหน้าทีม");
  assert.equal(passes(one, "Picker", ALL), false);
  assert.equal(passes(one, null, ALL), false, "คนไม่มีตำแหน่งไม่ผ่านเมื่อกรอง");
  assert.equal(toggleAll(one, ALL), null, "ติ๊กบางส่วนอยู่ → ติ๊กทั้งหมด");
});

test("ตำแหน่งที่ติ๊กไว้ไม่มีในรายการแล้ว (เปลี่ยนคลัง) = ไม่กรอง", () => {
  const sel = ["คนขับรถ"];
  assert.equal(passes(sel, "Picker", ALL), true);
  assert.equal(allState(sel, ALL), "none");
  assert.deepEqual(toggleOne(sel, "Picker", ALL), ["Picker"]);
});
