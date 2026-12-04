// กรอบรูปพนักงานในวงกลม (ซูมเข้าหาหน้า+ไหล่) — เก็บไว้ในชื่อไฟล์รูป เช่น "a1b2c3d4e5f6.f24-50-30.webp"
//   f<ซูม×10>-<จุดยึดซ้ายขวา %>-<จุดยึดบนล่าง %> · ไม่ต้องเพิ่มคอลัมน์ในฐานข้อมูล ลิงก์ชั่วคราวของรูปก็มีชื่อไฟล์อยู่แล้ว
//   รูปที่ไม่มีแท็ก = แสดงเต็มรูป (ซูม 1 เท่า)

export type Frame = { z: number; ox: number; oy: number };

export const NO_FRAME: Frame = { z: 1, ox: 50, oy: 50 };
/** ค่าเริ่มต้นตอนอัปโหลดรูปใหม่: รูปถ่ายครึ่งตัวในคลังส่วนใหญ่ได้หน้า+ไหล่พอดี (ปรับต่อได้ในหน้าข้อมูลพนักงาน) */
export const START_FRAME: Frame = { z: 1.8, ox: 50, oy: 28 };
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 3;

const TAG = /\.f(\d{2})-(\d{1,3})-(\d{1,3})\.(?:webp|jpe?g|png)(?:$|[?#])/i;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** ทำค่าให้อยู่ในช่วงที่ใช้ได้ (ซูม 1–3 ทศนิยม 1 ตำแหน่ง · จุดยึด 0–100 จำนวนเต็ม) */
export function normFrame(f: Frame): Frame {
  return {
    z: Math.round(clamp(Number.isFinite(f.z) ? f.z : 1, ZOOM_MIN, ZOOM_MAX) * 10) / 10,
    ox: Math.round(clamp(Number.isFinite(f.ox) ? f.ox : 50, 0, 100)),
    oy: Math.round(clamp(Number.isFinite(f.oy) ? f.oy : 50, 0, 100)),
  };
}

/** อ่านกรอบรูปจากชื่อไฟล์หรือลิงก์รูป */
export function photoFrame(src?: string | null): Frame {
  const m = src ? TAG.exec(src) : null;
  if (!m) return NO_FRAME;
  return normFrame({ z: Number(m[1]) / 10, ox: Number(m[2]), oy: Number(m[3]) });
}

/** ส่วนท้ายชื่อไฟล์สำหรับกรอบรูปนี้ เช่น ".f24-50-30" */
export function frameTag(f: Frame): string {
  const n = normFrame(f);
  return `.f${String(Math.round(n.z * 10)).padStart(2, "0")}-${n.ox}-${n.oy}`;
}

/** สไตล์ของ <img> ที่เต็มกรอบสี่เหลี่ยม/วงกลม (กรอบต้อง overflow:hidden) */
export function frameStyle(f: Frame): { objectFit: "cover"; transform?: string; transformOrigin?: string } {
  if (f.z <= 1) return { objectFit: "cover" };
  return { objectFit: "cover", transform: `scale(${f.z})`, transformOrigin: `${f.ox}% ${f.oy}%` };
}

/** ส่วนของรูปต้นฉบับ (w×h) ที่เห็นในกรอบ — ใช้วาดลงภาพที่บันทึก (canvas) ให้ตรงกับบนจอ */
export function frameSrcRect(f: Frame, w: number, h: number): { sx: number; sy: number; sw: number; sh: number } {
  const side = Math.min(w, h); // รูปไม่จัตุรัส = ตัดกลางก่อน (เหมือน object-fit: cover)
  const bx = (w - side) / 2, by = (h - side) / 2, z = Math.max(1, f.z);
  const sw = side / z;
  return { sx: bx + (f.ox / 100) * side * (1 - 1 / z), sy: by + (f.oy / 100) * side * (1 - 1 / z), sw, sh: sw };
}
