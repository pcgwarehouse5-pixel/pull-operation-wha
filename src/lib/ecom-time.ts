// เวลาไปทำงาน Ecom ของพนักงานคุมรับ-คุมจ่าย (ใส่ตอนลงเวลาออก) · กติกาเดียวกับ set_ecom_worktimes (0062) ซึ่งตรวจซ้ำเสมอ
// (ไฟล์นี้ห้าม import แบบ "@/" เทสต์รันตรงด้วย node · ทดสอบที่ tests/ecom-time.test.mjs และ tests/db-ecom-time.test.mjs)
export const MAX_RANGES = 4;
export type EcomRange = { from: string; to: string }; // "HH:MM" เวลาไทย
export type EcomRow = { user_id: string; work_date: string; start_at: string; end_at: string };
export type EcomError = "need" | "window" | "overlap" | "noIn";

const MIN = 60_000;
const DAY = 1440 * MIN;
const BKK = 7 * 60 * MIN;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const at = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+07:00`);

/** "13:00" เวลาไทยของเวลาจริง */
export const thaiHhmm = (iso: string | number) => new Date(new Date(iso).getTime() + BKK).toISOString().slice(11, 16);
export const toRange = (r: Pick<EcomRow, "start_at" | "end_at">): EcomRange => ({ from: thaiHhmm(r.start_at), to: thaiHhmm(r.end_at) });
export const minutesOf = (rows: Pick<EcomRow, "start_at" | "end_at">[]) => rows.reduce((n, r) => n + (Date.parse(r.end_at) - Date.parse(r.start_at)) / MIN, 0);

/** แปลง HH:MM เป็นเวลาจริงของวันทำงาน (กะดึก: เวลาก่อนเข้างาน = หลังเที่ยงคืน) และตรวจว่าอยู่ในเวลาทำงาน */
export function resolveEcom(ranges: EcomRange[], workDate: string, firstIn: string | null, lastOut: string | number): { rows: { start_at: string; end_at: string }[]; error: EcomError | null } {
  const fail = (error: EcomError) => ({ rows: [], error });
  if (!ranges.length) return { rows: [], error: null };
  if (!firstIn) return fail("noIn");
  const lo = Math.floor(Date.parse(firstIn) / MIN) * MIN;
  const hi = new Date(lastOut).getTime();
  const out: [number, number][] = [];
  for (const r of ranges) {
    if (!HHMM.test(r.from) || !HHMM.test(r.to) || r.from === r.to) return fail("need");
    let s = at(workDate, r.from);
    if (s < lo) s += DAY;
    let e = at(new Date(s + BKK).toISOString().slice(0, 10), r.to);
    if (e <= s) e += DAY;
    if (e > hi) return fail("window");
    if (out.some(([a, b]) => s < b && a < e)) return fail("overlap");
    out.push([s, e]);
  }
  return { rows: out.map(([s, e]) => ({ start_at: new Date(s).toISOString(), end_at: new Date(e).toISOString() })), error: null };
}

/** คลังและตำแหน่งคุมรับ-คุมจ่ายที่ไป Ecom ได้ (ค่าตั้งค่า shifts.ecom ช่อง warehouses / check) */
export function canLogEcom(rule: unknown, warehouseCode: string | null | undefined, position: string | null | undefined): boolean {
  const o = (rule && typeof rule === "object" ? rule : {}) as Record<string, unknown>;
  const has = (list: unknown, v: string | null | undefined) => !!v?.trim() && typeof list === "string" && list.split(",").some((x) => x.trim() === v.trim());
  return has(o.warehouses, warehouseCode) && has(o.check, position);
}
