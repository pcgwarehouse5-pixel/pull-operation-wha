// สูตรของ Dashboard OT (หน้าภาพรวม + เจาะรายตำแหน่ง) · ไม่แตะฐานข้อมูล ทดสอบได้ด้วย tests/ot-dashboard.test.mjs
// หลักการนับ
//   ชั่วโมง OT          = เฉพาะที่อนุมัติแล้ว รวม 3 ส่วน: OT วันทำงาน + OT วันหยุด + ชั่วโมงปกติที่มาทำงานวันหยุด (ตรงกับ Dashboard 1)
//   พนักงาน (ตัวหาร)     = คนที่ยังทำงานและอยู่ในตารางกะ + คนที่มี OT ในช่วงนั้น (รวมคนที่ลาออกไปแล้ว)
//   ความเสี่ยงเกินเกณฑ์  = ชั่วโมงของสัปดาห์ที่มากที่สุด (จันทร์-อาทิตย์) นับทั้งที่อนุมัติแล้วและรออนุมัติ เพราะทำงานไปแล้วจริง
import { otParts, type OtRow } from "./ot.ts";
import { addDays, addMonths, monthDates, thaiMonthShort, weekday } from "./shifts.ts";

export type OtDashRow = Pick<OtRow, "user_id" | "work_date" | "day_type" | "normal_hours" | "normal_rate" | "ot_hours" | "ot_rate" | "sun_ot_hours" | "sun_ot_rate" | "approval" | "first_in"> & {
  wh: string;
  employee_code: string;
  position: string | null;
  employment_type: string | null;
};
export type OtPerson = { id: string; wh: string; code: string; position: string | null; employment_type: string | null; hire_date?: string | null };

export type OtLimits = { limit: number; near: number };
/** ค่าเริ่มต้นเมื่อยังไม่ได้ตั้งในหน้า ตั้งค่า > กฎและอัตรา */
export const DEFAULT_LIMITS: OtLimits = { limit: 36, near: 30 };
export const NO_POSITION = "ไม่ระบุตำแหน่ง";
export const positionOf = (p: { position: string | null }) => p.position?.trim() || NO_POSITION;

const n = (v: unknown) => Number(v) || 0;
const waiting = (r: { approval: string }) => r.approval === "pending" || r.approval === "changed";
export const rowHours = (r: Pick<OtDashRow, "normal_hours" | "ot_hours" | "sun_ot_hours">) => n(r.normal_hours) + n(r.ot_hours) + n(r.sun_ot_hours);
const within = (d: string, from: string, to: string) => d >= from && d <= to;
const round1 = (v: number) => Math.round(v * 10) / 10;

// ---------- ช่วงเวลา ----------
export type PeriodKey = "last" | "month" | "week" | "custom";
export type OtPeriod = {
  key: PeriodKey;
  from: string;
  to: string;
  /** ช่วงที่ใช้เทียบ (จำนวนวันเท่ากัน) */
  prevFrom: string;
  prevTo: string;
  /** คำต่อท้ายหัวข้อ เช่น "เดือนนี้" */
  label: string;
  /** คำในช่องเปรียบเทียบ เช่น "เทียบเดือนก่อน" */
  versus: string;
};
export const MAX_CUSTOM_DAYS = 62;
export const mondayOf = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7));
const lastDay = (ym: string) => monthDates(ym).at(-1)!;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** "1–31 ธ.ค." หรือ "28 พ.ย.–4 ธ.ค." */
export function rangeText(from: string, to: string): string {
  const d = (iso: string) => Number(iso.slice(8));
  if (from === to) return `${d(from)} ${thaiMonthShort(from)}`;
  return from.slice(0, 7) === to.slice(0, 7) ? `${d(from)}–${d(to)} ${thaiMonthShort(to)}` : `${d(from)} ${thaiMonthShort(from)}–${d(to)} ${thaiMonthShort(to)}`;
}

export function otPeriod(key: PeriodKey, today: string, custom?: { from: string; to: string }): OtPeriod {
  const ym = today.slice(0, 7);
  if (key === "last") {
    const [m, p] = [addMonths(ym, -1), addMonths(ym, -2)];
    return { key, from: `${m}-01`, to: lastDay(m), prevFrom: `${p}-01`, prevTo: lastDay(p), label: "เดือนที่แล้ว", versus: "เทียบเดือนก่อน" };
  }
  if (key === "week") {
    const from = mondayOf(today);
    return { key, from, to: today, prevFrom: addDays(from, -7), prevTo: addDays(today, -7), label: "สัปดาห์นี้", versus: "เทียบสัปดาห์ก่อน" };
  }
  if (key === "custom" && custom) {
    const from = custom.from <= custom.to ? custom.from : custom.to;
    const end = custom.from <= custom.to ? custom.to : custom.from;
    const days = Math.min(daysBetween(from, end), MAX_CUSTOM_DAYS);
    const to = addDays(from, days - 1);
    return { key, from, to, prevFrom: addDays(from, -days), prevTo: addDays(from, -1), label: rangeText(from, to), versus: "เทียบช่วงก่อนหน้า" };
  }
  // เดือนนี้ถึงวันนี้ เทียบกับวันเดียวกันของเดือนก่อน · วันสุดท้ายของเดือน = เทียบเต็มเดือน
  const p = addMonths(ym, -1);
  const prevTo = today === lastDay(ym) || today.slice(8) > lastDay(p).slice(8) ? lastDay(p) : `${p}-${today.slice(8)}`;
  return { key: "month", from: `${ym}-01`, to: today, prevFrom: `${p}-01`, prevTo, label: "เดือนนี้", versus: "เทียบเดือนก่อน" };
}

/** ช่วงที่ต้องดึงข้อมูล: ขยายให้ครบสัปดาห์ (จันทร์-อาทิตย์) ที่คาบเกี่ยว เพื่อคิดชั่วโมงต่อสัปดาห์ได้ถูก */
export const fullWeeks = (from: string, to: string, today: string) => {
  const end = addDays(mondayOf(to), 6);
  return { from: mondayOf(from), to: end < today ? end : today > to ? today : to };
};

/** แบ่งช่วงเป็นก้อนเล็กตามวันที่ของเดือน (1-6, 7-12, 13-18, 19-24, 25-สิ้นเดือน) เพื่อไม่ให้เกิน 1,000 แถวต่อครั้ง และใช้ซ้ำได้ทุกหน้า */
export function otChunks(from: string, to: string): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = addMonths(ym, 1)) {
    const end = lastDay(ym);
    for (const [a, b] of [["01", "06"], ["07", "12"], ["13", "18"], ["19", "24"], ["25", end.slice(8)]]) {
      const c = { from: `${ym}-${a}`, to: `${ym}-${b}` };
      if (c.to >= from && c.from <= to) out.push(c);
    }
  }
  return out;
}

// ---------- ตัวกรอง ----------
export type ShiftKind = "morning" | "afternoon" | "night";
export const SHIFT_KIND: Record<ShiftKind, string> = { morning: "กะเช้า", afternoon: "กะบ่าย", night: "กะดึก" };
/** กะตามเวลาเข้างานจริง (เวลาไทย): 04:00-11:59 เช้า · 12:00-16:59 บ่าย · ที่เหลือดึก (ใช้กับวันหยุดที่ไม่มีรหัสกะได้ด้วย) */
export function shiftKind(firstIn: string): ShiftKind {
  const h = new Date(Date.parse(firstIn) + 7 * 3_600_000).getUTCHours();
  return h >= 4 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : "night";
}

export type OtFilter = { wh?: string; position?: string; type?: string; shift?: ShiftKind | "" };
export const filterRows = (rows: OtDashRow[], f: OtFilter) =>
  rows.filter((r) => (!f.wh || r.wh === f.wh) && (!f.position || positionOf(r) === f.position) && (!f.type || (r.employment_type ?? "") === f.type) && (!f.shift || shiftKind(r.first_in) === f.shift));
export const filterPeople = (people: OtPerson[], f: OtFilter) =>
  people.filter((p) => (!f.wh || p.wh === f.wh) && (!f.position || positionOf(p) === f.position) && (!f.type || (p.employment_type ?? "") === f.type));

// ---------- สรุป ----------
export type OtSummary = {
  hours: number;
  /** OT วันทำงาน · OT วันหยุด · ชั่วโมงปกติที่ทำในวันหยุด */
  work: number;
  holiday: number;
  holidayNormal: number;
  people: number;
  perPerson: number | null;
  pending: number;
  /** % ของชั่วโมงที่คิดอัตรา 2 เท่าขึ้นไป */
  highShare: number | null;
  rates: { rate: number; hours: number; pct: number }[];
};

/** จำนวนคนในช่วง: คนในทะเบียน (เริ่มงานแล้ว) + คนที่มี OT ในช่วงแต่ไม่อยู่ในทะเบียนแล้ว · byShift = นับเฉพาะคนที่มี OT ในกะนั้น */
export function headcount(rows: OtDashRow[], people: OtPerson[], to: string, onlyWithOt = false): number {
  const ids = new Set(rows.filter((r) => r.approval === "approved" && rowHours(r) > 0).map((r) => r.user_id));
  if (!onlyWithOt) for (const p of people) if (!p.hire_date || p.hire_date <= to) ids.add(p.id);
  return ids.size;
}

export function summarize(all: OtDashRow[], people: OtPerson[], from: string, to: string, onlyWithOt = false): OtSummary {
  const rows = all.filter((r) => within(r.work_date, from, to));
  const s = { hours: 0, work: 0, holiday: 0, holidayNormal: 0, pending: 0 };
  const buckets = new Map<number, number>();
  for (const r of rows) {
    if (waiting(r)) s.pending += 1;
    if (r.approval !== "approved") continue;
    s.holidayNormal += n(r.normal_hours);
    if (r.day_type === "normal") s.work += n(r.ot_hours);
    else s.holiday += n(r.ot_hours);
    s.holiday += n(r.sun_ot_hours); // หลังเที่ยงคืนวันเสาร์ = OT วันอาทิตย์
    s.hours += rowHours(r);
    for (const p of otParts(r)) buckets.set(p.rate, (buckets.get(p.rate) ?? 0) + p.hours);
  }
  const count = headcount(rows, people, to, onlyWithOt);
  const rates = [...buckets].sort((a, b) => a[0] - b[0]).map(([rate, hours]) => ({ rate, hours, pct: s.hours ? (hours / s.hours) * 100 : 0 }));
  const high = rates.filter((r) => r.rate >= 2).reduce((x, r) => x + r.hours, 0);
  return { ...s, people: count, perPerson: count ? s.hours / count : null, highShare: s.hours ? (high / s.hours) * 100 : null, rates };
}

// ---------- ความเสี่ยงต่อสัปดาห์ ----------
export type Risk = "over" | "near" | "ok";
export const riskOf = (peak: number, l: OtLimits): Risk => (peak > l.limit ? "over" : peak >= l.near ? "near" : "ok");
export type WeekHours = { from: string; to: string; hours: number };

/** ชั่วโมงรายสัปดาห์ (จันทร์-อาทิตย์) ของแต่ละคน เฉพาะสัปดาห์ที่คาบเกี่ยวช่วงที่เลือก · ไม่นับรายการที่ไม่อนุมัติ */
export function weeksByPerson(rows: OtDashRow[], from: string, to: string): Map<string, WeekHours[]> {
  const [a, b] = [mondayOf(from), addDays(mondayOf(to), 6)];
  const m = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (r.approval === "rejected" || !within(r.work_date, a, b)) continue;
    const w = mondayOf(r.work_date);
    const x = m.get(r.user_id) ?? new Map<string, number>();
    x.set(w, (x.get(w) ?? 0) + rowHours(r));
    m.set(r.user_id, x);
  }
  return new Map([...m].map(([id, x]) => [id, [...x].sort((p, q) => (p[0] < q[0] ? -1 : 1)).map(([w, hours]) => ({ from: w, to: addDays(w, 6), hours }))]));
}
export const peakOf = (w: WeekHours[] | undefined) => (w ?? []).reduce<WeekHours | null>((m, x) => (!m || x.hours > m.hours ? x : m), null);

export function riskCount(rows: OtDashRow[], from: string, to: string, l: OtLimits): Record<Risk, number> {
  const out = { over: 0, near: 0, ok: 0 };
  for (const w of weeksByPerson(rows, from, to).values()) out[riskOf(peakOf(w)?.hours ?? 0, l)] += 1;
  return out;
}

// ---------- จัดกลุ่ม ----------
export type OtGroup = { key: string; hours: number; people: number; perPerson: number };
function group(rows: OtDashRow[], people: OtPerson[], from: string, to: string, keyOf: (x: OtDashRow | OtPerson) => string): OtGroup[] {
  const keys = new Set([...people.map(keyOf), ...rows.filter((r) => within(r.work_date, from, to) && r.approval === "approved").map(keyOf)]);
  return [...keys].map((key) => {
    const s = summarize(rows.filter((r) => keyOf(r) === key), people.filter((p) => keyOf(p) === key), from, to);
    return { key, hours: s.hours, people: s.people, perPerson: s.perPerson ?? 0 };
  });
}
export const byWarehouse = (rows: OtDashRow[], people: OtPerson[], from: string, to: string) => group(rows, people, from, to, (x) => x.wh);
/** เรียงจาก OT ต่อคนมากไปน้อย */
export const byPosition = (rows: OtDashRow[], people: OtPerson[], from: string, to: string) =>
  group(rows, people, from, to, positionOf).filter((g) => g.people > 0).sort((a, b) => b.perPerson - a.perPerson || b.hours - a.hours || a.key.localeCompare(b.key, "th"));

/** 5 ตำแหน่งแรก + "อื่น ๆ" รวมที่เหลือ */
export function topPositions(list: OtGroup[], top = 5): { rows: OtGroup[]; other: (OtGroup & { count: number }) | null } {
  if (list.length <= top + 1) return { rows: list, other: null };
  const rest = list.slice(top);
  const [hours, people] = [rest.reduce((s, g) => s + g.hours, 0), rest.reduce((s, g) => s + g.people, 0)];
  return { rows: list.slice(0, top), other: { key: "", hours, people, perPerson: people ? hours / people : 0, count: rest.length } };
}

/** สีของคลังเทียบค่าเฉลี่ยทุกคลัง: สูงกว่าเกิน 10% แดง · ต่ำกว่าเกิน 10% เขียว · ใกล้เคียงกันเหลือง */
export const warehouseTone = (perPerson: number, average: number | null): "high" | "mid" | "low" =>
  !average ? "low" : perPerson > average * 1.1 ? "high" : perPerson < average * 0.9 ? "low" : "mid";

// ---------- เปรียบเทียบ ----------
/** % เปลี่ยนแปลง · null = เทียบไม่ได้ (ช่วงก่อนไม่มีข้อมูล) */
export const change = (now: number, before: number): number | null => (before > 0 ? round1(((now - before) / before) * 100) : null);
/** ช่วงก่อนหน้ามีข้อมูลครบไหม (เริ่มใช้ลงเวลาในแอปก่อนวันแรกของช่วง) */
export const comparable = (prevFrom: string, goLive: string | null) => !goLive || prevFrom >= goLive;

// ---------- แนวโน้ม ----------
export type OtMonth = OtSummary & { ym: string; from: string; to: string; partial: "" | "start" | "now"; change: number | null };

/** เดือนที่แสดงในกราฟ: ย้อนหลังไม่เกิน 6 เดือน และไม่ก่อนเดือนที่เริ่มใช้แอป */
export function trendMonths(today: string, goLive: string | null, count = 6): string[] {
  const now = today.slice(0, 7);
  return Array.from({ length: count }, (_, i) => addMonths(now, i - count + 1)).filter((m) => !goLive || m >= goLive.slice(0, 7) || m === now);
}

export function monthTrend(rows: OtDashRow[], people: OtPerson[], months: string[], today: string, goLive: string | null): OtMonth[] {
  const out: OtMonth[] = [];
  for (const ym of months) {
    const [from, end] = [`${ym}-01`, lastDay(ym)];
    const partial = end > today || end === today ? "now" : goLive && goLive > from ? "start" : "";
    const to = end < today ? end : today;
    const s = summarize(rows, people, from, to);
    const prev = out.at(-1);
    // เทียบเฉพาะเดือนที่ครบทั้งคู่
    out.push({ ...s, ym, from, to, partial, change: prev && !partial && !prev.partial ? change(s.hours, prev.hours) : null });
  }
  return out;
}

export type OtSlice = { label: string; note: string; hours: number };
/** กราฟแท่งในหน้ารายตำแหน่ง: ช่วงสั้น (≤ 7 วัน) รายวัน · ยาวกว่านั้นทีละ 7 วันนับจากวันแรกของช่วง */
export function slices(rows: OtDashRow[], from: string, to: string): OtSlice[] {
  const days = daysBetween(from, to);
  const step = days <= 7 ? 1 : 7;
  const sum = (a: string, b: string) => rows.reduce((s, r) => (r.approval === "approved" && within(r.work_date, a, b) ? s + rowHours(r) : s), 0);
  return Array.from({ length: Math.ceil(days / step) }, (_, i) => {
    const a = addDays(from, i * step);
    const e = addDays(a, step - 1);
    const b = e < to ? e : to;
    return step === 1
      ? { label: ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."][weekday(a)], note: rangeText(a, a), hours: sum(a, a) }
      : { label: `สัปดาห์ที่ ${i + 1}`, note: rangeText(a, b), hours: sum(a, b) };
  });
}

// ---------- รายพนักงาน ----------
export type OtEmployee = {
  id: string;
  code: string;
  wh: string;
  type: string | null;
  hours: number;
  perWeek: number;
  peak: WeekHours | null;
  weeks: WeekHours[];
  risk: Risk;
  pending: number;
  change: number | null;
};

/** เรียงจากชั่วโมง OT มากไปน้อย · shown = แถวหลังกรองกะแล้ว · all = แถวทุกกะของคนกลุ่มเดียวกัน (ใช้คิดความเสี่ยงทั้งสัปดาห์) */
export function employees(shown: OtDashRow[], all: OtDashRow[], p: OtPeriod, l: OtLimits, goLive: string | null): OtEmployee[] {
  const weeks = weeksByPerson(all, p.from, p.to);
  const m = new Map<string, OtEmployee & { before: number }>();
  for (const r of shown) {
    const [now, before] = [within(r.work_date, p.from, p.to), within(r.work_date, p.prevFrom, p.prevTo)];
    if (!now && !before) continue;
    const e = m.get(r.user_id) ?? { id: r.user_id, code: r.employee_code, wh: r.wh, type: r.employment_type, hours: 0, perWeek: 0, peak: null, weeks: [], risk: "ok" as Risk, pending: 0, change: null, before: 0 };
    if (now && waiting(r)) e.pending += 1;
    if (r.approval === "approved") e[now ? "hours" : "before"] += rowHours(r);
    m.set(r.user_id, e);
  }
  const perWeek = daysBetween(p.from, p.to) / 7;
  const ok = comparable(p.prevFrom, goLive);
  return [...m.values()]
    .filter((e) => e.hours > 0 || e.pending > 0)
    .map(({ before, ...e }) => {
      const w = weeks.get(e.id) ?? [];
      const peak = peakOf(w);
      return { ...e, weeks: w, peak, risk: riskOf(peak?.hours ?? 0, l), perWeek: e.hours / Math.max(1, perWeek), change: ok ? change(e.hours, before) : null };
    })
    .sort((a, b) => b.hours - a.hours || (b.peak?.hours ?? 0) - (a.peak?.hours ?? 0) || a.code.localeCompare(b.code));
}

// ---------- ตัวเลข ----------
/** 1480 → "1,480" · 46.5 → "46.5" (จำนวนเต็มไม่มีทศนิยม) */
export const fmtOt = (v: number) => round1(v).toLocaleString("en-US", { maximumFractionDigits: 1 });
export const fmtPer = (v: number | null) => (v === null ? "–" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
/** ค่าสูงสุดของแกนกราฟ แบ่งช่องเท่ากันด้วยเลขกลม */
export function axis(max: number, parts = 5): { max: number; ticks: number[] } {
  const raw = Math.max(max, 1) / parts;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 3, 4, 5, 6, 8, 10].map((s) => s * p).find((s) => s >= raw)!;
  return { max: round1(step * parts), ticks: Array.from({ length: parts + 1 }, (_, i) => round1(i * step)) };
}
