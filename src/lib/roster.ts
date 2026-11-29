// ใครอยู่ในตารางกะ (ทดสอบด้วย tests/roster.test.mjs · ไฟล์นี้ห้าม import แบบ "@/")

/**
 * แสดงในตารางกะไหม (ผู้ใช้กำหนด 28 พ.ย. 2569: คนลาออกไม่อยู่ในตารางกะ)
 * - ทำงานอยู่: แสดง ยกเว้นตั้ง "ไม่แสดงในตารางกะ" (แต่ถ้ามีกะในช่วงนี้อยู่แล้วยังแสดง)
 * - ลาออกแล้ว: แสดงเฉพาะเมื่อดูช่วงวันที่ก่อนวันลาออกทั้งหมด และมีกะในช่วงนั้น (ดูย้อนหลังเดือนที่ยังทำงานอยู่ได้)
 */
export function onRoster(
  e: { status: string; resigned_date?: string | null; exclude_from_shift: boolean },
  lastViewDate: string,
  hasShifts: boolean,
): boolean {
  if (e.status !== "active") return !!e.resigned_date && lastViewDate < e.resigned_date && hasShifts;
  return !e.exclude_from_shift || hasShifts;
}
