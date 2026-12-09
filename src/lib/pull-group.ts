// ใช้คนร่วมกันระหว่างคลังในหน่วยงานเดียวกัน (เช่น WH5 + WH32)
//   ประเมินว่ากำลังคนพอไหมจากคนของทุกคลังรวมกัน ตามทักษะ (1 คนลงได้ 1 ตำแหน่ง)
//   และแนะนำว่าคลังที่เลือกควรดึงคนจากไหน · เป็นคำแนะนำอย่างเดียว ไม่ล็อกการจอง
import { staffShortage, summarize, type Booking, type PoolPerson, type Shortage, type SkillReq } from "./pull.ts";

export type PeerBoard = { wh: string; code: string; reqs: SkillReq[]; bookings: Booking[] };
export type WhNeed = { wh: string; code: string; need: number | null; booked: number; waiting: number | null; filled: boolean };
export type GroupPlan = {
  perWh: WhNeed[];
  /** ต้องการรวมทุกคลัง (null = มีคลังที่ยังคำนวณไม่ครบ) */
  need: number | null;
  booked: number;
  /** คนว่าง (ยังไม่ถูกจอง) ที่มีทักษะบนบอร์ดของคลังใดคลังหนึ่ง */
  free: number;
  /** พอไหม เมื่อรวมคนของทุกคลัง (นับเฉพาะทักษะ/คลังที่คำนวณได้แล้ว) */
  lack: Shortage;
  /** มีคลังที่ยังกรอกยอดงานไม่ครบ (ผลพอ/ไม่พอยังไม่รวมคลังนั้น) */
  partial: boolean;
};

type WhLike = { id: string; code: string; unit_id?: string | null; is_active: boolean };
const byCode = <W extends { code: string }>(a: W, b: W) => a.code.localeCompare(b.code, "th", { numeric: true });

/** คลังในหน่วยงานเดียวกับ wh ที่ใช้ระบบดึงคน (รวม wh เอง) เรียงตามรหัส */
export function peerWarehouses<W extends WhLike>(all: W[], pullUnits: Set<string>, wh: string): W[] {
  const me = all.find((w) => w.id === wh);
  if (!me) return [];
  if (!me.unit_id || !pullUnits.has(me.unit_id)) return [me];
  return all.filter((w) => w.is_active && w.unit_id === me.unit_id).sort(byCode);
}

/** คลังที่เลือกดูในหน้า Pull ได้: ผู้จัดการ = ทุกคลังที่เปิดใช้ · หัวหน้า/แอดมิน = คลังตัวเอง + คลังอื่นในหน่วยงานเดียวกัน (ดูอย่างเดียว) */
export function pullViewWarehouses<W extends WhLike>(all: W[], mine: string[], global: boolean, pullUnits: Set<string>): W[] {
  const act = all.filter((w) => w.is_active).sort(byCode);
  if (global) return act;
  const units = new Set(act.filter((w) => mine.includes(w.id) && w.unit_id && pullUnits.has(w.unit_id)).map((w) => w.unit_id));
  return act.filter((w) => mine.includes(w.id) || (!!w.unit_id && units.has(w.unit_id)));
}

/** สถานะคนในคลังกลาง มองจากคลังปลายทาง wh (คลังกลางเป็นชุดเดียวกันทั้งหน่วยงาน ต่างกันแค่ว่า "จองเข้าคลังนี้" หรือ "คลังอื่นจองไป") */
export function poolFor(pool: PoolPerson[], wh: string): PoolPerson[] {
  return pool.map((p) => {
    if (p.status !== "booked_here" && p.status !== "busy") return p;
    const here = p.booked_to === wh;
    return { ...p, status: here ? "booked_here" : "busy", reason: here ? "จองเข้าคลังนี้แล้ว" : `ถูกจองโดย ${p.booked_to_code ?? "คลังอื่น"}` };
  });
}

/** ภาพรวมทุกคลัง: แต่ละคลังต้องการกี่คน และคนทุกคลังรวมกันพอไหม */
export function groupPlan(boards: PeerBoard[], pool: PoolPerson[]): GroupPlan {
  const perWh = boards.map((b) => {
    const s = summarize(b.reqs, poolFor(pool, b.wh), b.bookings);
    return { wh: b.wh, code: b.code, need: s.need, booked: s.booked, waiting: s.waiting, filled: b.reqs.length > 0 && b.reqs.every((q) => q.complete) };
  });
  // รวมความต้องการต่อทักษะ เฉพาะคลังที่คำนวณทักษะนั้นได้แล้ว (คลังที่ยังไม่กรอกไม่ทำให้ของคลังอื่นหายไป)
  const sum = new Map<string, SkillReq>();
  let partial = false;
  for (const b of boards) {
    for (const q of b.reqs) {
      if (!q.complete || q.required === null) {
        partial = true;
        continue;
      }
      const m = sum.get(q.skill_name);
      sum.set(q.skill_name, m ? { ...m, required: (m.required ?? 0) + q.required, skill_order: Math.min(m.skill_order, q.skill_order) } : { ...q });
    }
  }
  const reqs = [...sum.values()].sort((a, b) => a.skill_order - b.skill_order);
  // คนที่ทุกคลังในกลุ่มจองไว้แล้ว นับเป็นคนของกลุ่ม (ลงได้เฉพาะทักษะที่จอง)
  const ids = new Set(boards.map((b) => b.wh));
  const groupPool = pool.map((p) => (p.status === "busy" && p.booked_to && ids.has(p.booked_to) ? { ...p, status: "booked_here" as const } : p));
  const skills = new Set(boards.flatMap((b) => b.reqs.map((q) => q.skill_name)));
  return {
    perWh,
    need: perWh.every((w) => w.need !== null) ? perWh.reduce((n, w) => n + (w.need ?? 0), 0) : null,
    booked: perWh.reduce((n, w) => n + w.booked, 0),
    free: pool.filter((p) => p.status === "ready" && p.skills.some((s) => skills.has(s))).length,
    lack: staffShortage(reqs, groupPool),
    partial,
  };
}

export type Borrow = { wh: string; code: string; n: number; spare: number; unsure: boolean };
export type Advice = {
  skill: string;
  /** ยังต้องจองอีก */
  waiting: number;
  /** คนว่างที่มีทักษะนี้ สังกัดคลังที่เลือก */
  own: number;
  /** ขอคนจากคลังอื่นได้ (คลังนั้นยังเหลือหลังหักงานของตัวเอง) */
  borrow: Borrow[];
  /** ยังขาดหลังใช้คนทุกคลังแล้ว */
  short: number;
  /** ติดต่อคลังเหล่านี้ (ตกลงแบ่งคน หรือคลังนั้นยังไม่กรอกยอดงาน) */
  contact: string[];
};

/**
 * แนวทางดึงคนต่อทักษะ ของคลัง wh (เฉพาะทักษะที่ยังต้องจองอีก)
 *   1) ใช้คนว่างของคลังตัวเองก่อน
 *   2) ไม่พอ → ขอจากคลังอื่นที่ยังเหลือคนว่าง หลังหักที่คลังนั้นยังต้องจองเองในทักษะเดียวกัน
 *   3) ยังไม่พอ → ภาพรวมไม่พอ ให้ติดต่อคลังอื่นเพื่อตกลงแบ่งคน/ปรับแผน
 * คนหลายทักษะนับในทุกทักษะที่มี (เป็นแนวทาง ภาพรวมพอไม่พอให้ดูจาก groupPlan)
 */
export function pullAdvice(boards: PeerBoard[], pool: PoolPerson[], wh: string): Advice[] {
  const me = boards.find((b) => b.wh === wh);
  if (!me) return [];
  const view = poolFor(pool, wh);
  const free = (skill: string, home: string) => view.filter((p) => p.status === "ready" && p.warehouse_id === home && p.skills.includes(skill)).length;
  const waitingOf = (b: PeerBoard, skill: string): number | null => {
    const q = b.reqs.find((x) => x.skill_name === skill);
    if (!q) return 0;
    if (!q.complete || q.required === null) return null;
    const booked = b.bookings.filter((x) => x.status === "booked" && x.skill_name === skill).length;
    return Math.max(0, q.required - booked);
  };
  const out: Advice[] = [];
  for (const q of me.reqs) {
    const waiting = waitingOf(me, q.skill_name);
    if (!waiting) continue;
    const own = free(q.skill_name, wh);
    let left = Math.max(0, waiting - own);
    const borrow: Borrow[] = [];
    const contact: string[] = [];
    for (const o of boards) {
      if (o.wh === wh) continue;
      const theirs = waitingOf(o, q.skill_name);
      const spare = Math.max(0, free(q.skill_name, o.wh) - (theirs ?? 0));
      if (theirs === null) contact.push(o.code);
      if (left > 0 && spare > 0) {
        const n = Math.min(left, spare);
        borrow.push({ wh: o.wh, code: o.code, n, spare, unsure: theirs === null });
        left -= n;
      }
    }
    if (left > 0) for (const o of boards) if (o.wh !== wh && !contact.includes(o.code)) contact.push(o.code);
    out.push({ skill: q.skill_name, waiting, own, borrow, short: left, contact: left > 0 || borrow.some((b) => b.unsure) ? contact : [] });
  }
  return out;
}

/** ข้อความแนะนำ 1 บรรทัด เช่น "คนของ WH5 ว่างไม่พอ · ขอจาก WH32 2 คน" */
export function adviceText(a: Advice, code: string): string {
  const borrow = a.borrow.map((b) => `ขอจาก ${b.code} ${b.n} คน${b.unsure ? ` (${b.code} ยังไม่กรอกยอดงาน ควรโทรถามก่อน)` : ` (${b.code} ยังเหลือ ${b.spare})`}`);
  if (!a.borrow.length && !a.short) return `ใช้คนว่างของ ${code} ได้ (ว่าง ${a.own} คน)`;
  const head = a.own > 0 ? `คนว่างของ ${code} มี ${a.own} คน ไม่พอ` : `${code} ไม่มีคนว่างที่มีทักษะนี้`;
  if (!a.short) return `${head} · ${borrow.join(" · ")}`;
  const tail = `ภาพรวมทุกคลังยังขาด ${a.short} คน · ติดต่อ${a.contact.length ? ` ${a.contact.join(", ")}` : "ผู้จัดการ"} เพื่อตกลงแบ่งคน หรือปรับแผน (เลื่อนงาน/OT)`;
  return [head, ...borrow, tail].join(" · ");
}
