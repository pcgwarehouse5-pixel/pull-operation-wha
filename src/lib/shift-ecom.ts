// มอบหมายงาน ECOM ในตารางกะ (คลัง 5) · ทดสอบที่ tests/shift-ecom.test.mjs · ฐานข้อมูลตรวจซ้ำใน set_shift_ecom
// (ไฟล์นี้ห้าม import แบบ "@/" เทสต์รันตรงด้วย node)

/** คลังและงานตามตำแหน่ง จากค่าตั้งค่า shifts.ecom */
export type EcomRule = { warehouses: string[]; tasks: Map<string, string> };

const csv = (v: unknown) => (typeof v === "string" ? v.split(",").map((x) => x.trim()).filter(Boolean) : []);

export function parseEcomRule(v: unknown): EcomRule {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const tasks = new Map<string, string>();
  for (const k of ["fill", "check"]) {
    const t = o[`${k}_text`];
    const text = typeof t === "string" ? t.trim().slice(0, 60) : "";
    if (text) for (const p of csv(o[k])) if (!tasks.has(p)) tasks.set(p, text);
  }
  return { warehouses: csv(o.warehouses), tasks };
}

/** สีช่อง (ผู้ใช้กำหนด): ปกติ = พื้นฟ้า ตัวแดง · มาทำงานวันหยุดได้ OT = พื้นเขียว OT เดิม ตัวน้ำเงิน */
export const ECOM_COLOR = { bg: "#8fdcff", text: "#c00000" } as const;
export const ECOM_OT_COLOR = { bg: "#7cfc00", text: "#0000cd" } as const;
export const ecomColor = (otDay: unknown): { bg: string; text: string } => (otDay ? ECOM_OT_COLOR : ECOM_COLOR);

/** คีย์คำแปลของข้อความมาตรฐาน (OP เป็นพนักงานเมียนมา) · ข้อความอื่นแสดงตามที่ตั้ง */
export const ecomTextKey = (task: string): "ec.fill" | "ec.check" | null => (task === "เติมงาน ECOM" ? "ec.fill" : task === "เช็คงาน ECOM" ? "ec.check" : null);

export type EcomCell = { position: string | null; working: boolean; date: string; onLeave: boolean };

/** มอบหมายช่องนี้ไม่ได้เพราะอะไร (null = ได้) */
export function ecomBlock(c: EcomCell, rule: EcomRule, today: string): string | null {
  if (c.date < today) return "วันที่ผ่านไปแล้ว";
  if (!rule.tasks.has((c.position ?? "").trim())) return "ตำแหน่งนี้มอบหมาย ECOM ไม่ได้";
  if (!c.working) return "ช่องนี้ไม่ใช่กะทำงาน";
  if (c.onLeave) return "ลาเต็มวัน";
  return null;
}

/** แตะหลายช่อง: ถ้าเป็น ECOM ครบทุกช่องแล้ว = ยกเลิก ไม่งั้น = มอบหมายทั้งหมด */
export const ecomTurnOn = (current: boolean[]) => current.some((x) => !x);

/** รวมช่องที่แก้ค้างเข้ากับของเดิม (null = ยกเลิก) */
export function mergeEcom(base: Map<string, string>, pending: Record<string, string | null>): Map<string, string> {
  const out = new Map(base);
  for (const [k, v] of Object.entries(pending)) {
    if (v) out.set(k, v);
    else out.delete(k);
  }
  return out;
}
