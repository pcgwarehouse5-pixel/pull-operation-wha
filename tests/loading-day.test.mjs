import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtScore, loadingWorkDate, myStanding } from "../src/lib/loading-day.ts";
import { cardsFor, navFor, seesLoadingScores } from "../src/lib/nav.ts";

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

test("เมนูคะแนนทีมโหลด: คนที่มีคะแนน หรือ Team Load คลัง 5 · คลัง 32 รอมีคะแนนก่อน · หัวหน้าเห็นทุกคน · หน้าร้านไม่เห็น", () => {
  // หัวหน้าเปิดจากการ์ดในหน้า Dashboard · พนักงานเปิดจากเมนูของตัวเอง
  const has = (role, mods, pos, wh, score = false) => {
    const who = [role, mods, seesLoadingScores(pos, wh, score)];
    return (role === "employee" ? navFor(...who).flatMap((g) => g.items) : cardsFor("dashboards", ...who)).some((i) => i.key === "loading-scores");
  };
  assert.equal(has("employee", ["pull"], "Team Load ", "WH5"), true);
  assert.equal(has("employee", ["pull"], "Team Load", "WH32"), false, "คลัง 32 ยังไม่มีคะแนน = ซ่อน");
  assert.equal(has("employee", ["pull"], "Team Load", "WH32", true), true, "คลัง 32 เริ่มมีคะแนน = ขึ้นเอง");
  assert.equal(has("employee", ["pull"], "CT", "WH5", true), true, "หัวหน้าทีมโหลดตำแหน่ง CT");
  assert.equal(has("employee", ["pull"], "CT", "WH5"), false);
  assert.equal(has("employee", ["pull"], null, undefined), false);
  assert.equal(has("supervisor", ["pull"], "Supervisor", "WH32"), true);
  assert.equal(has("employee", [], "Team Load", "WH5", true), false, "หน้าร้าน");
});
