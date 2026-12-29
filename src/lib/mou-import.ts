// กรอกวันหมดอายุเอกสาร MOU ทีละหลายคนด้วยไฟล์ Excel (ไม่แตะฐานข้อมูล ทดสอบด้วย tests/mou-import.test.mjs)
// จับคู่ด้วยรหัสพนักงาน · ช่องว่าง = ไม่เปลี่ยน (ไม่ลบวันเดิม) · ช่องที่อ่านไม่แน่ใจ = แจ้งให้แก้ ไม่เดา
import { DOC_NAME, DOC_TYPES, docOf, type DocType, type MouPerson } from "./mou-doc-types.ts";
import { STYLE, type XCell, type XSheet } from "./xlsx-write.ts";

export const DOC_HEADER: Record<DocType, string> = {
  passport: "Passport วันหมดอายุ",
  visa: "VISA วันหมดอายุ",
  work_permit: "Work permit วันหมดอายุ",
  report90: "รายงานตัว 90 วัน ครบกำหนดครั้งถัดไป",
};
const MAX_AHEAD = 5500; // เท่ากับกฎในฐานข้อมูล (save_mou_docs · 0064)
const MIN_DATE = "2015-01-01";

const fullName = (p: MouPerson) => [p.first_name_th, p.last_name_th].filter(Boolean).join(" ");
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** 2027-03-05 → 05/03/2570 */
export const thaiDmy = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${Number(ymd.slice(0, 4)) + 543}`;

// ---------- แม่แบบ ----------
/** แม่แบบที่ใส่รายชื่อไว้แล้ว · ช่องวันที่เป็นชนิด "ข้อความ" กัน Excel สลับวันกับเดือนเอง */
export function mouTemplate(people: MouPerson[], whCode: (id: string | null) => string): XSheet[] {
  const head = ["รหัสพนักงาน", "ชื่อ", "ชื่อเล่น", "คลัง", ...DOC_TYPES.map((t) => DOC_HEADER[t]), "วันเดิมในระบบ (ดูอย่างเดียว)"];
  const sorted = [...people].sort((a, b) => whCode(a.warehouse_id).localeCompare(whCode(b.warehouse_id)) || a.employee_code.localeCompare(b.employee_code));
  const t = (v: string): XCell => ({ v, s: STYLE.asText });
  return [
    {
      name: "กรอกวันหมดอายุ",
      cols: [15, 30, 12, 9, 19, 19, 19, 24, 62],
      freeze: { cols: 2, rows: 1 },
      rows: [
        head.map((v) => ({ v, s: STYLE.head })),
        ...sorted.map((p) => [
          t(p.employee_code), t(fullName(p)), t(p.nickname ?? ""), t(whCode(p.warehouse_id)),
          ...DOC_TYPES.map(() => t("")),
          t(p.docs.map((d) => `${DOC_NAME[d.type]} ${thaiDmy(d.expires_on)}`).join(" · ")),
        ]),
      ],
    },
    {
      name: "วิธีกรอก",
      cols: [100],
      rows: [
        [{ v: "วิธีกรอกวันหมดอายุเอกสาร MOU", s: STYLE.title }],
        ...[
          "1. กรอกเฉพาะช่องวันที่ เป็น วัน/เดือน/ปี เช่น 05/03/2570 หรือ 05/03/2027 (ใช้ พ.ศ. หรือ ค.ศ. ก็ได้)",
          "2. ช่องที่เว้นว่าง = ไม่เปลี่ยน วันเดิมในระบบยังอยู่ จึงทยอยกรอกและอัปโหลดหลายรอบได้",
          "3. คัดลอกวันที่จากไฟล์อื่นมาวางได้ แต่ต้องเรียงคนให้ตรงกันก่อน เพราะระบบจับคู่ด้วยรหัสพนักงานในแถวนั้น",
          "4. อย่าแก้รหัสพนักงานและชื่อหัวคอลัมน์ · ลบแถวคนที่ไม่ต้องกรอกได้",
          "5. รายงานตัว 90 วัน: ใส่วันครบกำหนดครั้งถัดไปตามใบรับ",
          "6. บันทึกเป็น .xlsx แล้วอัปโหลดที่ เอกสาร MOU → กรอกหลายคนด้วย Excel ระบบจะให้ตรวจก่อนบันทึก",
          "7. ไฟล์นี้มีข้อมูลส่วนบุคคล เก็บในที่ปลอดภัย และลบทิ้งเมื่อใช้เสร็จ",
        ].map((v): XCell[] => [{ v, s: STYLE.normal }]),
      ],
    },
  ];
}

// ---------- อ่านวันที่ ----------
const MONTHS: Record<string, number> = {};
[
  ["มค", "มกราคม", "jan", "january"], ["กพ", "กุมภาพันธ์", "feb", "february"], ["มีค", "มีนาคม", "mar", "march"], ["เมย", "เมษายน", "apr", "april"],
  ["พค", "พฤษภาคม", "may"], ["มิย", "มิถุนายน", "jun", "june"], ["กค", "กรกฎาคม", "jul", "july"], ["สค", "สิงหาคม", "aug", "august"],
  ["กย", "กันยายน", "sep", "sept", "september"], ["ตค", "ตุลาคม", "oct", "october"], ["พย", "พฤศจิกายน", "nov", "november"], ["ธค", "ธันวาคม", "dec", "december"],
].forEach((names, i) => names.forEach((n) => (MONTHS[n] = i + 1)));

const NUMERIC = /^(\d{1,2})\s*[/.\-\s]\s*(\d{1,2})\s*[/.\-\s]\s*(\d{4}|\d{2})$/;
const clean = (raw: string) =>
  raw.replace(/[๐-๙]/g, (c) => String(c.charCodeAt(0) - 0x0e50)).replace(/\s+/g, " ").trim();

/** พ.ศ. → ค.ศ. · ปี 2 หลัก: 58–99 = พ.ศ. 25xx, ต่ำกว่านั้น = ค.ศ. 20xx */
const toYear = (s: string) => {
  const n = Number(s);
  if (s.length === 2) return n >= 58 ? 2500 + n - 543 : 2000 + n;
  return n >= 2400 ? n - 543 : n;
};
const make = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? iso(y, m, d) : null;
};

/** อ่านวันที่จากช่อง Excel → "2027-03-05" · null = อ่านไม่ได้ (ข้อความตัวเลขถือเป็น วัน/เดือน/ปี เสมอ) */
export function readDate(raw: string): string | null {
  const s = clean(raw);
  // ช่องชนิดวันที่ของ Excel: จำนวนวันนับจาก 30 ธ.ค. 1899 (ปี พ.ศ. ที่พิมพ์ลงช่องวันที่ = เลข 6 หลัก)
  if (/^\d{5,6}(\.\d+)?$/.test(s)) {
    const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000);
    return make(toYear(String(t.getUTCFullYear())), t.getUTCMonth() + 1, t.getUTCDate());
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (m) return make(toYear(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(NUMERIC);
  if (m) return make(toYear(m[3]), Number(m[2]), Number(m[1]));
  m = s.match(/^(\d{1,2})[\s\-/]*([^\d\s\-/]+(?:\s*\.\s*[^\d\s\-/]+)*)[\s\-/]*(?:พ\.?ศ\.?|ค\.?ศ\.?)?\s*(\d{4}|\d{2})$/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase().replace(/[.\s]/g, "")];
    return mon ? make(toYear(m[3]), mon, Number(m[1])) : null;
  }
  return null;
}
/** ข้อความแบบ เดือน/วัน/ปี แน่ ๆ เช่น 03/25/2027 (ไฟล์จากเครื่องที่ตั้งแบบอเมริกัน) */
const isMonthFirst = (raw: string) => {
  const m = clean(raw).match(NUMERIC);
  return !!m && Number(m[1]) <= 12 && Number(m[2]) > 12 && Number(m[2]) <= 31;
};
const isAmbiguous = (raw: string) => {
  const m = clean(raw).match(NUMERIC);
  return !!m && Number(m[1]) <= 12 && Number(m[2]) <= 12 && m[1].padStart(2, "0") !== m[2].padStart(2, "0");
};

// ---------- อ่านตาราง ----------
type Col = DocType | "code" | "name";
export function headerOf(h: string): Col | null {
  const t = h.toLowerCase().replace(/\s+/g, "");
  if (!t || /เงินเดือน|เดิม/.test(t)) return null;
  if (/รหัสพนักงาน|^รหัส$|employee(code|id|no)|^emp\.?(code|id|no)\.?$/.test(t)) return "code";
  const hit: DocType[] = [];
  if (/passport|พาสปอร์ต|พาสปอต|หนังสือเดินทาง/.test(t)) hit.push("passport");
  if (/visa|วีซ่า/.test(t)) hit.push("visa");
  if (/workpermit|ใบอนุญาตทำงาน|เวิร์คเพอร์มิต/.test(t)) hit.push("work_permit");
  if (/90/.test(t)) hit.push("report90");
  // เลขที่เอกสารหรือวันออกเอกสาร ไม่ใช่วันหมดอายุ
  if (hit.length === 1) return /เลข|number|no\.|วันที่ออก|วันออก|issue|วันเริ่ม|หมายเหตุ|คำตอบ|เหลือ/.test(t) ? null : hit[0];
  if (/^ชื่อ(-?นามสกุล|-?สกุล|พนักงาน)?$|^(full)?name$/.test(t)) return "name";
  return null;
}

export type MouChange = { type: DocType; from: string | null; to: string };
export type MouImportRow = { line: number; code: string; person: MouPerson | null; changes: MouChange[]; errors: string[]; warnings: string[] };
export type MouImport = { problem: string; rows: MouImportRow[]; same: number; blank: number; unused: string[]; columns: DocType[] };

const flat = (s: string) => s.toLowerCase().replace(/^(mr|mrs|ms|miss|นาย|นางสาว|นาง)\.?\s*/i, "").replace(/[\s.\-]/g, "");

export function parseMouTable(table: string[][], people: MouPerson[], today: string): MouImport {
  const none = (problem: string): MouImport => ({ problem, rows: [], same: 0, blank: 0, unused: [], columns: [] });
  const at = table.slice(0, 15).findIndex((r) => {
    const c = r.map((x) => headerOf(x ?? ""));
    return c.includes("code") && c.some((x) => x && x !== "code" && x !== "name");
  });
  if (at < 0) return none('ไม่พบแถวหัวคอลัมน์ ต้องมี "รหัสพนักงาน" และคอลัมน์วันหมดอายุอย่างน้อย 1 อย่าง (แนะนำให้ใช้แม่แบบ)');
  const cols = Array.from(table[at], (x) => headerOf(x ?? ""));
  for (const c of ["code", ...DOC_TYPES] as Col[])
    if (cols.filter((x) => x === c).length > 1) return none(`มีคอลัมน์ ${c === "code" ? "รหัสพนักงาน" : DOC_NAME[c as DocType]} มากกว่า 1 คอลัมน์ ลบให้เหลือคอลัมน์เดียวก่อน`);
  const columns = DOC_TYPES.filter((t) => cols.includes(t));
  const unused = Array.from(table[at], (x) => (x ?? "").trim()).filter((h, i) => h && !cols[i] && !/^(ชื่อเล่น|คลัง|ตำแหน่ง|วันเดิมในระบบ.*)$/.test(h));
  const body = table.slice(at + 1).map((cells, i) => ({ line: at + i + 2, get: (c: Col) => (cols.includes(c) ? (cells[cols.indexOf(c)] ?? "").trim() : "") }));

  const byCode = new Map(people.map((p) => [p.employee_code.toLowerCase(), p]));
  // Excel ตัดเลข 0 หน้ารหัสทิ้งได้ (0012345 → 12345): ยอมจับคู่เมื่อตรงกับคนเดียวเท่านั้น
  const bare = new Map<string, MouPerson | null>();
  for (const p of people) {
    const k = p.employee_code.toLowerCase().replace(/^0+/, "");
    bare.set(k, bare.has(k) ? null : p);
  }
  const find = (code: string) => byCode.get(code.toLowerCase()) ?? (/^\d+$/.test(code) ? bare.get(code.replace(/^0+/, "")) : null) ?? null;
  const times = new Map<string, number>();
  for (const r of body) {
    const id = find(r.get("code"))?.user_id;
    if (id && columns.some((t) => r.get(t))) times.set(id, (times.get(id) ?? 0) + 1);
  }
  const monthFirst = body.some((r) => columns.some((t) => isMonthFirst(r.get(t))));

  let same = 0;
  let blank = 0;
  const rows: MouImportRow[] = [];
  for (const r of body) {
    const code = r.get("code");
    const filled = columns.filter((t) => r.get(t) && !/^[-–—]+$/.test(r.get(t)));
    if (!filled.length) {
      if (code) blank++;
      continue;
    }
    const person = code ? find(code) : null;
    const row: MouImportRow = { line: r.line, code, person, changes: [], errors: [], warnings: [] };
    if (!code) row.errors.push("ไม่มีรหัสพนักงาน");
    else if (!person) row.errors.push("ไม่พบรหัสนี้ในพนักงาน MOU ที่ยังทำงานอยู่");
    else if (times.get(person.user_id)! > 1) row.errors.push("รหัสนี้มีมากกว่า 1 แถว ลบให้เหลือแถวเดียว");
    if (row.errors.length) {
      rows.push(row);
      continue;
    }
    const name = r.get("name");
    if (name && person && !flat(fullName(person)).includes(flat(name)) && !flat(name).includes(flat(person.first_name_th))) row.warnings.push(`ชื่อในไฟล์ "${name}" ไม่ตรงกับระบบ ตรวจว่ารหัสถูกคน`);
    for (const t of filled) {
      const raw = r.get(t);
      const to = readDate(raw);
      if (isMonthFirst(raw)) row.errors.push(`${DOC_NAME[t]}: "${raw}" เป็นแบบ เดือน/วัน/ปี ให้แก้เป็น วัน/เดือน/ปี`);
      else if (monthFirst && isAmbiguous(raw)) row.errors.push(`${DOC_NAME[t]}: "${raw}" อาจสลับวันกับเดือน เพราะในไฟล์มีวันที่แบบ เดือน/วัน/ปี ปนอยู่`);
      else if (!to) row.errors.push(`${DOC_NAME[t]}: อ่านวันที่ "${raw}" ไม่ได้`);
      else if (to < MIN_DATE || to > addDays(today, MAX_AHEAD)) row.errors.push(`${DOC_NAME[t]}: ปีของ "${thaiDmy(to)}" อยู่นอกช่วงที่เป็นไปได้`);
      else {
        const from = docOf(person!, t)?.expires_on ?? null;
        if (from === to) {
          same++;
          continue;
        }
        row.changes.push({ type: t, from, to });
        if (from && to < from) row.warnings.push(`${DOC_NAME[t]}: วันใหม่เร็วกว่าวันเดิม (เดิม ${thaiDmy(from)})`);
        if (to < today) row.warnings.push(`${DOC_NAME[t]}: หมดอายุไปแล้ว ${daysBetween(to, today)} วัน`);
        if (t === "report90" && daysBetween(today, to) > 100) row.warnings.push(`${DOC_NAME[t]}: ห่างจากวันนี้ ${daysBetween(today, to)} วัน เกินรอบ 90 วัน`);
      }
    }
    if (row.changes.length || row.errors.length || row.warnings.length) rows.push(row);
  }
  return { problem: "", rows, same, blank, unused, columns };
}

// ---------- บันทึก ----------
/** บันทึกทีละคน พร้อมกันไม่เกิน limit คน · คนที่ไม่สำเร็จไม่ทำให้คนอื่นหยุด · คืนรายการที่ไม่สำเร็จ */
export async function saveAll<T>(items: T[], save: (x: T) => Promise<unknown>, onDone: (n: number) => void, limit = 4): Promise<{ item: T; error: unknown }[]> {
  const failed: { item: T; error: unknown }[] = [];
  let next = 0;
  let done = 0;
  const work = async () => {
    while (next < items.length) {
      const item = items[next++];
      try {
        await save(item);
      } catch (error) {
        failed.push({ item, error });
      }
      onDone(++done);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, work));
  return failed;
}
