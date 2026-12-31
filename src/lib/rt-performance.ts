// ผลงานรถยก RT และพนักงานจัดงาน OP (ข้อมูลและการคำนวณอยู่ที่แอป Warehouse Ops · ไฟล์นี้มีเฉพาะรูปแบบข้อมูลและการตรวจฟอร์มเวลางานนอก)
// (ห้าม import แบบ "@/" เทสต์รันตรงด้วย node · ทดสอบที่ tests/rt-performance.test.mjs)
export type RtTeamKey = "rt" | "op";
export type RtGroup = "star" | "fast" | "busy" | "coach";
export type RtPerson = {
  name: string; rank: number; total: number; points: number; pointsPct: number;
  systemPoints: number; offPoints: number; offHours: number; penalty: number; mistakes: { date: string; cause: string; points?: number }[];
  speed: number | null; speedPct: number | null; speedRank: number | null; hours: number; days: number;
  /** case = รายการที่จัด · drag = พาเลทที่ลากรับ (เฉพาะทีม OP) */
  pallets: { receive: number; replen: number; pick: number; other: number; case?: number; drag?: number };
  group: RtGroup | null; daily: { date: string; points: number; speed: number | null }[]; up: { rank: number; gap: number } | null;
};
export type RtTop = { name: string; rank: number; points: number; speed: number | null; photo: string | null };
export type RtBoard = {
  from: string; to: string; hasData: boolean; pointsTarget: number; speedRanked: number;
  team: { people: number; speed: number | null; avgVolume: number; mistakes: number; penalty: number; offHours: number; pallets: RtPerson["pallets"] };
  top: RtTop[]; me: RtPerson | null; people: RtPerson[] | null;
};
export type RtLog = {
  id: string; task_label: string; started_at: string; ended_at: string | null; minutes: number | null; points: number; note: string | null;
  status: "pending" | "approved" | "rejected"; decided_by_name: string | null; decide_note: string | null;
};
export type RtView = {
  /** isRt = ผู้ใช้อยู่ในทีมที่แสดง (มีหน้าของตัวเองและลงงานนอกได้) */
  boss: boolean; isRt: boolean; team?: RtTeamKey; anchor: string; today: string; dataUntil: string | null; timeSource: string;
  speedTarget: number; monthTarget: number; offPerHour: number; mistakePenalty: number;
  week: RtBoard; month: RtBoard; logs: RtLog[]; tasks: string[]; pendingOff: number;
};

const DAY = 86_400_000;
const BKK = 7 * 3_600_000;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const bkkDate = (ms: number) => new Date(ms + BKK).toISOString().slice(0, 10);

/** เวลาไทยตอนนี้ "HH:MM" */
export const nowHhmm = (ms: number) => new Date(ms + BKK).toISOString().slice(11, 16);
export const thaiDate = bkkDate;

/** พิมพ์ตัวเลขล้วนได้ "1330" → "13:30" (24 ชั่วโมงเสมอ ไม่ขึ้นกับภาษาเครื่อง) */
export function typeHhmm(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
}

/** วันที่ (ปฏิทินไทย) ที่เลือกเริ่มงานได้: วันนี้และย้อนหลัง 2 วัน */
export const offDates = (now: number) => [0, 1, 2].map((n) => bkkDate(now - n * DAY));

export type OffError = "task" | "start" | "end" | "future" | "long";
/** แปลงวันที่ + HH:MM เป็นเวลาจริง · เวลาเสร็จน้อยกว่าเวลาเริ่ม = ข้ามเที่ยงคืน · เวลาเสร็จว่าง = ยังทำอยู่ */
export function resolveOff(f: { task: string; date: string; from: string; to: string }, now: number): { start: string; end: string | null; error: null } | { error: OffError } {
  if (!f.task) return { error: "task" };
  if (!HHMM.test(f.from)) return { error: "start" };
  if (f.to && (!HHMM.test(f.to) || f.to === f.from)) return { error: "end" };
  const start = Date.parse(`${f.date}T${f.from}:00+07:00`);
  if (!Number.isFinite(start)) return { error: "start" };
  if (start > now) return { error: "future" };
  if (!f.to) return now - start > 16 * 3_600_000 ? { error: "long" } : { start: new Date(start).toISOString(), end: null, error: null };
  let end = Date.parse(`${f.date}T${f.to}:00+07:00`);
  if (end < start) end += DAY;
  if (end > now) return { error: "future" };
  if (end - start > 16 * 3_600_000) return { error: "long" };
  return { start: new Date(start).toISOString(), end: new Date(end).toISOString(), error: null };
}

/** เลื่อนไปสัปดาห์/เดือนก่อนหน้าหรือถัดไป (ไม่เกินวันนี้) */
export function moveAnchor(board: Pick<RtBoard, "from" | "to">, dir: 1 | -1, today: string): string {
  const next = new Date(Date.parse(`${dir > 0 ? board.to : board.from}T00:00:00Z`) + dir * DAY).toISOString().slice(0, 10);
  return next > today ? today : next;
}

export const n0 = (v: number) => (Math.round(v) || 0).toLocaleString("en-US");
export const n1 = (v: number) => (Math.round(v * 10) / 10 || 0).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
