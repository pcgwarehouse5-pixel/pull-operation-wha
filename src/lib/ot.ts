// ชนิดข้อมูลและตัวช่วยของ OT (ชั่วโมงคำนวณในฐานข้อมูล: ot_rows_core) ทดสอบได้ด้วย tests/ot-lib.test.mjs

export type OtRow = {
  user_id: string;
  work_date: string;
  day_type: "normal" | "OFF" | "HOL";
  shift_code: string | null;
  first_in: string;
  last_out: string;
  normal_hours: number;
  normal_rate: number | null;
  ot_hours: number;
  ot_rate: number | null;
  /** OT ของกะวันเสาร์ส่วนที่เลยเที่ยงคืนเข้าวันอาทิตย์ (หน้าร้าน · 0065) */
  sun_ot_hours?: number;
  sun_ot_rate?: number | null;
  approval: "pending" | "changed" | "approved" | "rejected";
  decided_by_name: string | null;
  decided_at: string | null;
  note: string | null;
};

export type TeamOtRow = OtRow & {
  employee_code: string;
  first_name_th: string;
  last_name_th: string | null;
  nickname: string | null;
  position: string | null;
  salary_code: string | null;
  employment_type: string | null;
};

type Tone = "slate" | "blue" | "green" | "amber" | "red";
export const APPROVAL: Record<OtRow["approval"], { label: string; tone: Tone }> = {
  pending: { label: "รออนุมัติ", tone: "amber" },
  changed: { label: "เวลาเปลี่ยน รออนุมัติใหม่", tone: "amber" },
  approved: { label: "อนุมัติแล้ว", tone: "green" },
  rejected: { label: "ไม่อนุมัติ", tone: "red" },
};

export const DAY_TYPE: Record<OtRow["day_type"], string> = { normal: "วันทำงาน", OFF: "วันหยุดประจำสัปดาห์", HOL: "วันนักขัตฤกษ์" };

/** ป้ายอัตรา เช่น 1.5 → "OT 1.5" */
export const rateLabel = (r: number) => `OT ${Number(r).toString()}`;

/** ชั่วโมงแต่ละช่วงของวันนั้น เรียงตามเวลา: ชั่วโมงปกติวันหยุด (normal_rate) · OT (ot_rate) · OT หลังเที่ยงคืนวันเสาร์ (sun_ot_rate) */
export function otParts(r: Pick<OtRow, "normal_hours" | "normal_rate" | "ot_hours" | "ot_rate" | "sun_ot_hours" | "sun_ot_rate">): { rate: number; hours: number }[] {
  return [[r.normal_rate, r.normal_hours], [r.ot_rate, r.ot_hours], [r.sun_ot_rate, r.sun_ot_hours]]
    .filter(([rate, h]) => Number(h) > 0 && rate !== null && rate !== undefined)
    .map(([rate, h]) => ({ rate: Number(rate), hours: Number(h) }));
}

/** ชั่วโมง OT หลังเลิกกะทั้งหมด (รวมส่วนหลังเที่ยงคืน) */
export const otTotal = (r: { ot_hours: number; sun_ot_hours?: number }) => (Number(r.ot_hours) || 0) + (Number(r.sun_ot_hours) || 0);

/** รวมชั่วโมงแยกตามอัตรา */
export function otBuckets(rows: Parameters<typeof otParts>[0][]): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of rows) for (const p of otParts(r)) m.set(p.rate, (m.get(p.rate) ?? 0) + p.hours);
  return new Map([...m.entries()].sort((a, b) => a[0] - b[0]));
}

/** อัตราทั้งหมดที่พบ (ใช้เป็นหัวคอลัมน์รายงาน) */
export function ratesOf(rows: Parameters<typeof otBuckets>[0]): number[] {
  return [...otBuckets(rows).keys()];
}

export const fmtHours = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1));
