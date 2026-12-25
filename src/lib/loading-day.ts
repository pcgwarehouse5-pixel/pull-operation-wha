// วันทำงานของงานโหลด: 08:00–07:59 ของวันถัดไป · วันจันทร์เริ่ม 06:00 (กติกาเดียวกับ Warehouse Ops 0060)
export function loadingWorkDate(now = new Date()): string {
  const th = new Date(now.getTime() + 7 * 3_600_000); // เวลาไทย อ่านผ่าน UTC
  const start = th.getUTCDay() === 1 ? 6 : 8;
  if (th.getUTCHours() < start) th.setUTCDate(th.getUTCDate() - 1);
  return th.toISOString().slice(0, 10);
}

/** คะแนน/จำนวนตู้: ทศนิยมสูงสุด 2 ตำแหน่ง (หัวหน้าโหลดร่วมกันหารคะแนน จึงมีเศษได้) */
export const fmtScore = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

export type ScoreRow = { rank: number; name: string; score: number; units: number; me: boolean; cut?: number; cut_units?: number }; // score = สุทธิหลังหัก Complaint (ติดลบได้) · cut มีเฉพาะแถวที่มีสิทธิ์เห็น
/** อันดับของฉัน + อีกกี่คะแนนถึงจะได้อันดับที่สูงขึ้น (คนที่อยู่เหนือขึ้นไปใกล้ที่สุด) */
export function myStanding(rows: ScoreRow[]): { row: ScoreRow; total: number; up: { rank: number; gap: number } | null } | null {
  const row = rows.find((r) => r.me);
  if (!row) return null;
  const above = rows.filter((r) => r.score > row.score).at(-1);
  return { row, total: rows.length, up: above ? { rank: above.rank, gap: Math.round((above.score - row.score) * 100) / 100 } : null };
}
