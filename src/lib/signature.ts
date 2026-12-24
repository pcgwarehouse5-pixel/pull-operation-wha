// ลายเซ็นพนักงาน (migration 0056): แปลงเส้นที่เซ็นบนจอเป็นลายเส้นเวกเตอร์ (SVG path) ขนาดเล็ก พิมพ์คมทุกขนาด
// ทดสอบได้ด้วย tests/signature.test.mjs · ไฟล์นี้ห้าม import แบบ "@/" (เทสต์รันตรงด้วย node)

/** พื้นที่เซ็นบนจอ (หน่วยสมมติ ย่อขยายตามจอ) */
export const PAD_W = 600;
export const PAD_H = 270;
/** กรอบของลายเซ็นที่เก็บ */
const BOX_W = 600;
const BOX_H = 240;
/** เผื่อขอบรอบลายเซ็น กันปลายเส้นถูกตัด */
export const SIG_PAD = 14;
const MAX_PATH = 16000; // ตรงกับ check ในฐานข้อมูล

export type Pt = { x: number; y: number };
export type Signature = { path: string; width: number; height: number };

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function bounds(strokes: Pt[][]) {
  const all = strokes.flat();
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of all) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}

/** ยังใช้ไม่ได้เพราะอะไร: empty = ยังไม่เซ็น · small = เล็ก/สั้นเกินไป (จุด ขีดเดียว) */
export function signatureProblem(strokes: Pt[][]): "empty" | "small" | null {
  if (!strokes.some((s) => s.length)) return "empty";
  const b = bounds(strokes);
  const ink = strokes.reduce((s, k) => s + k.reduce((n, p, i) => (i ? n + dist(p, k[i - 1]) : n), 0), 0);
  return b.w < PAD_W * 0.18 || b.h < PAD_H * 0.12 || ink < PAD_W * 0.45 ? "small" : null;
}

/** เส้นโค้งลื่นผ่านจุดกึ่งกลาง (ตัดจุดที่ชิดกันเกินไปออก) */
export function strokePath(points: Pt[], minGap = 0): string {
  const p: Pt[] = [];
  points.forEach((q, i) => {
    if (!p.length || i === points.length - 1 || dist(q, p[p.length - 1]) >= minGap) p.push(q);
  });
  const n = (v: number) => Math.round(v);
  const at = (q: Pt) => `${n(q.x)} ${n(q.y)}`;
  if (!p.length) return "";
  if (p.length === 1) return `M${at(p[0])}L${at(p[0])}`; // จุด (ปลายเส้นมน)
  let d = `M${at(p[0])}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${at(p[i])} ${at({ x: (p[i].x + p[i + 1].x) / 2, y: (p[i].y + p[i + 1].y) / 2 })}`;
  return `${d}L${at(p[p.length - 1])}`;
}

/** ตัดขอบว่างรอบลายเซ็น แล้วปรับให้เต็มกรอบมาตรฐาน (เซ็นตัวเล็กหรือใหญ่ก็ได้ขนาดพอดีช่อง) */
export function toSignature(strokes: Pt[][]): Signature {
  const used = strokes.filter((s) => s.length);
  const b = bounds(used);
  const k = Math.min(BOX_W / Math.max(b.w, 1), BOX_H / Math.max(b.h, 1));
  const moved = used.map((s) => s.map((p) => ({ x: (p.x - b.x0) * k, y: (p.y - b.y0) * k })));
  let path = "";
  for (let gap = 4; gap <= 700; gap *= 1.5) {
    path = moved.map((s) => strokePath(s, gap)).join("");
    if (path.length <= MAX_PATH) break;
  }
  return { path, width: Math.max(1, Math.round(b.w * k)), height: Math.max(1, Math.round(b.h * k)) };
}

/** ความหนาเส้น (หน่วยใน viewBox) ให้ได้เส้นหนา penMm เมื่อแสดงในช่องขนาด boxW x boxH มม. */
export function penWidth(s: Signature, boxW: number, boxH: number, penMm = 0.32): number {
  const scale = Math.min(boxW / (s.width + SIG_PAD * 2), boxH / (s.height + SIG_PAD * 2));
  return Math.round((penMm / scale) * 10) / 10;
}
