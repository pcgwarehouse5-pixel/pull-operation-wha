// ทดสอบตัวกรองตำแหน่งของหน้าใบลงเวลา (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { filterOptions, kindCounts, kindFor, matchPosition, positionGroups } from "../src/lib/timesheet-filter.ts";

const m = (position, kind) => ({ position, kind });
const members = [
  m("RT", "mou"), m("RT", "thai"), m("Team Load", "mou"), m("Checker Dispatch", "thai"), m("Checker Receive", "thai"),
  m("Admin Ecommerce", "thai"), m("Checker Ecommerce", "thai"), m("Picker Ecommerce", "thai"), m("Picker Ecommerce", "thai"), m(null, "thai"),
];

test("กลุ่ม = คำท้ายที่ใช้ร่วมกันตั้งแต่ 2 ตำแหน่ง", () => {
  assert.deepEqual(positionGroups(members.map((x) => x.position ?? "").filter(Boolean)), ["Ecommerce"]);
  assert.deepEqual(positionGroups(["Picker Ecommerce", "Picker Ecommerce"]), [], "ตำแหน่งเดียวซ้ำ ไม่ใช่กลุ่ม");
});

test("เลือกทั้งกลุ่ม / ตำแหน่งเดียว / ทุกตำแหน่ง", () => {
  const n = (f) => members.filter((x) => matchPosition(f, x.position)).length;
  assert.equal(n(""), 10);
  assert.equal(n("g:Ecommerce"), 4);
  assert.equal(n("p:Picker Ecommerce"), 2);
  assert.equal(n("p:RT"), 2);
  assert.equal(n("p:Checker"), 0);
  assert.equal(matchPosition("g:RT", "RT"), false);
});

test("ตัวเลือกมีจำนวนคน และไม่มีตำแหน่งว่าง", () => {
  const o = filterOptions(members);
  assert.deepEqual(o.groups, [{ value: "g:Ecommerce", label: "Ecommerce ทุกตำแหน่ง", n: 4 }]);
  assert.ok(o.positions.every((p) => p.label && p.n > 0));
});

test("เลือกตำแหน่งที่อยู่อีกฟอร์ม = ไปฟอร์มนั้นให้เอง", () => {
  assert.equal(kindFor("g:Ecommerce", members, "mou"), "thai");
  assert.equal(kindFor("p:Team Load", members, "thai"), "mou");
  assert.equal(kindFor("p:RT", members, "mou"), "mou");
  assert.equal(kindFor("", members, "mou"), "mou");
  assert.equal(kindFor("p:ไม่มี", members, "mou"), "mou");
});

test("มีคนงานรายวัน: นับแยกฟอร์ม ไปฟอร์มที่มีคนมากสุด และอยู่ฟอร์มรายวันต่อได้", () => {
  const ec = [m("Admin Ecommerce", "thai"), m("Checker Ecommerce", "thai"), m("Picker Ecommerce", "daily"), m("RT", "mou")];
  assert.deepEqual(kindCounts("g:Ecommerce", ec), { mou: 0, daily: 1, thai: 2, thai15: 0 });
  assert.equal(kindFor("g:Ecommerce", ec, "mou"), "thai");
  assert.equal(kindFor("g:Ecommerce", ec, "daily"), "daily");
  assert.equal(kindFor("p:Picker Ecommerce", ec, "mou"), "daily");
  assert.equal(kindFor("p:RT", ec, "daily"), "mou");
});
