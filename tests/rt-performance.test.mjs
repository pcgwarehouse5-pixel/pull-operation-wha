// ผลงานรถยก RT: ฟอร์มเวลางานนอก การเลื่อนช่วง และสิทธิ์เห็นเมนู (สูตรคะแนนทดสอบที่ Warehouse Ops ซึ่งเป็นที่เดียวที่คำนวณ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { moveAnchor, n0, n1, nowHhmm, offDates, resolveOff, typeHhmm, adviceOf, netDaily, periodList } from "../src/lib/rt-performance.ts";
import { cardsFor, navFor, seesRtPerformance } from "../src/lib/nav.ts";

const at = (s) => Date.parse(`${s}:00+07:00`);
const f = (o) => ({ task: "นับ Stock", date: "2026-12-25", from: "13:00", to: "15:30", ...o });
const NOW = at("2026-12-26T10:00");

test("พิมพ์เลขล้วนเป็นเวลา 24 ชั่วโมง", () => {
  assert.deepEqual(["9", "13", "133", "1330", "13:30", "13305", "ab"].map(typeHhmm), ["9", "13", "13:3", "13:30", "13:30", "13:30", ""]);
  assert.equal(nowHhmm(at("2026-12-26T00:05")), "00:05");
  assert.deepEqual(offDates(at("2026-12-26T00:05")), ["2026-12-26", "2026-12-25", "2026-12-24"]);
});

test("เวลางานนอก: ปกติ ข้ามเที่ยงคืน และยังทำอยู่", () => {
  assert.deepEqual(resolveOff(f(), NOW), { start: "2026-12-25T06:00:00.000Z", end: "2026-12-25T08:30:00.000Z", error: null });
  assert.equal(resolveOff(f({ from: "23:00", to: "01:30" }), NOW).end, "2026-12-25T18:30:00.000Z");
  assert.equal(resolveOff(f({ date: "2026-12-26", from: "09:00", to: "" }), NOW).end, null);
});

test("เวลางานนอก: กรอกผิดบอกว่าผิดตรงไหน", () => {
  const e = (o) => resolveOff(f(o), NOW).error;
  assert.deepEqual([e({ task: "" }), e({ from: "" }), e({ from: "25:00" }), e({ to: "12:7" }), e({ to: "13:00" })], ["task", "start", "start", "end", "end"]);
  assert.equal(e({ date: "2026-12-26", from: "10:30", to: "" }), "future");
  assert.equal(e({ date: "2026-12-26", from: "09:00", to: "11:00" }), "future");
  assert.equal(e({ from: "13:00", to: "12:00", date: "2026-12-24" }), "long");
  assert.equal(e({ from: "13:00", to: "" }), "long", "ค้างข้ามวันให้ใส่เวลาเสร็จ");
});

test("เลื่อนสัปดาห์/เดือน ไม่เกินวันนี้", () => {
  assert.equal(moveAnchor({ from: "2026-12-21", to: "2026-12-27" }, -1, "2026-12-26"), "2026-12-20");
  assert.equal(moveAnchor({ from: "2026-12-14", to: "2026-12-20" }, 1, "2026-12-26"), "2026-12-21");
  assert.equal(moveAnchor({ from: "2026-12-01", to: "2026-12-31" }, 1, "2026-12-26"), "2026-12-26");
  assert.deepEqual([n0(-400), n0(-0.2), n0(1234.6), n1(26.84)], ["-400", "0", "1,235", "26.8"]);
});

test("เมนูผลงาน: RT และ OP คลัง 5/32 และหัวหน้าขึ้นไป · ตำแหน่งอื่นและหน้าร้านไม่เห็น", () => {
  // หัวหน้าเปิดจากการ์ดในหน้า Dashboard · พนักงานเปิดจากเมนูของตัวเอง
  const has = (role, mods, pos, wh) => {
    const who = [role, mods, false, seesRtPerformance(pos, wh)];
    return (role === "employee" ? navFor(...who).flatMap((g) => g.items) : cardsFor("dashboards", ...who)).some((i) => i.key === "rt-performance");
  };
  assert.deepEqual([has("employee", ["pull"], "RT ", "WH5"), has("employee", ["pull"], "RT", "WH32"), has("employee", ["pull"], "OP", "WH5"), has("supervisor", ["pull"], "Supervisor", "WH5")], [true, true, true, true]);
  assert.deepEqual([has("employee", ["pull"], "CT", "WH5"), has("employee", ["pull"], "OP", "WH10"), has("employee", ["pull"], null, undefined), has("employee", [], "RT", "WH5")], [false, false, false, false]);
});

test("สิ่งที่ฉันต้องปรับ: ผิดซ้ำก่อน แล้วความเร็ว/คะแนน ไม่เกิน 2 เรื่อง · ทำดีแล้วได้คำชม", () => {
  const me = { points: 970, speed: 26.1, mistakes: [], up: { rank: 5, gap: 50 } };
  const keys = (p, logs = []) => adviceOf({ ...me, ...p }, { speedTarget: 28, logs }, 806).map((a) => a.key);
  assert.deepEqual(adviceOf(me, { speedTarget: 28, logs: [] }, 806), [{ key: "speed", vars: { n: "1.9" } }, { key: "gap", vars: { n: "50", r: 5 } }]);
  assert.deepEqual(keys({ mistakes: [{ cause: "ก" }, { cause: "ก" }], points: 500 }), ["repeat", "speed"]);
  assert.deepEqual(keys({ speed: 29 }, [{ ended_at: null, status: "pending" }, { ended_at: "x", status: "pending" }]), ["running", "pending"]);
  assert.deepEqual(keys({ speed: 29, up: null }), ["good"]);
});

test("คะแนนสุทธิรายวันหักในวันที่ผิด · รายการช่วงเวลาอยู่ในช่วงที่ Warehouse Ops ให้ดู", () => {
  const p = { daily: [{ date: "2027-01-11", points: 150, speed: 25 }, { date: "2027-01-12", points: 160, speed: null }], mistakes: [{ date: "2027-01-12", cause: "ก", points: 50 }] };
  assert.deepEqual(netDaily(p).map((d) => d.net), [150, 110]);
  assert.deepEqual([periodList("week", "2027-01-16")[0], periodList("month", "2027-01-16")[1]], [{ from: "2027-01-11", to: "2027-01-17" }, { from: "2026-12-01", to: "2026-12-31" }]);
  for (const span of ["week", "month"]) assert.ok(Date.parse("2027-01-31") - Date.parse(periodList(span, "2027-01-31").at(-1).from) <= 186 * 864e5);
});
