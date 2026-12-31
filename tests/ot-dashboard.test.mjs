// ทดสอบสูตรของ Dashboard OT: ช่วงเวลา ตัวหาร ความเสี่ยงต่อสัปดาห์ อันดับ และการเทียบเดือน
import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../src/lib/ot-dashboard.ts";

const L = D.DEFAULT_LIMITS;
const row = (user_id, work_date, o = {}) => ({
  user_id, work_date, wh: "A", employee_code: user_id.toUpperCase(), position: "RT", employment_type: "mou", day_type: "normal",
  normal_hours: 0, normal_rate: null, ot_hours: 0, ot_rate: null, approval: "approved", first_in: `${work_date}T08:00:00+07:00`, ...o,
});
const person = (id, o = {}) => ({ id, wh: "A", code: id.toUpperCase(), position: "RT", employment_type: "mou", ...o });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("ช่วงเวลา: เดือนนี้เทียบวันเดียวกันของเดือนก่อน และวันสุดท้ายของเดือนเทียบเต็มเดือน", () => {
  const pick = ({ from, to, prevFrom, prevTo }) => [from, to, prevFrom, prevTo];
  assert.deepEqual(pick(D.otPeriod("month", "2026-10-09")), ["2026-10-01", "2026-10-09", "2026-09-01", "2026-09-09"]);
  assert.deepEqual(pick(D.otPeriod("month", "2027-02-28")), ["2027-02-01", "2027-02-28", "2027-01-01", "2027-01-31"]);
  assert.deepEqual(pick(D.otPeriod("month", "2027-03-30")), ["2027-03-01", "2027-03-30", "2027-02-01", "2027-02-28"]);
  assert.deepEqual(pick(D.otPeriod("last", "2027-01-05")), ["2026-12-01", "2026-12-31", "2026-11-01", "2026-11-30"]);
  assert.deepEqual(pick(D.otPeriod("week", "2026-12-31")), ["2026-12-28", "2026-12-31", "2026-12-21", "2026-12-24"]);
  assert.deepEqual(pick(D.otPeriod("custom", "2026-12-31", { from: "2026-12-10", to: "2026-12-01" })), ["2026-12-01", "2026-12-10", "2026-11-21", "2026-11-30"]);
  assert.equal(D.otPeriod("custom", "2026-12-31", { from: "2026-01-01", to: "2026-12-01" }).to, "2026-03-03"); // ไม่เกิน 62 วัน
});

test("ดึงข้อมูลเป็นก้อน: ครบทุกวัน ไม่ซ้ำ และครบสัปดาห์ที่คาบเกี่ยวต้นเดือน", () => {
  const w = D.fullWeeks("2026-12-01", "2026-12-31", "2026-12-31");
  assert.deepEqual(w, { from: "2026-11-30", to: "2026-12-31" });
  assert.equal(D.fullWeeks("2026-11-01", "2026-11-30", "2026-12-31").to, "2026-12-06");
  const c = D.otChunks("2026-11-30", "2027-02-10");
  assert.deepEqual(c[0], { from: "2026-11-25", to: "2026-11-30" });
  for (let i = 1; i < c.length; i++) assert.equal(D.daysBetween(c[i - 1].to, c[i].from), 2); // วันถัดกันพอดี
  assert.deepEqual(c.at(-1), { from: "2027-02-07", to: "2027-02-12" });
  assert.ok(c.every((x) => D.daysBetween(x.from, x.to) <= 7));
});

test("สรุป: นับเฉพาะที่อนุมัติ แยก 3 ส่วน สัดส่วนอัตรา 2 เท่าขึ้นไป และตัวเลขที่เป็นข้อความจากฐานข้อมูล", () => {
  const rows = [
    row("a", "2026-12-01", { ot_hours: "3", ot_rate: "1.5" }),
    row("a", "2026-12-06", { day_type: "OFF", normal_hours: 8, normal_rate: 1, ot_hours: 2, ot_rate: 3 }),
    row("b", "2026-12-05", { ot_hours: 1, ot_rate: 1.5, sun_ot_hours: 2, sun_ot_rate: 3 }),
    row("b", "2026-12-07", { ot_hours: 5, ot_rate: 1.5, approval: "pending" }),
    row("b", "2026-12-08", { ot_hours: 5, ot_rate: 1.5, approval: "changed" }),
    row("b", "2026-12-09", { ot_hours: 5, ot_rate: 1.5, approval: "rejected" }),
    row("a", "2026-11-30", { ot_hours: 9, ot_rate: 1.5 }), // นอกช่วง
  ];
  const s = D.summarize(rows, [person("a"), person("b"), person("c"), person("d", { hire_date: "2027-01-05" })], "2026-12-01", "2026-12-31");
  assert.deepEqual([s.hours, s.work, s.holiday, s.holidayNormal, s.pending, s.people], [16, 4, 4, 8, 2, 3]);
  near(s.hours, s.work + s.holiday + s.holidayNormal);
  near(s.perPerson, 16 / 3);
  near(s.highShare, 25);
  assert.deepEqual(s.rates.map((r) => [r.rate, r.hours]), [[1, 8], [1.5, 4], [3, 4]]);
  near(s.rates.reduce((x, r) => x + r.pct, 0), 100);
});

test("ตัวหาร: รวมคนที่ลาออกแล้วแต่มี OT ในช่วง · ไม่มีข้อมูลเลยไม่หารด้วยศูนย์", () => {
  const rows = [row("gone", "2026-12-01", { ot_hours: 4, ot_rate: 1.5 })];
  assert.equal(D.summarize(rows, [person("a")], "2026-12-01", "2026-12-31").people, 2);
  assert.equal(D.summarize(rows, [person("a")], "2026-12-01", "2026-12-31", true).people, 1);
  const z = D.summarize([], [], "2026-12-01", "2026-12-31");
  assert.deepEqual([z.perPerson, z.highShare, z.hours], [null, null, 0]);
});

test("ความเสี่ยง: คิดจากสัปดาห์เดียวที่มากที่สุด (จันทร์-อาทิตย์) ข้ามเดือนได้ นับที่รออนุมัติ ไม่นับที่ไม่อนุมัติ", () => {
  const w = (d, h, o) => row("a", d, { ot_hours: h, ot_rate: 1.5, ...o });
  // จันทร์ 30 พ.ย. - อาทิตย์ 6 ธ.ค.
  const cross = [w("2026-11-30", 20), w("2026-12-01", 10, { approval: "pending" }), w("2026-12-06", 6.5), w("2026-12-07", 8, { approval: "rejected" })];
  assert.equal(D.peakOf(D.weeksByPerson(cross, "2026-12-01", "2026-12-31").get("a")).hours, 36.5);
  assert.deepEqual(D.riskCount(cross, "2026-12-01", "2026-12-31", L), { over: 1, near: 0, ok: 0 });
  // 60 ชม. ทั้งเดือน แต่ไม่มีสัปดาห์ไหนเกิน = ปกติ
  const spread = ["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22"].map((d) => w(d, 15));
  assert.deepEqual(D.riskCount(spread, "2026-12-01", "2026-12-31", L), { over: 0, near: 0, ok: 1 });
  assert.deepEqual([36, 36.5, 30, 29.9].map((h) => D.riskOf(h, L)), ["near", "over", "near", "ok"]);
  assert.equal(D.riskOf(25, { limit: 24, near: 20 }), "over"); // เปลี่ยนเกณฑ์ในหน้าตั้งค่าได้
});

test("อันดับตำแหน่ง: เรียงตาม OT ต่อคน เหลือ 5 อันดับแรกแล้วรวมที่เหลือเป็นอื่น ๆ โดยยอดไม่หาย", () => {
  const pos = ["RT", "OP", "CT", "Checker", "Picker", "Admin", null];
  const rows = pos.map((position, i) => row(`u${i}`, "2026-12-01", { position, ot_hours: 10 - i, ot_rate: 1.5 }));
  const people = pos.flatMap((position, i) => [person(`u${i}`, { position }), person(`v${i}`, { position })]);
  const list = D.byPosition(rows, people, "2026-12-01", "2026-12-31");
  assert.deepEqual(list.slice(0, 2), [{ key: "RT", hours: 10, people: 2, perPerson: 5 }, { key: "OP", hours: 9, people: 2, perPerson: 4.5 }]);
  assert.equal(list.at(-1).key, D.NO_POSITION);
  const t = D.topPositions(list);
  assert.deepEqual([t.rows.length, t.other.count, t.other.people, t.other.hours, t.other.perPerson], [5, 2, 4, 9, 2.25]);
  near([...t.rows, t.other].reduce((s, g) => s + g.hours, 0), rows.reduce((s, r) => s + r.ot_hours, 0));
  assert.equal(D.topPositions(list.slice(0, 6)).other, null);
});

test("สีของคลังเทียบค่าเฉลี่ย", () => {
  assert.deepEqual([8, 6.5, 5.2].map((v) => D.warehouseTone(v, 6.88)), ["high", "mid", "low"]);
  assert.equal(D.warehouseTone(0, null), "low");
});

test("แนวโน้มรายเดือน: เริ่มจากเดือนที่ใช้แอป และเทียบเฉพาะเดือนที่ข้อมูลครบทั้งคู่", () => {
  assert.deepEqual(D.trendMonths("2026-12-31", "2026-11-19"), ["2026-11", "2026-12"]);
  assert.equal(D.trendMonths("2027-08-10", "2026-11-19").length, 6);
  assert.equal(D.trendMonths("2026-12-31", null).length, 6);
  const rows = [["2026-11-20", 10], ["2026-12-10", 100], ["2027-01-10", 110], ["2027-02-03", 20]].map(([d, h]) => row("a", d, { ot_hours: h, ot_rate: 1.5 }));
  const t = D.monthTrend(rows, [person("a")], ["2026-11", "2026-12", "2027-01", "2027-02"], "2027-02-10", "2026-11-19");
  assert.deepEqual(t.map((m) => [m.hours, m.partial, m.change]), [[10, "start", null], [100, "", null], [110, "", 10], [20, "now", null]]);
});

test("เทียบช่วงก่อน: ไม่มีข้อมูลหรือก่อนเริ่มใช้แอป = เทียบไม่ได้ (ไม่ขึ้นตัวเลขหลอก)", () => {
  assert.equal(D.change(50, 0), null);
  assert.equal(D.change(118, 100), 18);
  assert.equal(D.change(90, 100), -10);
  assert.equal(D.comparable("2026-11-01", "2026-11-19"), false);
  assert.equal(D.comparable("2026-12-01", "2026-11-19"), true);
});

test("กราฟรายสัปดาห์: ทีละ 7 วันจากต้นช่วง ยอดรวมเท่าเดิม · ช่วงไม่เกิน 7 วันแสดงรายวัน", () => {
  const rows = Array.from({ length: 31 }, (_, i) => row("a", `2026-10-${String(i + 1).padStart(2, "0")}`, { ot_hours: 1, ot_rate: 1.5 }));
  const s = D.slices(rows, "2026-10-01", "2026-10-31");
  assert.deepEqual(s.map((x) => [x.label, x.note, x.hours]).slice(0, 2), [["สัปดาห์ที่ 1", "1–7 ต.ค.", 7], ["สัปดาห์ที่ 2", "8–14 ต.ค.", 7]]);
  assert.deepEqual([s.length, s.at(-1).note, s.reduce((x, y) => x + y.hours, 0)], [5, "29–31 ต.ค.", 31]);
  assert.deepEqual(D.slices(rows, "2026-10-05", "2026-10-07").map((x) => x.label), ["จ.", "อ.", "พ."]);
});

test("รายพนักงาน: เรียงตามชั่วโมง เฉลี่ยต่อสัปดาห์ เทียบเดือนก่อน และความเสี่ยงคิดจากทุกกะ", () => {
  const p = D.otPeriod("last", "2027-02-10"); // ม.ค. เทียบ ธ.ค.
  const night = { first_in: "2027-01-05T20:00:00+07:00" };
  const rows = [
    row("a", "2027-01-04", { ot_hours: 20, ot_rate: 1.5 }), row("a", "2027-01-05", { ot_hours: 17, ot_rate: 1.5, ...night }), row("a", "2026-12-05", { ot_hours: 50, ot_rate: 1.5 }),
    row("b", "2027-01-04", { ot_hours: 40, ot_rate: 1.5 }), row("c", "2027-01-04", { ot_hours: 4, ot_rate: 1.5, approval: "pending" }), row("d", "2026-12-04", { ot_hours: 4, ot_rate: 1.5 }),
  ];
  const e = D.employees(rows, rows, p, L, "2026-11-19");
  assert.deepEqual(e.map((x) => [x.id, x.hours, x.risk, x.change, x.pending]), [["b", 40, "over", null, 0], ["a", 37, "over", -26, 0], ["c", 0, "ok", null, 1]]);
  near(e[0].perWeek, 40 / (31 / 7));
  const day = D.employees(D.filterRows(rows, { shift: "morning" }), rows, p, L, "2026-11-19").find((x) => x.id === "a");
  assert.deepEqual([day.hours, day.risk], [20, "over"]);
  assert.equal(D.employees(rows, rows, p, L, "2026-12-15").find((x) => x.id === "a").change, null);
});

test("กะตามเวลาเข้างาน (เวลาไทย) และตัวกรอง", () => {
  assert.deepEqual(["2026-12-01T01:00:00Z", "2026-12-01T06:00:00Z", "2026-12-01T10:00:00Z", "2026-11-30T20:00:00Z"].map(D.shiftKind), ["morning", "afternoon", "night", "night"]);
  const rows = [row("a", "2026-12-01"), row("b", "2026-12-01", { wh: "B", position: " OP ", employment_type: null })];
  assert.deepEqual(D.filterRows(rows, { position: "OP" }).map((r) => r.user_id), ["b"]);
  assert.deepEqual(D.filterRows(rows, { wh: "A", type: "mou" }).map((r) => r.user_id), ["a"]);
  assert.equal(D.filterPeople([person("a"), person("b", { wh: "B" })], { wh: "B" }).length, 1);
});

test("ตัวเลขและแกนกราฟ", () => {
  assert.deepEqual([D.fmtOt(1480), D.fmtOt(46.25), D.fmtPer(6.8837), D.fmtPer(null)], ["1,480", "46.3", "6.88", "–"]);
  for (const m of [0, 3, 126, 980, 6570, 12798]) {
    const a = D.axis(m);
    assert.ok(a.max >= m && a.ticks.length === 6 && a.ticks.at(-1) === a.max);
  }
  assert.equal(D.rangeText("2026-11-30", "2026-12-06"), "30 พ.ย.–6 ธ.ค.");
});
