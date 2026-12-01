// ตัวกรองตำแหน่งของหน้าใบลงเวลา · ทดสอบที่ tests/timesheet-filter.test.mjs
// (ไฟล์นี้ห้าม import แบบ "@/" เทสต์รันตรงด้วย node)
import type { TsKind } from "./timesheet.ts";

export type FormKind = TsKind;
export type Member = { position: string | null; kind: FormKind };

/** กลุ่มจากคำท้ายชื่อตำแหน่งที่ใช้ร่วมกันตั้งแต่ 2 ตำแหน่ง เช่น Admin/Checker/Picker Ecommerce → Ecommerce */
export function positionGroups(positions: string[]): string[] {
  const count = new Map<string, number>();
  for (const p of new Set(positions)) {
    const words = p.trim().split(/\s+/);
    if (words.length > 1) count.set(words[words.length - 1], (count.get(words[words.length - 1]) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n > 1).map(([w]) => w).sort((a, b) => a.localeCompare(b, "th"));
}

/** filter: "" = ทุกตำแหน่ง · "g:คำท้าย" = ทั้งกลุ่ม · "p:ตำแหน่ง" = ตำแหน่งเดียว */
export function matchPosition(filter: string, position: string | null): boolean {
  if (!filter) return true;
  const p = (position ?? "").trim();
  if (filter.startsWith("g:")) return p.includes(" ") && p.split(/\s+/).at(-1) === filter.slice(2);
  return p === filter.slice(2);
}

export type FilterOption = { value: string; label: string; n: number };

/** ตัวเลือกพร้อมจำนวนคน (รวมทุกฟอร์ม) */
export function filterOptions(members: Member[]): { groups: FilterOption[]; positions: FilterOption[] } {
  const names = [...new Set(members.map((m) => (m.position ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
  const opt = (value: string, label: string): FilterOption => ({ value, label, n: members.filter((m) => matchPosition(value, m.position)).length });
  return { groups: positionGroups(names).map((g) => opt(`g:${g}`, `${g} ทุกตำแหน่ง`)), positions: names.map((p) => opt(`p:${p}`, p)) };
}

/** จำนวนคนตามตัวกรอง แยกฟอร์ม */
export function kindCounts(filter: string, members: Member[]): Record<FormKind, number> {
  const n: Record<FormKind, number> = { mou: 0, daily: 0, thai: 0, thai15: 0 };
  for (const m of members) if (matchPosition(filter, m.position)) n[m.kind]++;
  return n;
}

/** ฟอร์มที่ควรเปิดเมื่อเลือกตัวกรอง: อยู่ฟอร์มเดิมถ้ามีคน ไม่มีก็ไปฟอร์มที่มีคนมากที่สุด */
export function kindFor(filter: string, members: Member[], current: FormKind): FormKind {
  const n = kindCounts(filter, members);
  if (n[current]) return current;
  const best = (Object.keys(n) as FormKind[]).sort((a, b) => n[b] - n[a])[0];
  return n[best] ? best : current;
}
