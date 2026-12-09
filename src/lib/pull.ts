// สูตรและชนิดข้อมูลของ Pull Operation (ทดสอบด้วย tests/pull-lib.test.mjs)

export type PullShift = "morning" | "night";
export const SHIFT_LABEL: Record<PullShift, string> = { morning: "กะเช้า", night: "กะดึก" };

// ---------- เวลาประชุมเริ่มงาน (หัวหน้าคลังจองคนก่อนประชุมประมาณ 1 ชั่วโมง) ----------
/** เวลาประชุมของแต่ละกะ "HH:MM" ตั้งได้ที่หน้ากฎและอัตรา (pull.morning_meeting / pull.night_meeting) */
export type Meetings = Record<PullShift, string>;
export const MEETING_KEYS: Record<PullShift, string> = { morning: "pull.morning_meeting", night: "pull.night_meeting" };
/** ค่าเริ่มต้นเดียวกับ migration 0025 · ใช้เฉพาะตอนยังโหลดค่าที่ตั้งไม่ได้ หรือโหมดตัวอย่าง */
export const DEFAULT_MEETINGS: Meetings = { morning: "08:00", night: "20:00" };
export const isHm = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const hmToMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

/** นาทีของเวลาตอนนี้ตามเวลาไทย (0–1439) */
export function bangkokNowMin(now = new Date()): number {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  return Number(p.find((x) => x.type === "hour")?.value ?? 0) * 60 + Number(p.find((x) => x.type === "minute")?.value ?? 0);
}

/**
 * รอบที่หัวหน้าคลังจะจองต่อไป (เปิดหน้า Pull แล้วเลือกให้อัตโนมัติ)
 * ก่อนประชุมเช้า = กะเช้าวันนี้ · ตั้งแต่ประชุมเช้าถึงก่อนประชุมดึก = กะดึกวันนี้ · ตั้งแต่ประชุมดึก = กะเช้าพรุ่งนี้
 */
export function nextRound(today: string, nowMin: number, m: Meetings): { date: string; shift: PullShift } {
  if (nowMin < hmToMin(m.morning)) return { date: today, shift: "morning" };
  if (nowMin < hmToMin(m.night)) return { date: today, shift: "night" };
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return { date: d.toISOString().slice(0, 10), shift: "morning" };
}

/** "กะเช้า · ประชุม 08:00 น." */
export function shiftWithMeeting(shift: PullShift, m: Meetings): string {
  return `${SHIFT_LABEL[shift]} · ประชุม ${m[shift]} น.`;
}

export type PullSkillRow = { warehouse_id: string; skill_name: string; sort_order: number };
export type WorkloadType = { id: string; warehouse_id: string; name: string; unit: string; sort_order: number; is_active: boolean };
export type PullTask = { id: string; warehouse_id: string; workload_type_id: string; skill_name: string; is_active: boolean };
export type TaskRate = { task_id: string; warehouse_id: string; effective_from: string; per_hour: number; note: string | null; created_at: string };
export type ShiftHours = { warehouse_id: string; shift: PullShift; effective_from: string; hours: number; note: string | null; created_at: string };
export type SkillCount = { warehouse_id: string; skill_name: string; people: number };
/** กฎแตกยอด (migration 0037): ยอดของประเภทงาน = ยอดหลัก × share_pct% ÷ divisor · source = null คือกลับไปกรอกเอง */
export type TypeSplit = { type_id: string; warehouse_id: string; effective_from: string; source_type_id: string | null; share_pct: number | null; divisor: number | null; note: string | null; created_at: string };

export type PullConfig = {
  skillNames: string[]; // ชื่อทักษะทั้งหมดที่เปิดใช้ (ไม่ซ้ำ)
  skillPositions: Record<string, string[]>; // ทักษะนี้อยู่ในตำแหน่งไหนบ้าง
  pullSkills: PullSkillRow[];
  types: WorkloadType[];
  tasks: PullTask[];
  rates: TaskRate[];
  hours: ShiftHours[];
  counts: SkillCount[];
  splits?: TypeSplit[];
};

type Dated = { effective_from: string };

/** ค่าที่ใช้ ณ วันที่ (ค่าล่าสุดที่เริ่มใช้ไม่เกินวันนั้น) ไม่มี = null (ไม่ตีเป็น 0) */
export function valueAt<T extends Dated>(list: T[], date: string): T | null {
  let best: T | null = null;
  for (const x of list) if (x.effective_from <= date && (!best || x.effective_from > best.effective_from)) best = x;
  return best;
}

/** ค่าที่ตั้งไว้ล่วงหน้า (เริ่มใช้หลังวันนั้น) ตัวที่ใกล้ที่สุด */
export function nextChange<T extends Dated>(list: T[], date: string): T | null {
  let best: T | null = null;
  for (const x of list) if (x.effective_from > date && (!best || x.effective_from < best.effective_from)) best = x;
  return best;
}

/** 1 คนทำได้ต่อกะ = Productivity ต่อชั่วโมง × ชั่วโมงต่อกะ */
export function perShift(perHour: number | null | undefined, hours: number | null | undefined): number | null {
  if (!perHour || !hours || perHour <= 0 || hours <= 0) return null;
  return Math.round(perHour * hours * 100) / 100;
}

export function rateOf(cfg: PullConfig, taskId: string, date: string) {
  return valueAt(cfg.rates.filter((r) => r.task_id === taskId), date);
}

export function hoursOf(cfg: PullConfig, wh: string, shift: PullShift, date: string) {
  return valueAt(cfg.hours.filter((h) => h.warehouse_id === wh && h.shift === shift), date);
}

/** งานที่ใช้คำนวณจริงของคลัง: งานที่เปิดอยู่ ประเภทงานเปิดอยู่ และทักษะเปิดให้คลังดึง */
export function activeTasks(cfg: PullConfig, wh: string) {
  const pulled = new Set(cfg.pullSkills.filter((s) => s.warehouse_id === wh).map((s) => s.skill_name));
  const types = new Map(cfg.types.filter((t) => t.warehouse_id === wh && t.is_active).map((t) => [t.id, t]));
  return cfg.tasks.filter((k) => k.warehouse_id === wh && k.is_active && types.has(k.workload_type_id) && pulled.has(k.skill_name));
}

// ---------- แตกยอดอัตโนมัติ (สูตรเดียวกับ pull_volume_at ในฐานข้อมูล) ----------
export type ActiveSplit = { source_type_id: string; share_pct: number; divisor: number; effective_from: string };

/** กฎแตกยอดที่ใช้ ณ วันที่ (null = กรอกเอง) */
export function splitOf(cfg: PullConfig, typeId: string, date: string): ActiveSplit | null {
  const s = valueAt((cfg.splits ?? []).filter((x) => x.type_id === typeId), date);
  if (!s || !s.source_type_id || !s.share_pct || !s.divisor) return null;
  return { source_type_id: s.source_type_id, share_pct: s.share_pct, divisor: s.divisor, effective_from: s.effective_from };
}

/** กฎล่าสุดของประเภทงาน (รวมที่ตั้งล่วงหน้า และกฎ "กลับไปกรอกเอง") ไม่มี = null */
export function latestSplit(cfg: PullConfig, typeId: string): TypeSplit | null {
  return valueAt((cfg.splits ?? []).filter((x) => x.type_id === typeId), "9999-12-31");
}

/** ยอดที่แตกได้จากยอดหลัก: ยอดหลัก × % ÷ ตัวหาร */
export function splitVolume(source: number, s: { share_pct: number; divisor: number }): number {
  return (source * s.share_pct) / 100 / s.divisor;
}

/** ประเภทงานที่หัวหน้าต้องกรอกเอง ณ วันที่ (เปิดใช้อยู่และไม่ได้แตกจากยอดหลัก) */
export function inputTypes(cfg: PullConfig, wh: string, date: string): WorkloadType[] {
  return cfg.types.filter((t) => t.warehouse_id === wh && t.is_active && !splitOf(cfg, t.id, date)).sort((a, b) => a.sort_order - b.sort_order);
}

/** ประเภทงานที่แตกจากยอดหลักนี้ ณ วันที่ */
export function splitChildren(cfg: PullConfig, sourceId: string, date: string): { type: WorkloadType; split: ActiveSplit }[] {
  const out: { type: WorkloadType; split: ActiveSplit }[] = [];
  for (const type of cfg.types) {
    const split = type.is_active ? splitOf(cfg, type.id, date) : null;
    if (split?.source_type_id === sourceId) out.push({ type, split });
  }
  return out.sort((a, b) => a.type.sort_order - b.type.sort_order);
}

/** ยอดงานที่ใช้คำนวณ: งานที่แตกจากยอดหลัก = ยอดหลัก × % ÷ ตัวหาร / อื่นๆ = ยอดที่กรอก · ยังไม่กรอก = null */
export function effectiveVolumes(cfg: PullConfig, wh: string, date: string, raw: Record<string, number | null | undefined>): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const t of cfg.types.filter((x) => x.warehouse_id === wh)) {
    const s = splitOf(cfg, t.id, date);
    const v = s ? raw[s.source_type_id] : raw[t.id];
    out[t.id] = v === undefined || v === null || !Number.isFinite(v) ? null : s ? splitVolume(v, s) : v;
  }
  return out;
}

export type Readiness = {
  skills: boolean;
  productivity: boolean;
  mapping: boolean;
  hours: boolean;
  skillsWithoutTask: string[];
  typesWithoutSkill: string[];
  tasksWithoutRate: number;
};

/** ความพร้อมของการตั้งค่า 4 ขั้นของคลังหนึ่ง ณ วันที่ */
export function readiness(cfg: PullConfig, wh: string, date: string): Readiness {
  const pulled = cfg.pullSkills.filter((s) => s.warehouse_id === wh).map((s) => s.skill_name);
  const tasks = activeTasks(cfg, wh);
  const types = cfg.types.filter((t) => t.warehouse_id === wh && t.is_active);
  const skillsWithoutTask = pulled.filter((s) => !tasks.some((k) => k.skill_name === s));
  // ยอดหลักที่แตกไปให้งานอื่น ไม่ต้องผูกทักษะเอง
  const isSource = (id: string) => types.some((x) => splitOf(cfg, x.id, date)?.source_type_id === id);
  const typesWithoutSkill = types.filter((t) => !tasks.some((k) => k.workload_type_id === t.id) && !isSource(t.id)).map((t) => t.name);
  const tasksWithoutRate = tasks.filter((k) => !rateOf(cfg, k.id, date)).length;
  return {
    skills: pulled.length > 0,
    productivity: tasks.length > 0 && tasksWithoutRate === 0,
    mapping: types.length > 0 && skillsWithoutTask.length === 0 && typesWithoutSkill.length === 0,
    hours: !!hoursOf(cfg, wh, "morning", date) && !!hoursOf(cfg, wh, "night", date),
    skillsWithoutTask,
    typesWithoutSkill,
    tasksWithoutRate,
  };
}

/** แสดงตัวเลขแบบไทย ตัดศูนย์ท้าย (30 / 32.5) */
export function num(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
}

/** ตรวจตัวเลขที่พิมพ์: ต้องมากกว่า 0 และไม่เกิน max คืน null ถ้าใช้ไม่ได้ */
export function parsePositive(text: string, max: number): number | null {
  const s = text.replace(/,/g, "").trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = Number(s);
  return v > 0 && v <= max ? Math.round(v * 100) / 100 : null;
}

// ---------- หน้าตาของทักษะ (ไอคอน + สี) เดาจากชื่อ ----------
export type SkillIcon = "forklift" | "clipboard" | "cart" | "trolley" | "truck" | "box";
export type SkillStyle = { icon: SkillIcon; color: string; tint: string };

const C = {
  red: ["#e5484d", "#fdecec"],
  green: ["#1e8e5a", "#e6f4ec"],
  amber: ["#e8930c", "#fdf3e1"],
  blue: ["#2563eb", "#e8effd"],
  purple: ["#7c3aed", "#f1eafd"],
  teal: ["#0f8b8d", "#e2f3f3"],
} as const;

export function skillStyle(name: string): SkillStyle {
  const n = name.toLowerCase();
  const icon: SkillIcon = /^rt/.test(n)
    ? "forklift"
    : /เช็ค|checker/.test(n)
      ? "clipboard"
      : /picker/.test(n)
        ? "cart"
        : /^op/.test(n)
          ? "trolley"
          : /โหลด|load/.test(n)
            ? "truck"
            : "box";
  const key: keyof typeof C = /^op/.test(n)
    ? "purple"
    : /เช็ค|checker/.test(n)
      ? "amber"
      : /picker/.test(n)
        ? "blue"
        : /เติม/.test(n)
          ? "green"
          : /รับ/.test(n)
            ? "red"
            : /จ่าย/.test(n)
              ? "blue"
              : /โหลด|load/.test(n)
                ? "teal"
                : "red";
  return { icon, color: C[key][0], tint: C[key][1] };
}

// ---------- คำนวณคนที่ต้องการ (สูตรเดียวกับฟังก์ชัน pull_requirements ในฐานข้อมูล) ----------
export type ReqRow = {
  skill_name: string;
  skill_order: number;
  workload_type_id: string;
  type_name: string;
  type_order: number;
  unit: string;
  volume: number | null;
  hours: number | null;
  per_hour: number | null;
  fte: number | null; // ยอดงาน ÷ (ชั่วโมง × Productivity)
};
export type SkillReq = { skill_name: string; skill_order: number; fte: number | null; required: number | null; complete: boolean; missing: string | null };

/** ปัดขึ้นเสมอ (กันเศษทศนิยมเล็กมากจากการหาร เช่น 0.7 + 0.3 = 0.9999999999999999) */
export function ceilPeople(fte: number): number {
  return Math.max(0, Math.ceil(fte - 1e-9));
}

/** รายละเอียดทีละงาน ณ คลัง/วัน/กะ · raw = ยอดที่กรอกต่อประเภทงาน (ไม่มี = ยังไม่กรอก) · งานที่แตกจากยอดหลักคิดยอดให้เอง */
export function requirementRows(cfg: PullConfig, wh: string, date: string, shift: PullShift, raw: Record<string, number | null | undefined>): ReqRow[] {
  const hours = hoursOf(cfg, wh, shift, date)?.hours ?? null;
  const volumes = effectiveVolumes(cfg, wh, date, raw);
  const order = new Map(cfg.pullSkills.filter((s) => s.warehouse_id === wh).map((s) => [s.skill_name, s.sort_order]));
  const types = new Map(cfg.types.map((t) => [t.id, t]));
  return activeTasks(cfg, wh)
    .map((k) => {
      const t = types.get(k.workload_type_id)!;
      const v = volumes[t.id];
      const volume = v === undefined || v === null || !Number.isFinite(v) ? null : v;
      const per_hour = rateOf(cfg, k.id, date)?.per_hour ?? null;
      const fte = volume !== null && hours && hours > 0 && per_hour && per_hour > 0 ? volume / (hours * per_hour) : null;
      return { skill_name: k.skill_name, skill_order: order.get(k.skill_name) ?? 0, workload_type_id: t.id, type_name: t.name, type_order: t.sort_order, unit: t.unit, volume, hours, per_hour, fte };
    })
    .sort((a, b) => a.skill_order - b.skill_order || a.type_order - b.type_order);
}

/** คนที่ต้องการต่อทักษะ: รวมทุกงานของทักษะ แล้วปัดขึ้นครั้งเดียว · ข้อมูลไม่ครบ = null (ไม่ตีเป็น 0) */
export function skillRequirements(cfg: PullConfig, wh: string, rows: ReqRow[]): SkillReq[] {
  return cfg.pullSkills
    .filter((s) => s.warehouse_id === wh)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((s) => {
      const mine = rows.filter((r) => r.skill_name === s.skill_name);
      const complete = mine.length > 0 && mine.every((r) => r.fte !== null);
      const sum = mine.reduce((n, r) => n + (r.fte ?? 0), 0);
      const missing = !mine.length
        ? "ยังไม่ผูกประเภทงาน"
        : mine.some((r) => r.hours === null)
          ? "ยังไม่ตั้งชั่วโมงต่อกะ"
          : mine.some((r) => r.per_hour === null)
            ? "ยังไม่ตั้ง Productivity"
            : mine.some((r) => r.volume === null)
              ? "ยังไม่กรอกยอดงาน"
              : null;
      return { skill_name: s.skill_name, skill_order: s.sort_order, fte: complete ? Math.round(sum * 10000) / 10000 : null, required: complete ? ceilPeople(sum) : null, complete, missing };
    });
}

/** รวมคนที่ต้องการ: ต้องครบทุกทักษะ ไม่อย่างนั้นแสดง — (ไม่ตีเป็นตัวเลขที่ต่ำกว่าความจริง) */
export function totalRequired(reqs: SkillReq[]): number | null {
  if (!reqs.length || reqs.some((r) => !r.complete)) return null;
  return reqs.reduce((n, r) => n + (r.required ?? 0), 0);
}

/** ตรวจยอดงานที่พิมพ์: ว่าง = ยังไม่กรอก (null) / ตัวเลข 0 ขึ้นไป / อื่นๆ = ใช้ไม่ได้ */
export function parseVolume(text: string, max = 10000000): { ok: boolean; value: number | null } {
  const s = text.replace(/,/g, "").trim();
  if (!s) return { ok: true, value: null };
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, value: null };
  const v = Math.round(Number(s) * 100) / 100;
  return v <= max ? { ok: true, value: v } : { ok: false, value: null };
}

/** จัดรูปตัวเลขขณะพิมพ์ให้มีคอมมาคั่นหลักพัน (1300 → 1,300 / 1234.5 → 1,234.5) ตัดตัวอักษรอื่นทิ้ง */
export function formatTyping(text: string): string {
  const clean = text.replace(/[^\d.]/g, "");
  const dot = clean.indexOf(".");
  const int = (dot < 0 ? clean : clean.slice(0, dot)).replace(/^0+(?=\d)/, "");
  const dec = dot < 0 ? null : clean.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  const withCommas = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return dec === null ? withCommas : `${withCommas || "0"}.${dec}`;
}

/**
 * พิมพ์ในช่องยอดงาน: จัดรูปคอมมา แล้วคืนตำแหน่งเคอร์เซอร์ที่ถูกต้อง (หลังตัวเลขที่เพิ่งพิมพ์)
 * raw = ค่าในช่องหลังพิมพ์ · caret = ตำแหน่งเคอร์เซอร์ตอนนั้น
 */
export function typeVolume(raw: string, caret: number): { text: string; caret: number } {
  const text = formatTyping(raw);
  // นับตัวเลขก่อนเคอร์เซอร์หลังจัดรูปแบบเดียวกัน (ตัดศูนย์นำหน้า / .5 → 0.5 ให้ตรงกัน)
  const before = formatTyping(raw.slice(0, Math.max(0, caret))).replace(/[^\d.]/g, "").length;
  return { text, caret: Math.min(caretAfterDigits(text, before), text.length) };
}

/** ตำแหน่งเคอร์เซอร์หลังจัดรูป: วางหลังตัวเลขตัวที่ n เท่าเดิม */
export function caretAfterDigits(formatted: string, digitsBefore: number): number {
  if (digitsBefore <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/[\d.]/.test(formatted[i])) seen++;
    if (seen === digitsBefore) return i + 1;
  }
  return formatted.length;
}

// ---------- คลังกลางและการจอง (หน้าสรุปกำลังพล / ดึงคน) ----------
export type PoolStatus = "ready" | "booked_here" | "busy" | "unavailable";
export type PoolPerson = {
  user_id: string;
  employee_code: string;
  name: string;
  nickname: string | null;
  emp_position: string | null;
  warehouse_id: string;
  warehouse_code: string;
  shift_code: string | null;
  start_min: number | null;
  status: PoolStatus;
  reason: string | null;
  skills: string[];
  booking_id: string | null;
  booked_to: string | null;
  booked_to_code: string | null;
  booked_skill: string | null;
};
export type Booking = { id: string; work_date: string; shift: PullShift; user_id: string; from_warehouse_id: string | null; to_warehouse_id: string; skill_name: string; status: "booked" | "cancelled"; break_time: string | null; booked_at: string; map_x?: number | null; map_y?: number | null; map_at?: string | null; duty?: string | null };

export const STATUS_LABEL: Record<PoolStatus, string> = { ready: "ว่าง", booked_here: "รับงานแล้ว", busy: "ติดภารกิจ", unavailable: "ไม่พร้อม" };

export type SkillSummary = {
  skill: string;
  total: number; // คนในคลังกลางที่มีทักษะนี้และเข้ากะนี้ (รวมที่ถูกจองแล้ว)
  need: number | null; // ต้องการ (null = ยังคำนวณไม่ได้)
  booked: number; // จองเข้าคลังนี้แล้ว (วัน/กะนี้)
  waiting: number | null; // ยังต้องจองอีก
  left: number; // คนที่ยังว่าง พร้อมดึง
  rate: number | null; // % จองแล้วเทียบที่ต้องการ
};

const working = (p: PoolPerson) => p.status === "ready" || p.status === "booked_here" || p.status === "busy";

/**
 * สรุปต่อทักษะ + ภาพรวม (คนที่มีหลายทักษะนับครั้งเดียวในภาพรวม)
 * นับเฉพาะคนและการจองของตำแหน่งที่อยู่บนบอร์ด (ทักษะที่ผูกงาน) · คนที่ไม่มีทักษะบนบอร์ดเลยไม่นับ
 * total = booked + left เสมอ = กำลังคนของคลังที่เลือก (จองเข้าคลังนี้แล้ว + ยังว่างพร้อมดึง)
 * elsewhere = คนที่คลังอื่นจองไปแล้วในกะเดียวกัน (ไม่นับใน total แสดงเป็นหมายเหตุ)
 */
export function summarize(reqs: SkillReq[], pool: PoolPerson[], bookings: Booking[]) {
  const skills = new Set(reqs.map((q) => q.skill_name));
  const has = (p: PoolPerson) => p.skills.some((s) => skills.has(s));
  const mine = bookings.filter((b) => b.status === "booked" && skills.has(b.skill_name));
  const rows: SkillSummary[] = reqs.map((q) => {
    const booked = mine.filter((b) => b.skill_name === q.skill_name).length;
    const need = q.complete ? q.required : null;
    return {
      skill: q.skill_name,
      total: pool.filter((p) => working(p) && p.skills.includes(q.skill_name)).length,
      need,
      booked,
      waiting: need === null ? null : Math.max(0, need - booked),
      left: pool.filter((p) => p.status === "ready" && p.skills.includes(q.skill_name)).length,
      rate: need === null ? null : need === 0 ? 100 : Math.min(100, Math.round((booked / need) * 100)),
    };
  });
  const need = totalRequired(reqs);
  const booked = mine.length;
  const left = pool.filter((p) => p.status === "ready" && has(p)).length;
  const elsewhere = pool.filter((p) => p.status === "busy" && has(p)).length;
  return {
    rows,
    total: booked + left,
    need,
    booked,
    elsewhere,
    waiting: need === null ? null : rows.reduce((n, r) => n + (r.waiting ?? 0), 0),
    left,
    rate: need === null ? null : need === 0 ? 100 : Math.min(100, Math.round((booked / need) * 100)),
  };
}

/** คนที่มีทักษะอย่างน้อย 1 ตำแหน่งบนบอร์ด */
export function onBoard(pool: PoolPerson[], skills: Iterable<string>): PoolPerson[] {
  const set = new Set(skills);
  return pool.filter((p) => p.skills.some((s) => set.has(s)));
}

/**
 * รวมกระดานหลายคลังเป็นภาพรวม "ทุกคลัง"
 *   ตำแหน่งชื่อเดียวกันรวมเป็นใบเดียว: ต้องการ = รวมทุกคลัง (คลังไหนยังคำนวณไม่ได้ = ยังไม่รู้)
 *   คลังกลางเป็นชุดเดียวกันทุกคลังในหน่วยงาน: คนที่คลังอื่นจองไป (busy) นับเป็น "จองแล้ว" ของภาพรวม
 *   เรียงตามลำดับบนบอร์ดของแต่ละคลัง (ลำดับเท่ากันเรียงตามคลังที่มาก่อน)
 */
export function mergeBoards(boards: { reqs: SkillReq[]; bookings: Booking[] }[], pool: PoolPerson[]): { reqs: SkillReq[]; bookings: Booking[]; pool: PoolPerson[] } {
  const map = new Map<string, SkillReq & { seen: number }>();
  let seen = 0;
  for (const b of boards) {
    for (const q of b.reqs) {
      const m = map.get(q.skill_name);
      if (!m) {
        map.set(q.skill_name, { ...q, seen: seen++ });
        continue;
      }
      const complete = m.complete && q.complete;
      map.set(q.skill_name, {
        ...m,
        skill_order: Math.min(m.skill_order, q.skill_order),
        complete,
        fte: complete && m.fte !== null && q.fte !== null ? Math.round((m.fte + q.fte) * 10000) / 10000 : null,
        required: complete && m.required !== null && q.required !== null ? m.required + q.required : null,
        missing: m.missing ?? q.missing,
      });
    }
  }
  const reqs: SkillReq[] = [...map.values()]
    .sort((a, b) => a.skill_order - b.skill_order || a.seen - b.seen)
    .map((q) => ({ skill_name: q.skill_name, skill_order: q.skill_order, fte: q.fte, required: q.required, complete: q.complete, missing: q.missing }));
  return {
    reqs,
    bookings: boards.flatMap((b) => b.bookings),
    pool: pool.map((p) => (p.status === "busy" ? { ...p, status: "booked_here" as const } : p)),
  };
}

export type ShortageRow = { skill: string; need: number; have: number; short: number };
export type Shortage = { rows: ShortageRow[]; need: number; fill: number; short: number };

/**
 * กำลังคนพอไหม ณ คลังปลายทาง/วัน/กะ (เฉพาะทักษะที่คำนวณได้แล้ว)
 * have = คนที่มีทักษะนั้นและ "พร้อม" หรือจองเข้าคลังนี้แล้ว · คนหลายทักษะนับในทุกทักษะ
 * fill = จำนวนตำแหน่งที่จัดคนลงได้จริง โดย 1 คนลงได้ 1 ตำแหน่ง (จับคู่ให้ได้มากที่สุด) → short = ขาดรวม
 */
export function staffShortage(reqs: SkillReq[], pool: PoolPerson[]): Shortage {
  const avail = pool.filter((p) => p.status === "ready" || p.status === "booked_here");
  const known = reqs.filter((r) => r.complete && (r.required ?? 0) > 0);
  // คนที่จองเป็นทักษะไว้แล้วนับเฉพาะทักษะที่จอง
  const can = (p: PoolPerson, skill: string) => (p.status === "booked_here" ? p.booked_skill === skill : p.skills.includes(skill));
  const rows = known.map((r) => {
    const need = r.required ?? 0;
    const have = avail.filter((p) => can(p, r.skill_name)).length;
    return { skill: r.skill_name, need, have, short: Math.max(0, need - have) };
  });
  // จับคู่ตำแหน่ง ↔ คน (Kuhn)
  const slots = known.flatMap((r) => Array.from({ length: r.required ?? 0 }, () => r.skill_name));
  const owner = new Map<string, number>();
  const tryFill = (i: number, seen: Set<string>): boolean => {
    for (const p of avail) {
      if (seen.has(p.user_id) || !can(p, slots[i])) continue;
      seen.add(p.user_id);
      const o = owner.get(p.user_id);
      if (o === undefined || tryFill(o, seen)) {
        owner.set(p.user_id, i);
        return true;
      }
    }
    return false;
  };
  let fill = 0;
  for (let i = 0; i < slots.length; i++) if (tryFill(i, new Set())) fill++;
  return { rows, need: slots.length, fill, short: slots.length - fill };
}

/** เวลาเข้างานจากนาที (480 → 08:00) */
export function hhmm(min: number | null | undefined): string {
  if (min === null || min === undefined) return "—";
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// ---------- Dashboard ผู้บริหาร (ตัวเลขรวมจากฟังก์ชัน pull_network) ----------
export type NetRow = {
  work_day: string;
  wh_id: string;
  wh_code: string;
  wh_name: string;
  pool_count: number;
  on_leave: number;
  need: number | null;
  complete: boolean;
  short: number | null;
  booked: number;
  pulled_in: number;
  lent_out: number;
};

export function pct(part: number | null, whole: number | null): number | null {
  if (part === null || whole === null || whole <= 0) return null;
  return Math.round((part / whole) * 100);
}

/** รวมทุกคลังของวันหนึ่ง: ถ้ามีคลังที่ยังคำนวณไม่ได้ ความต้องการ/ยังขาด = null (แสดง —) */
export function networkTotals(rows: NetRow[]) {
  const known = rows.length > 0 && rows.every((r) => r.need !== null);
  const pool = rows.reduce((n, r) => n + r.pool_count, 0);
  const booked = rows.reduce((n, r) => n + r.booked, 0);
  return {
    pool,
    booked,
    need: known ? rows.reduce((n, r) => n + (r.need ?? 0), 0) : null,
    short: known ? rows.reduce((n, r) => n + (r.short ?? 0), 0) : null,
    remaining: Math.max(0, pool - booked),
    leave: rows.reduce((n, r) => n + r.on_leave, 0),
    pulled: rows.reduce((n, r) => n + r.pulled_in, 0),
    incomplete: rows.filter((r) => r.need === null).length,
  };
}

/** แนวโน้มรายวัน (รวมทุกคลังที่เลือก) */
export function trend(rows: NetRow[]) {
  const days = [...new Set(rows.map((r) => r.work_day))].sort();
  return days.map((day) => {
    const t = networkTotals(rows.filter((r) => r.work_day === day));
    return { day, pool: t.pool, need: t.need, booked: t.booked, usage: pct(t.booked, t.pool) };
  });
}

/** ตำแหน่งหลักของทักษะ (ใช้จัดกลุ่มในหน้าผังตำแหน่ง) */
export function skillGroup(name: string): string {
  const n = name.toLowerCase();
  if (/^rt/.test(n)) return "RT";
  if (/เช็ค|checker/.test(n)) return "Checker";
  if (/picker/.test(n)) return "Picker";
  if (/^op/.test(n)) return "OP";
  if (/^ct/.test(n)) return "CT";
  if (/โหลด|load/.test(n)) return "โหลดสินค้า";
  return "อื่นๆ";
}
