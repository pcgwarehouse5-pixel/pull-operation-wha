// สถิติการจองคนย้อนหลัง (หน้า สถิติจองคน & คนเหลือ) · ใช้ดูว่าตำแหน่งไหนคนเหลือประจำ (พิจารณาลดคน) หรือขาดบ่อย (พิจารณาเพิ่มคน)
//   1 รอบ = 1 วัน × 1 กะ
//   ตามตำแหน่งของพนักงาน: นับคนละครั้ง เฉพาะคนที่มีทักษะบนบอร์ด และเข้ากะนั้น (ไม่ลา ไม่หยุด)
//     จองแล้ว = ถูกจองเข้าคลังไหนก็ได้ในกะนั้น · เหลือ = ยังพร้อม ไม่ถูกจอง
//   ตามการ์ดตำแหน่งบนบอร์ด: ต้องการ (จากยอดงาน) เทียบจองแล้ว
import type { Booking, PoolPerson, PullShift, SkillReq } from "./pull";

export type StatRound = { date: string; shift: PullShift; pool: PoolPerson[]; boards: { wh: string; reqs: SkillReq[]; bookings: Booking[] }[] };

export type PositionStat = { position: string; rounds: number; avgWorking: number; avgBooked: number; avgLeft: number; minLeft: number; maxLeft: number; usePct: number | null };
export type SkillStat = { skill: string; rounds: number; known: number; avgNeed: number | null; avgBooked: number; shortRounds: number; shortPeople: number };
export type DayPoint = { date: string; shift: PullShift; working: number; booked: number; left: number };

const r1 = (n: number) => Math.round(n * 10) / 10;
export const posName = (p: PoolPerson) => p.emp_position?.trim() || "ไม่ระบุตำแหน่ง";

/** คนที่นับในรอบนั้น: มีทักษะบนบอร์ด · คลังต้นสังกัดตรงกับที่เลือก (ว่าง = ทุกคลัง) · เข้ากะนั้น */
function counted(round: StatRound, homeWh: string | null) {
  const skills = new Set(round.boards.flatMap((b) => b.reqs.map((q) => q.skill_name)));
  return round.pool.filter((p) => p.status !== "unavailable" && p.skills.some((s) => skills.has(s)) && (!homeWh || p.warehouse_id === homeWh));
}
const isBooked = (p: PoolPerson) => p.status === "booked_here" || p.status === "busy";

/** รายรอบ (ใช้วาดกราฟ) */
export function roundPoints(rounds: StatRound[], homeWh: string | null): DayPoint[] {
  return rounds.map((r) => {
    const list = counted(r, homeWh);
    const booked = list.filter(isBooked).length;
    return { date: r.date, shift: r.shift, working: list.length, booked, left: list.length - booked };
  });
}

/** ตามตำแหน่งของพนักงาน · เรียงตามคนเหลือเฉลี่ยมากไปน้อย */
export function positionStats(rounds: StatRound[], homeWh: string | null): PositionStat[] {
  const acc = new Map<string, { w: number[]; b: number[]; l: number[] }>();
  rounds.forEach((r, i) => {
    const per = new Map<string, { w: number; b: number }>();
    for (const p of counted(r, homeWh)) {
      const x = per.get(posName(p)) ?? { w: 0, b: 0 };
      x.w++;
      if (isBooked(p)) x.b++;
      per.set(posName(p), x);
    }
    // ตำแหน่งที่รอบนี้ไม่มีคนเข้ากะ นับเป็น 0 (ให้ค่าเฉลี่ยเป็นต่อรอบจริง)
    for (const k of per.keys()) if (!acc.has(k)) acc.set(k, { w: Array(i).fill(0), b: Array(i).fill(0), l: Array(i).fill(0) });
    for (const [k, a] of acc) {
      const x = per.get(k) ?? { w: 0, b: 0 };
      a.w.push(x.w);
      a.b.push(x.b);
      a.l.push(x.w - x.b);
    }
  });
  const avg = (xs: number[]) => (xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : 0);
  return [...acc]
    .map(([position, a]) => {
      const w = avg(a.w);
      const b = avg(a.b);
      return { position, rounds: a.w.length, avgWorking: r1(w), avgBooked: r1(b), avgLeft: r1(avg(a.l)), minLeft: a.l.length ? Math.min(...a.l) : 0, maxLeft: a.l.length ? Math.max(...a.l) : 0, usePct: w > 0 ? Math.round((b / w) * 100) : null };
    })
    .sort((x, y) => y.avgLeft - x.avgLeft || x.position.localeCompare(y.position, "th"));
}

/** ตามการ์ดตำแหน่งบนบอร์ด (รวมทุกคลังที่อยู่ในรอบ) · ต้องการเฉลี่ยคิดเฉพาะรอบที่คำนวณได้ · เรียงตามรอบที่ขาดมากไปน้อย */
export function skillStats(rounds: StatRound[]): SkillStat[] {
  const acc = new Map<string, { order: number; rounds: number; known: number; need: number; booked: number; short: number; shortPeople: number }>();
  for (const r of rounds) {
    const per = new Map<string, { order: number; need: number | null; booked: number }>();
    for (const b of r.boards) {
      for (const q of b.reqs) {
        const x = per.get(q.skill_name) ?? { order: q.skill_order, need: 0, booked: 0 };
        x.order = Math.min(x.order, q.skill_order);
        x.need = x.need === null || !q.complete || q.required === null ? null : x.need + q.required;
        per.set(q.skill_name, x);
      }
      for (const k of b.bookings) {
        const x = per.get(k.skill_name);
        if (x && k.status === "booked") x.booked++;
      }
    }
    for (const [skill, x] of per) {
      const a = acc.get(skill) ?? { order: x.order, rounds: 0, known: 0, need: 0, booked: 0, short: 0, shortPeople: 0 };
      a.order = Math.min(a.order, x.order);
      a.rounds++;
      a.booked += x.booked;
      if (x.need !== null) {
        a.known++;
        a.need += x.need;
        if (x.booked < x.need) {
          a.short++;
          a.shortPeople += x.need - x.booked;
        }
      }
      acc.set(skill, a);
    }
  }
  return [...acc]
    .sort((x, y) => x[1].order - y[1].order || x[0].localeCompare(y[0], "th"))
    .map(([skill, a]) => ({ skill, rounds: a.rounds, known: a.known, avgNeed: a.known ? r1(a.need / a.known) : null, avgBooked: a.rounds ? r1(a.booked / a.rounds) : 0, shortRounds: a.short, shortPeople: a.shortPeople }));
}
