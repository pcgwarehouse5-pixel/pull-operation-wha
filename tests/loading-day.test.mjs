import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtScore, loadingWorkDate, myStanding } from "../src/lib/loading-day.ts";
import { navFor } from "../src/lib/nav.ts";

test("วันทำงานของงานโหลด: ตัด 08:00 · วันจันทร์ตัด 06:00 (ตรงกับ Warehouse Ops)", () => {
  const at = (s) => loadingWorkDate(new Date(s + "+07:00"));
  assert.equal(at("2026-12-25T07:59:00"), "2026-12-24");
  assert.equal(at("2026-12-25T08:00:00"), "2026-12-25");
  assert.equal(at("2026-12-26T02:00:00"), "2026-12-25");
  assert.equal(at("2026-12-28T05:59:00"), "2026-12-27");
  assert.equal(at("2026-12-28T06:00:00"), "2026-12-28");
  assert.equal(at("2027-01-01T03:00:00"), "2026-12-31");
});

test("อันดับของฉัน: จำนวนคน · อีกกี่คะแนนถึงอันดับบน · คะแนนเท่ากันไม่นับว่าอยู่เหนือ", () => {
  const r = (rank, score, me = false) => ({ rank, name: "x", score, units: 1, me });
  assert.deepEqual(myStanding([r(1, 20), r(2, 15.25), r(3, 12, true), r(3, 12)]).up, { rank: 2, gap: 3.25 });
  assert.equal(myStanding([r(1, 20), r(2, 12), r(2, 12, true)]).total, 3);
  assert.deepEqual(myStanding([r(1, 20), r(2, 12), r(2, 12, true)]).up, { rank: 1, gap: 8 });
  assert.equal(myStanding([r(1, 20, true)]).up, null);
  assert.equal(myStanding([r(1, 20)]), null);
  assert.equal(fmtScore(1234.5), "1,234.5");
  assert.equal(fmtScore(8), "8");
});

test("เมนูคะแนนทีมโหลด: พนักงานเห็นเฉพาะตำแหน่ง Team Load · หัวหน้าเห็นทุกคน · หน้าร้านไม่เห็น", () => {
  const has = (role, mods, pos) => navFor(role, mods, pos).some((g) => g.items.some((i) => i.key === "loading-scores"));
  assert.equal(has("employee", ["pull"], "Team Load"), true);
  assert.equal(has("employee", ["pull"], "RT"), false);
  assert.equal(has("employee", ["pull"], null), false);
  assert.equal(navFor("employee", ["pull"], "CT", true).some((g) => g.items.some((i) => i.key === "loading-scores")), true, "หัวหน้าทีมโหลดตำแหน่ง CT ที่มีคะแนน");
  assert.equal(navFor("employee", [], "CT", true).some((g) => g.items.some((i) => i.key === "loading-scores")), false);
  assert.equal(has("supervisor", ["pull"], "Supervisor"), true);
  assert.equal(has("employee", [], "Team Load"), false);
});
