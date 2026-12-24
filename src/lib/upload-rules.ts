// กติกาไฟล์แนบของทั้งแอป (ที่เดียว): รับไฟล์ต้นฉบับได้ใหญ่แค่ไหน และย่อเหลือเท่าไรก่อนส่งขึ้นเซิร์ฟเวอร์
// ต้องไม่เกินเพดานของที่เก็บไฟล์ในฐานข้อมูล (migration 0054) ซึ่งกันไว้อีกชั้น

const KB = 1024;
const MB = 1024 * KB;

/** รูปต้นฉบับที่เลือกได้ (รูปจากมือถือปกติ 2–10 MB) · ย่อในเครื่องก่อนส่งเสมอ */
export const MAX_ORIGINAL_IMAGE = 15 * MB;
/** PDF ย่อในเครื่องไม่ได้ จึงจำกัดขนาดตรงๆ */
export const MAX_PDF = 3 * MB;

export type ImageRule = {
  maxW: number;
  maxH: number;
  /** ความคมชัดเริ่มต้น (0–1) */
  quality: number;
  /** ขนาดที่ต้องการ: ใหญ่กว่านี้ลดความคมชัด/ขนาดภาพต่อ */
  target: number;
  /** เพดาน: ย่อจนสุดแล้วยังเกิน = ไม่ให้ส่ง */
  hard: number;
};

export const IMAGE_RULES = {
  /** ใบรับรองแพทย์: ต้องอ่านตัวหนังสือออก */
  leave: { maxW: 1600, maxH: 1600, quality: 0.8, target: 500 * KB, hard: 1 * MB },
  /** ภาพประกาศ (ป๊อปอัป) */
  announcement: { maxW: 1080, maxH: 1920, quality: 0.85, target: 400 * KB, hard: 1 * MB },
  /** รูปพนักงาน (จัตุรัส) */
  avatar: { maxW: 360, maxH: 360, quality: 0.86, target: 100 * KB, hard: 300 * KB },
} satisfies Record<string, ImageRule>;

/** ย่อให้พอดีกรอบ โดยไม่ขยายภาพเล็ก */
export function fitSize(w: number, h: number, maxW: number, maxH: number): { width: number; height: number } {
  const s = Math.min(1, maxW / w, maxH / h);
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/** ลำดับการลดขนาด: ลดความคมชัดก่อน แล้วค่อยลดขนาดภาพ */
export function shrinkSteps(quality: number): { quality: number; scale: number }[] {
  const q = (x: number) => Math.round(Math.max(0.5, x) * 100) / 100;
  return [
    { quality, scale: 1 },
    { quality: q(quality - 0.12), scale: 1 },
    { quality: q(quality - 0.22), scale: 1 },
    { quality: q(quality - 0.22), scale: 0.8 },
    { quality: q(quality - 0.3), scale: 0.65 },
  ];
}

export type AttachProblem = "type" | "imageSize" | "pdfSize";
/** ตรวจไฟล์แนบใบลาก่อนย่อ (null = ใช้ได้) */
export function attachProblem(f: { type: string; size: number }): AttachProblem | null {
  if (f.type === "application/pdf") return f.size > MAX_PDF ? "pdfSize" : null;
  if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return "type";
  return f.size > MAX_ORIGINAL_IMAGE ? "imageSize" : null;
}
