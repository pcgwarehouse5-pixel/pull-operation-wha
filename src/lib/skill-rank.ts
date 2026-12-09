// ลำดับทักษะพนักงานในตำแหน่งของตัวเอง (หน้า Dashboard ลำดับทักษะ)
//   วัดจาก "จำนวนทักษะที่ใส่ไว้แล้ว" เทียบกับทักษะทั้งหมดของตำแหน่งนั้น (ตั้งที่ ตั้งค่าตัวเลือก → ทักษะ)
//   มีทักษะมากกว่า = อันดับสูงกว่า · เท่ากันได้อันดับเดียวกัน (1, 1, 3 …) · นับเฉพาะทักษะของตำแหน่งตัวเอง

export type RankInput = {
  id: string;
  code: string;
  name: string;
  nickname: string | null;
  position: string | null;
  warehouse_id: string | null;
  /** ชื่อทักษะที่พนักงานมี (ทุกตำแหน่ง) */
  skills: string[];
};

export type RankedPerson = RankInput & { have: string[]; missing: string[]; count: number; pct: number; rank: number };

export type PositionRank = {
  position: string;
  /** ทักษะทั้งหมดของตำแหน่ง (ตามลำดับที่ตั้ง) */
  skills: string[];
  people: RankedPerson[];
  avg: number;
  full: number;
  none: number;
  /** แต่ละทักษะมีกี่คนในตำแหน่งนี้ */
  coverage: { skill: string; count: number }[];
};

/** ระดับสำหรับแสดงสี (จากสัดส่วนทักษะที่มี) */
export type RankBand = "full" | "high" | "mid" | "low" | "none";
export const BAND_LABEL: Record<RankBand, string> = { full: "ครบทุกทักษะ", high: "มากกว่าครึ่ง", mid: "ครึ่งหนึ่ง", low: "น้อยกว่าครึ่ง", none: "ยังไม่มีทักษะ" };
export function bandOf(count: number, total: number): RankBand {
  if (count <= 0 || total <= 0) return "none";
  if (count >= total) return "full";
  if (count * 2 > total) return "high";
  if (count * 2 === total) return "mid";
  return "low";
}

/**
 * จัดอันดับต่อตำแหน่ง
 * catalog = ตำแหน่ง → ชื่อทักษะของตำแหน่งนั้น (เรียงตามลำดับที่ตั้ง) · ตำแหน่งที่ไม่มีทักษะในรายการไม่นำมาจัดอันดับ
 * เรียงตำแหน่งตามจำนวนคนมากไปน้อย · คนในตำแหน่งเรียงตามอันดับ แล้วตามรหัสพนักงาน
 */
export function rankByPosition(people: RankInput[], catalog: Record<string, string[]>): PositionRank[] {
  const groups = new Map<string, RankInput[]>();
  for (const p of people) {
    const pos = p.position?.trim();
    if (!pos || !catalog[pos]?.length) continue;
    (groups.get(pos) ?? groups.set(pos, []).get(pos)!).push(p);
  }
  const out: PositionRank[] = [];
  for (const [position, list] of groups) {
    const skills = [...new Set(catalog[position])];
    const total = skills.length;
    const scored = list
      .map((p) => {
        const mine = new Set(p.skills);
        const have = skills.filter((s) => mine.has(s));
        return { ...p, have, missing: skills.filter((s) => !mine.has(s)), count: have.length, pct: Math.round((have.length / total) * 100), rank: 0 };
      })
      .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code, "th", { numeric: true }));
    scored.forEach((p, i) => (p.rank = i > 0 && scored[i - 1].count === p.count ? scored[i - 1].rank : i + 1));
    out.push({
      position,
      skills,
      people: scored,
      avg: scored.length ? Math.round((scored.reduce((n, p) => n + p.count, 0) / scored.length) * 10) / 10 : 0,
      full: scored.filter((p) => p.count === total).length,
      none: scored.filter((p) => p.count === 0).length,
      coverage: skills.map((s) => ({ skill: s, count: scored.filter((p) => p.have.includes(s)).length })),
    });
  }
  return out.sort((a, b) => b.people.length - a.people.length || a.position.localeCompare(b.position, "th"));
}
