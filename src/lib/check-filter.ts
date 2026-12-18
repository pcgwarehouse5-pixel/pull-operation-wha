// ตัวกรองแบบติ๊กหลายค่า (คล้ายตัวกรองของ Excel)
//   null = ติ๊กทุกค่า (ทั้งหมด) · [] = ไม่ได้ติ๊กเลย → แสดงทั้งหมดเหมือนกัน (ไม่ให้ตารางว่างเปล่า)
//   ค่าที่เคยติ๊กแต่ไม่มีในรายการแล้ว (เช่น เปลี่ยนคลัง) ไม่นับ
export type CheckSel = string[] | null;

const live = (sel: string[], all: readonly string[]) => sel.filter((x) => all.includes(x));

export function isChecked(sel: CheckSel, v: string): boolean {
  return sel === null || sel.includes(v);
}

export function allState(sel: CheckSel, all: readonly string[]): "all" | "some" | "none" {
  if (sel === null) return "all";
  const n = live(sel, all).length;
  return n === 0 ? "none" : n >= all.length ? "all" : "some";
}

/** ติ๊ก "(เลือกทั้งหมด)": ติ๊กครบอยู่ → เอาออกทั้งหมด · นอกนั้น → ติ๊กทั้งหมด */
export function toggleAll(sel: CheckSel, all: readonly string[]): CheckSel {
  return allState(sel, all) === "all" ? [] : null;
}

export function toggleOne(sel: CheckSel, v: string, all: readonly string[]): CheckSel {
  const cur = sel === null ? [...all] : live(sel, all);
  const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
  return all.length > 0 && next.length >= all.length && all.every((x) => next.includes(x)) ? null : next;
}

/** แถวนี้ผ่านตัวกรองไหม */
export function passes(sel: CheckSel, v: string | null | undefined, all: readonly string[]): boolean {
  if (sel === null) return true;
  const s = live(sel, all);
  return s.length === 0 || s.includes(v ?? "");
}

/** กำลังกรองอยู่จริงไหม (มีบางค่าไม่แสดง) */
export function isFiltering(sel: CheckSel, all: readonly string[]): boolean {
  return allState(sel, all) === "some";
}

export function selLabel(sel: CheckSel, all: readonly string[], allText: string, unit: string): string {
  if (!isFiltering(sel, all)) return allText;
  const s = all.filter((x) => sel!.includes(x));
  return s.length === 1 ? s[0] : `${s.length} ${unit}`;
}
