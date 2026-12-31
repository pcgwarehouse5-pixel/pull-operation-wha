// ข้อมูลสมมติของ Dashboard OT (โหมดดูดีไซน์ตอนพัฒนาเท่านั้น) · รหัส E0001... ไม่ใช่พนักงานจริง
import type { OtDashRow, OtPerson } from "./ot-dashboard";

const PLAN: Record<string, [position: string, people: number, busy: number][]> = {
  "preview-wh-5": [["RT", 24, 9], ["OP", 20, 6], ["Checker Dispatch", 16, 7], ["Picker Ecommerce", 18, 5.5], ["Team Load", 12, 5], ["CT", 12, 4], ["Admin คลัง", 10, 2]],
  "preview-wh-32": [["RT", 14, 7], ["OP", 16, 4], ["Checker Receive", 14, 5], ["Team Load", 10, 4.5], ["CT4F", 12, 3], ["Admin คลัง", 8, 1.5]],
  "preview-wh-5s": [["พนักงาน", 16, 4.5], ["หัวหน้า", 4, 3]],
};
const TYPES = ["monthly_employee", "mou", "daily_worker"];

type Sample = OtPerson & { busy: number; seed: number };
let made: Sample[] | null = null;
const all = (): Sample[] => {
  if (made) return made;
  let i = 0;
  made = Object.entries(PLAN).flatMap(([wh, list]) =>
    list.flatMap(([position, count, busy]) =>
      Array.from({ length: count }, (_, k) => {
        i += 1;
        const seed = (i * 7919) % 997;
        return { id: `ot${i}`, wh, code: `E${String(i).padStart(4, "0")}`, position, employment_type: TYPES[seed % 3], busy: k === 0 ? busy * 3.4 : k === 1 ? busy * 2.6 : busy * (0.5 + (seed % 100) / 90), seed };
      }),
    ),
  );
  return made;
};

export const previewOtPeople = (whs: string[]): OtPerson[] => all().filter((p) => whs.includes(p.wh));

export function previewOtRows(wh: string, from: string, to: string): OtDashRow[] {
  const out: OtDashRow[] = [];
  const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    const work_date = d.toISOString().slice(0, 10);
    const day = Math.floor(t / 86_400_000);
    const sunday = d.getUTCDay() === 0;
    const grow = 1 + (d.getUTCMonth() % 6) * 0.05;
    for (const p of all()) {
      if (p.wh !== wh) continue;
      const roll = (day * 31 + p.seed * 17) % 100;
      if (roll >= (sunday ? 12 : 55)) continue;
      const ot = Math.max(1, Math.min(8, Math.round((p.busy / 3.4) * grow * 2 * (0.7 + (roll % 10) / 14)) / 2));
      const fresh = (Date.parse(`${today}T00:00:00Z`) - t) / 86_400_000 < 4;
      out.push({
        user_id: p.id, wh, work_date, employee_code: p.code, position: p.position, employment_type: p.employment_type,
        day_type: sunday ? "OFF" : "normal", first_in: `${work_date}T${p.seed % 3 === 0 ? "19:55" : "07:55"}:00+07:00`,
        normal_hours: sunday ? 8 : 0, normal_rate: sunday ? (p.employment_type === "monthly_employee" ? 1 : 2) : null,
        ot_hours: ot, ot_rate: sunday ? 3 : 1.5, sun_ot_hours: 0, sun_ot_rate: null,
        approval: fresh && roll % 3 === 0 ? "pending" : roll === 7 ? "rejected" : "approved",
      });
    }
  }
  return out;
}
