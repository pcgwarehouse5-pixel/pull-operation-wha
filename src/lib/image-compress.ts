// ย่อภาพในเครื่องก่อนอัปโหลด (ภาพจากมือถือ 3–10 MB → ราว 100–500 KB) ประหยัดเน็ตมือถือและพื้นที่เก็บไฟล์
// วาดภาพใหม่ทุกครั้ง จึงตัดข้อมูลแฝงในรูป (พิกัด GPS, รุ่นมือถือ) ออกด้วย · ใช้ได้เฉพาะในเบราว์เซอร์ (มี canvas)
import { fitSize, shrinkSteps, type ImageRule } from "./upload-rules";

export type Compressed = { blob: Blob; ext: "webp" | "jpg"; width: number; height: number };
type Crop = { x: number; y: number; w: number; h: number };

/** ย่อตามกติกา: เริ่มที่ความคมชัดที่กำหนด ถ้ายังใหญ่กว่าเป้าหมายลดทีละขั้น · WebP ถ้าเบราว์เซอร์รองรับ ไม่งั้น JPEG */
export async function compressImage(file: File, rule: ImageRule, square = false): Promise<Compressed> {
  const img = await loadImage(file);
  const side = Math.min(img.width, img.height);
  const crop: Crop = square ? { x: (img.width - side) / 2, y: (img.height - side) / 2, w: side, h: side } : { x: 0, y: 0, w: img.width, h: img.height };
  const base = square ? { width: rule.maxW, height: rule.maxH } : fitSize(crop.w, crop.h, rule.maxW, rule.maxH);
  let best: Compressed | null = null;
  for (const step of shrinkSteps(rule.quality)) {
    const out = await draw(img, crop, Math.max(1, Math.round(base.width * step.scale)), Math.max(1, Math.round(base.height * step.scale)), step.quality);
    if (!best || out.blob.size < best.blob.size) best = out;
    if (best.blob.size <= rule.target) break;
  }
  if (!best || best.blob.size > rule.hard) throw new Error("ย่อภาพแล้วยังใหญ่เกินไป ลองเลือกภาพอื่น");
  return best;
}

async function draw(img: HTMLImageElement, c: Crop, width: number, height: number, quality: number): Promise<Compressed> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("เบราว์เซอร์นี้ย่อภาพไม่ได้");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ffffff"; // ภาพโปร่งใส (PNG) ให้พื้นเป็นสีขาว
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, c.x, c.y, c.w, c.h, 0, 0, width, height);
    const webp = await toBlob(canvas, "image/webp", quality);
    if (webp && webp.type === "image/webp") return { blob: webp, ext: "webp", width, height };
    const jpg = await toBlob(canvas, "image/jpeg", quality);
    if (!jpg) throw new Error("ย่อภาพไม่สำเร็จ ลองเลือกภาพอื่น");
    return { blob: jpg, ext: "jpg", width, height };
  } finally {
    canvas.width = canvas.height = 0; // คืนแรมทันที (iPhone เก็บ canvas ค้างไว้นาน)
  }
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("เปิดภาพนี้ไม่ได้ ใช้ไฟล์ JPG หรือ PNG"));
    };
    img.src = url;
  });
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}
