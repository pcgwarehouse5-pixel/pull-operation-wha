// จัดผลัดอัตโนมัติ Checker Ecommerce (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, addMonths, monthDates, weekday } from "../src/lib/shifts.ts";
import { coverGap, isRotating, kindOf, planRotation, rotationChanges, suggestRoles, sundayQueue } from "../src/lib/shift-rotation.ts";

const CODES = { D: "STD1", A: "GN_3", N: "GN_5", R: "OFF", Y: "OFFC", H: "HOL" };
const work = (k) => k === "D" || k === "A" || k === "N";
// มกราคม 2570 สมมติ: a, b หยุดอาทิตย์ · c, d หยุดจันทร์ · e กะบ่าย หยุดพุธ
const CYC = { a: ["DDDDDDRNNNNNYR", 0], b: ["DDDDDDRNNNNNYR", 7], c: ["RNNNNNNRYDDDDD", 0], d: ["RNNNNNNRYDDDDD", 7], e: ["AARAAAAAARYAAA", 0] };
const people = Object.keys(CYC).map((id) => ({ id, name: id.toUpperCase() }));
const jan = () =>
  Object.fromEntries(people.map(({ id }) => [id, Object.fromEntries(monthDates("2027-01").map((d) => [d, CYC[id][0][(((Date.parse(d) - Date.parse("2027-01-04")) / 864e5 + CYC[id][1]) % 14 + 14) % 14]]))]));

function run(ym, all, who = people, extra = {}) {
  const dates = monthDates(ym);
  const history = Object.fromEntries(who.map((p) => [p.id, Object.fromEntries(Object.entries(all[p.id] ?? {}).filter(([d]) => d >= `${addMonths(ym, -3)}-01` && d < dates[0]))]));
  const kept = extra.kept ?? Object.fromEntries(who.map((p) => [p.id, {}]));
  const queue = sundayQueue(who, history, kept, dates[0]);
  const roles = suggestRoles(queue);
  const res = planRotation({ people: who, dates, history, kept, ...roles, ...extra });
  return { res, roles, queue, dates, history };
}

function checkRules({ res, dates, history }, label) {
  assert.deepEqual(res.gaps, [], `${label}: คนครบทุกวัน`);
  for (const d of dates) {
    const n = (k) => res.plans.filter((p) => p.days[d] === k).length;
    assert.ok(n("D") >= 1 && n("N") >= 1 && (n("A") >= 1 || n("N") >= 2), `${label} ${d}`);
  }
  for (const p of res.plans) {
    const at = (d) => p.days[d] ?? history[p.id]?.[d];
    let streak = 0;
    for (const d of [...Array.from({ length: 7 }, (_, i) => addDays(dates[0], i - 7)), ...dates]) {
      streak = work(at(d)) ? streak + 1 : 0;
      if (d >= dates[0]) assert.ok(streak <= 6, `${label} ${p.name} ${d}: ทำงานติดกันเกิน 6 วัน`);
      if (d >= dates[0] && work(at(d)) && work(at(addDays(d, -1)))) assert.equal(at(d), at(addDays(d, -1)), `${label} ${p.name} ${d}: เปลี่ยนกะโดยไม่หยุด`);
      if (d >= dates[0] && at(d) === "D" && !work(at(addDays(d, -1)))) assert.notEqual(at(addDays(d, -2)), "N", `${label} ${p.name} ${d}: ดึกลงเช้าต้องหยุด 2 วัน`);
    }
    assert.equal(Object.keys(p.days).length, dates.length, "ครบทุกช่อง");
  }
}

test("จัดต่อเนื่อง 6 เดือน: คนครบทุกวัน ไม่เกิน 6 วัน เปลี่ยนกะหลังหยุด ดึกลงเช้าหยุด 2 วัน", () => {
  const all = jan();
  const got = Object.fromEntries(people.map((p) => [p.id, 0]));
  let prev = ["a", "b"];
  for (let i = 0, ym = "2027-02"; i < 6; i++, ym = addMonths(ym, 1)) {
    const r = run(ym, all);
    checkRules(r, ym);
    assert.equal(r.roles.sunday.length, 2);
    assert.ok(!r.roles.sunday.some((x) => prev.includes(x)), `${ym}: คนที่เดือนก่อนได้อาทิตย์แล้ว ไม่ได้ซ้ำ`);
    for (const p of r.res.plans) {
      if (r.roles.sunday.includes(p.id)) {
        got[p.id]++;
        assert.ok(p.sundays >= 3, `${ym} ${p.name}: ได้หยุดอาทิตย์จริง`);
      }
      assert.ok(p.red + p.yellow >= 5 && p.red + p.yellow <= 8, `${ym} ${p.name}: หยุด ${p.red + p.yellow} วัน`);
      Object.assign(all[p.id], p.days);
    }
    prev = r.roles.sunday;
  }
  assert.ok(Math.max(...Object.values(got)) - Math.min(...Object.values(got)) <= 1, `สิทธิ์วันอาทิตย์ใกล้เคียงกัน ${JSON.stringify(got)}`);
});

test("ครึ่งเดือนหลังเป็นแพทเทิร์น: หยุดแดงวันเดิมทุกสัปดาห์ หยุดเหลืองติดแดง", () => {
  const { res, roles, dates } = run("2027-02", jan());
  const late = dates.filter((d) => d >= "2027-02-14");
  for (const p of res.plans) {
    const red = late.filter((d) => p.days[d] === "R");
    const want = roles.sunday.includes(p.id) ? 0 : roles.afternoon.includes(p.id) ? 3 : 1;
    assert.ok(red.length >= 2 && red.every((d) => weekday(d) === want), `${p.name} ${red}`);
    const yellow = late.filter((d) => p.days[d] === "Y");
    assert.ok(yellow.every((d) => p.days[addDays(d, -1)] === "R" || p.days[addDays(d, 1)] === "R" || d === dates.at(-1)), "เหลืองติดแดง");
    for (let i = 1; i < yellow.length; i++) assert.ok(Date.parse(yellow[i]) - Date.parse(yellow[i - 1]) >= 7 * 864e5, "ไม่เกินสัปดาห์ละ 1 เหลือง (ปกติเว้นสัปดาห์ ยกเว้นต้องขยับให้เหลืองเท่ากัน)");
  }
});

test("สัปดาห์ละไม่เกิน 1 แดง วันหยุดที่แทรกเพิ่มเป็นเหลือง", () => {
  const { res } = run("2027-02", jan());
  for (const p of res.plans)
    for (let w = "2027-02-01"; w < "2027-03-01"; w = addDays(w, 7)) assert.ok(Array.from({ length: 7 }, (_, i) => p.days[addDays(w, i)]).filter((k) => k === "R").length <= 1, `${p.name} ${w}`);
});

test("หยุดเหลืองเท่ากันทุกคนทุกเดือน คนละ 2 วัน และแดงไม่น้อยกว่าจำนวนสัปดาห์เต็ม", () => {
  const all = jan();
  for (let i = 0, ym = "2027-02"; i < 8; i++, ym = addMonths(ym, 1)) {
    const r = run(ym, all, people, { holidays: ym === "2027-04" ? ["2027-04-13", "2027-04-14", "2027-04-15"] : [] });
    assert.deepEqual(r.res.plans.map((p) => p.yellow), [2, 2, 2, 2, 2], ym);
    assert.ok(r.res.plans.every((p) => p.red >= 4), `${ym}: แดงครบ`);
    assert.ok(!r.res.warnings.some((w) => w.includes("ไม่เท่ากัน")));
    for (const p of r.res.plans) Object.assign(all[p.id], p.days);
  }
});

test("กะที่กรอกไว้แล้วทำให้เหลืองไม่เท่ากัน: ต้องเตือน", () => {
  const dates = monthDates("2027-02");
  const kept = Object.fromEntries(people.map((p) => [p.id, {}]));
  kept.a = Object.fromEntries(dates.map((d, i) => [d, i % 7 === 6 ? "R" : i % 7 === 5 ? "Y" : "D"]));
  const r = run("2027-02", jan(), people, { kept });
  assert.equal(r.res.plans[0].yellow, 4);
  assert.match(r.res.warnings.join(), /หยุดเหลืองยังไม่เท่ากัน.*A 4/);
});

test("6 คน: หยุดอาทิตย์ 2 คน บ่าย 2 คน และมีบ่ายเกือบทุกวัน", () => {
  const all = { ...jan(), f: Object.fromEntries(monthDates("2027-01").map((d) => [d, weekday(d) === 5 ? "R" : "A"])) };
  const r = run("2027-02", all, [...people, { id: "f", name: "F" }]);
  checkRules(r, "6 คน");
  assert.equal(r.roles.afternoon.length, 2);
  assert.ok(r.dates.filter((d) => r.res.plans.some((p) => p.days[d] === "A")).length >= 24);
});

test("จำนวนคนหรือหน้าที่ไม่ถูกต้อง แจ้งเป็นข้อความ", () => {
  assert.throws(() => run("2027-02", jan(), people.slice(0, 4)), /5–6 คน/);
  assert.throws(() => run("2027-02", jan(), people, { sunday: ["a", "b"], afternoon: ["a"] }), /ไม่ซ้ำกัน/);
});

test("คิว: ใครได้รอบล่าสุดนานสุดไปก่อน อาทิตย์เดี่ยวไม่นับเป็นรอบ คนใหม่ต่อท้าย", () => {
  const sun = (s) => Object.fromEntries([...s].map((k, i) => [addDays("2026-12-06", i * 7), k])); // 6, 13, 20, 27 ธ.ค. · 3, 10, 17, 24, 31 ม.ค.
  const h = { late: sun("NNNRRDNDN"), prev: sun("NDNDNDRRY"), old: sun("RRNDNDNDN"), single: sun("NDNDRDNDN"), fresh: {}, hol: sun("NDRHRNDND") };
  const q = sundayQueue(Object.keys(h).map((id) => ({ id, name: id })), h, {}, "2027-02-01");
  assert.deepEqual(q.map((r) => r.id), ["single", "old", "late", "hol", "prev", "fresh"]);
  assert.equal(q.find((r) => r.id === "single").lastTurn, null);
  assert.equal(q.find((r) => r.id === "late").lastTurn, "2027-01-03");
  assert.equal(q.find((r) => r.id === "hol").total, 8, "อาทิตย์ที่เป็นนักขัตฤกษ์ไม่นับ");
});

test("เก็บกะที่กรอกไว้แล้ว: ไม่แก้และไม่ส่งซ้ำ", () => {
  const all = jan();
  const free = run("2027-02", all);
  const kept = Object.fromEntries(people.map((p) => [p.id, Object.fromEntries(["01", "02", "03"].map((x) => [`2027-02-${x}`, free.res.plans.find((y) => y.id === p.id).days[`2027-02-${x}`]]))]));
  const r = run("2027-02", all, people, { kept });
  checkRules(r, "kept");
  for (const p of r.res.plans) for (const [d, k] of Object.entries(kept[p.id])) assert.equal(p.days[d], k);
  const ch = rotationChanges(r.res, CODES, kept, []);
  assert.equal(ch.length, 5 * 25);
  assert.ok(ch.every((c) => c.work_date > "2027-02-03"));
});

test("วันนักขัตฤกษ์: เลี่ยงวางเหลืองทับ เหลืองยังเท่ากัน แดงได้ชดเชย คนมาทำงานติด HOL คนยังครบ", () => {
  const base = run("2027-02", jan());
  // หาวันที่มีคนหยุดเหลือง และวันที่มีคนหยุดแดง จากตารางที่ไม่มีวันนักขัตฤกษ์
  const yellow = base.dates.find((d) => d > "2027-02-08" && base.res.plans.some((p) => p.days[d] === "Y"));
  const red = base.dates.find((d) => d > "2027-02-08" && d < "2027-02-20" && base.res.plans.some((p) => p.days[d] === "R"));
  for (const restOnHoliday of [true, false]) {
    const y = run("2027-02", jan(), people, { holidays: [yellow], restOnHoliday });
    checkRules(y, "เหลือง");
    assert.ok(!y.res.plans.some((p) => p.days[yellow] === "Y"));
    assert.deepEqual(y.res.plans.map((p) => p.yellow), [2, 2, 2, 2, 2], "เลี่ยงวันนักขัตฤกษ์ เหลืองยังได้ครบเท่ากัน");
    const r = run("2027-02", jan(), people, { holidays: [red], restOnHoliday });
    checkRules(r, "แดง");
    const owed = r.res.plans.filter((p) => p.days[red] === "R");
    for (const p of owed) assert.ok(r.dates.some((d) => d > red && p.days[d] === "H"), "มีวันชดเชย");
    const ch = rotationChanges(r.res, CODES, {}, [red]).filter((c) => c.work_date === red);
    assert.ok(ch.filter((c) => ["STD1", "GN_3", "GN_5"].includes(c.cell.shift_code)).every((c) => c.cell.holiday_work === "HOL"));
    assert.ok(ch.filter((c) => c.cell.shift_code.startsWith("OFF")).every((c) => c.cell.holiday_work === null));
  }
});

test("วันลาที่อนุมัติแล้วไม่นับเป็นคนทำงาน", () => {
  const leave = new Set(["10", "11"].map((d) => `e|2027-02-${d}`));
  const r = run("2027-02", jan(), people, { leave });
  assert.deepEqual(r.res.gaps, [], "จัดคนอื่นให้พอ");
  for (const d of ["2027-02-10", "2027-02-11"]) assert.ok(r.res.plans.filter((p) => p.days[d] === "N" && !leave.has(`${p.id}|${d}`)).length >= 1);
});

test("ติ๊กให้เฉพาะคนที่หมุนผลัดจริง: ตัดคนกะเช้าประจำและคนที่ไม่มีตารางช่วงท้ายเดือน", () => {
  const all = jan();
  for (const p of people) assert.ok(isRotating(all[p.id], "2027-02-01"), p.name);
  const days = monthDates("2027-01");
  assert.equal(isRotating(Object.fromEntries(days.map((d, i) => [d, i < 2 ? "A" : weekday(d) === 0 ? "R" : "D"])), "2027-02-01"), false, "เช้าประจำ มีบ่าย 2 วัน");
  assert.equal(isRotating(Object.fromEntries(Object.entries(all.a).filter(([d]) => d < "2027-01-20")), "2027-02-01"), false, "ไม่มีตารางแล้ว");
  assert.equal(isRotating({}, "2027-02-01"), false);
});

test("เงื่อนไขคนขั้นต่ำ และชนิดกะจากเวลาเข้างาน", () => {
  assert.equal(coverGap(1, 1, 1), null);
  assert.equal(coverGap(1, 0, 2), null);
  assert.ok(coverGap(1, 0, 1));
  assert.ok(coverGap(0, 1, 2));
  assert.ok(coverGap(1, 2, 0));
  const def = (start) => ({ working: true, start });
  assert.equal(kindOf("GN_1", def(360), CODES), "D");
  assert.equal(kindOf("WH_3", def(600), CODES), "D");
  assert.equal(kindOf("GN_3", def(780), CODES), "A");
  assert.equal(kindOf("STD2", def(1020), CODES), "N");
  assert.equal(kindOf("OFFC", { working: false, start: null }, CODES), "Y");
  assert.equal(kindOf("HOL", { working: false, start: null }, CODES), "H");
  assert.equal(kindOf("ไม่รู้จัก", undefined, CODES), undefined);
});
