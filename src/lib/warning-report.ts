// สรุปใบเตือนสำหรับ HR: คลังไหน ใครโดนเรื่องอะไร กี่ใบ (ไม่แตะฐานข้อมูล ทดสอบด้วย tests/warning-report.test.mjs)
// ข้อมูลมาจาก warning_report() · migration 0066
export type WarningRow = {
  id: string; user_id: string | null; employee_code: string | null; name: string; nickname: string | null; position: string | null;
  warehouse_id: string | null; resigned: boolean; letter_no: number; level: "verbal" | "written"; level_no: number;
  topic: string; hr_code: string; hr_detail: string; incident_date: string; issued_on: string; acked_at: string | null;
};
export type WarningReport = { synced_at: string | null; rows: WarningRow[] };

export const LEVEL_TEXT = { verbal: "ด้วยวาจา", written: "ลายลักษณ์อักษร" };
/** คลังของคนที่ไม่พบรหัสในทะเบียน */
export const NO_WH = "-";
export const whOf = (r: Pick<WarningRow, "warehouse_id">) => r.warehouse_id ?? NO_WH;
/** คนเดียวกัน = พนักงานในทะเบียน · ไม่พบในทะเบียน = รหัส แล้วค่อยเป็นชื่อ */
export const personKey = (r: Pick<WarningRow, "user_id" | "employee_code" | "name">) => r.user_id ?? r.employee_code ?? r.name;

export type Count = { key: string; cases: number; people: number };
export type TopicCount = Count & { byWh: Map<string, number> };
export type PersonWarnings = { key: string; person: WarningRow; rows: WarningRow[]; topics: { topic: string; n: number }[]; unsigned: number };

const group = <K>(rows: WarningRow[], key: (r: WarningRow) => K) => {
  const m = new Map<K, WarningRow[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return m;
};
const people = (rows: WarningRow[]) => new Set(rows.map(personKey)).size;
const byCases = (a: Count, b: Count) => b.cases - a.cases || a.key.localeCompare(b.key, "th");

export const byWarehouse = (rows: WarningRow[]): Count[] =>
  [...group(rows, whOf)].map(([key, list]) => ({ key, cases: list.length, people: people(list) })).sort(byCases);

export const byTopic = (rows: WarningRow[]): TopicCount[] =>
  [...group(rows, (r) => r.topic)]
    .map(([key, list]) => ({ key, cases: list.length, people: people(list), byWh: new Map([...group(list, whOf)].map(([w, l]) => [w, l.length])) }))
    .sort(byCases);

/** เรียงจากคนที่โดนมากสุด · เท่ากัน = ใบล่าสุดก่อน */
export const byPerson = (rows: WarningRow[]): PersonWarnings[] =>
  [...group(rows, personKey)]
    .map(([key, list]) => {
      const sorted = [...list].sort((a, b) => b.issued_on.localeCompare(a.issued_on) || b.letter_no - a.letter_no);
      return {
        key, person: sorted[0], rows: sorted, unsigned: list.filter((r) => !r.acked_at).length,
        topics: byTopic(list).map((t) => ({ topic: t.key, n: t.cases })),
      };
    })
    .sort((a, b) => b.rows.length - a.rows.length || b.rows[0].issued_on.localeCompare(a.rows[0].issued_on) || b.rows[0].letter_no - a.rows[0].letter_no);

export type Period = "year" | "month" | "last_month" | "12m" | "custom";
export const PERIOD_TEXT: Record<Period, string> = { year: "ปีนี้", month: "เดือนนี้", last_month: "เดือนก่อน", "12m": "ย้อนหลัง 1 ปี", custom: "กำหนดเอง" };
/** ช่วงวันที่ออกใบ [ตั้งแต่, ถึง] จากวันนี้ (เวลาไทย YYYY-MM-DD) */
export function periodRange(p: Exclude<Period, "custom">, today: string): [string, string] {
  const [y, m, d] = today.split("-").map(Number);
  const iso = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
  if (p === "year") return [iso(y, 1, 1), today];
  if (p === "month") return [iso(y, m, 1), today];
  if (p === "last_month") return [iso(y, m - 1, 1), iso(y, m, 0)];
  return [iso(y - 1, m, d + 1), today];
}
