// ซ่อนกะของเดือนที่ยังไม่ประกาศ (ตรงกับ my_attendance ในฐานข้อมูล) ให้มุมมองพนักงานเห็นเท่าที่เจ้าตัวเห็น
type Shift = { work_date: string; shift_code: string | null; shift_start: string | null; shift_end: string | null };

export function hideUnpublished<T extends Shift>(rows: T[], published: Set<string>): T[] {
  return rows.map((r) => (published.has(r.work_date.slice(0, 7)) ? r : { ...r, shift_code: null, shift_start: null, shift_end: null }));
}

/** เดือนทั้งหมดในช่วงวันที่ เช่น 2026-11-30 ถึง 2027-01-02 → 2026-11, 2026-12, 2027-01 */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); ) {
    out.push(m);
    const [y, mo] = m.split("-").map(Number);
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  }
  return out;
}
