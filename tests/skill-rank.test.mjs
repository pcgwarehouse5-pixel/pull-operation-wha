// ทดสอบลำดับทักษะพนักงานต่อตำแหน่ง (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { bandOf, rankByPosition } from "../src/lib/skill-rank.ts";

const E = (code, position, skills, wh = "w5") => ({ id: code, code, name: code, nickname: null, position, warehouse_id: wh, skills });
const catalog = { RT: ["RT รับ", "RT จ่าย", "RT เติม", "CT4F"], Checker: ["เช็ครับ", "เช็คจ่าย"], แอดมิน: [] };

test("จัดอันดับตามจำนวนทักษะของตำแหน่งตัวเอง · เท่ากันได้อันดับเดียวกัน", () => {
  const r = rankByPosition(
    [E("A3", "RT", ["RT รับ"]), E("A1", "RT", ["RT รับ", "RT จ่าย", "เช็ครับ"]), E("A2", "RT", ["RT จ่าย", "RT เติม"]), E("A4", "RT", ["RT รับ", "RT จ่าย", "RT เติม", "CT4F"]), E("A5", "RT", [])],
    catalog,
  );
  const rt = r[0];
  assert.equal(rt.position, "RT");
  assert.deepEqual(rt.people.map((p) => [p.code, p.count, p.rank]), [["A4", 4, 1], ["A1", 2, 2], ["A2", 2, 2], ["A3", 1, 4], ["A5", 0, 5]]);
  assert.deepEqual(rt.people[1].have, ["RT รับ", "RT จ่าย"], "ทักษะนอกตำแหน่ง (เช็ครับ) ไม่นับ");
  assert.deepEqual(rt.people[1].missing, ["RT เติม", "CT4F"]);
  assert.equal(rt.people[1].pct, 50);
  assert.equal(rt.full, 1);
  assert.equal(rt.none, 1);
  assert.equal(rt.avg, 1.8);
  assert.deepEqual(rt.coverage, [{ skill: "RT รับ", count: 3 }, { skill: "RT จ่าย", count: 3 }, { skill: "RT เติม", count: 2 }, { skill: "CT4F", count: 1 }]);
});

test("ไม่นำมาจัดอันดับ: ไม่ระบุตำแหน่ง หรือตำแหน่งที่ยังไม่มีทักษะในรายการ · เรียงตำแหน่งตามจำนวนคน", () => {
  const r = rankByPosition([E("B1", null, ["RT รับ"]), E("B2", "แอดมิน", []), E("B3", "Checker", ["เช็ครับ"]), E("B4", "RT", []), E("B5", "Checker", [])], catalog);
  assert.deepEqual(r.map((x) => [x.position, x.people.length]), [["Checker", 2], ["RT", 1]]);
});

test("ระดับสี", () => {
  assert.equal(bandOf(4, 4), "full");
  assert.equal(bandOf(3, 4), "high");
  assert.equal(bandOf(2, 4), "mid");
  assert.equal(bandOf(1, 4), "low");
  assert.equal(bandOf(0, 4), "none");
});
