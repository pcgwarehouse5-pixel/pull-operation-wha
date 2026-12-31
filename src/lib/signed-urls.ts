// จำลิงก์รูปชั่วคราวไว้ในหน่วยความจำของแท็บ: เปิดหน้าเดิมซ้ำใช้ลิงก์เดิม เบราว์เซอร์จึงไม่โหลดรูปใหม่ทุกครั้ง
// จำเฉพาะลิงก์ (ใครเห็นรูปใครได้ ยังถามฐานข้อมูลทุกครั้งก่อนมาถึงตรงนี้) · ปิดแท็บ/รีเฟรชแล้วหาย · รูปใหม่ = path ใหม่ จึงไม่ค้างรูปเก่า
const TTL_S = 3600;
/** ใช้ซ้ำไม่เกิน 30 นาที: เหลืออายุลิงก์อย่างน้อยอีกครึ่งชั่วโมงเสมอ */
const REUSE_MS = 30 * 60_000;
const MAX = 1000;

type Signed = { path: string | null; signedUrl: string | null };
export type Signer = (paths: string[], ttlSeconds: number) => PromiseLike<{ data: Signed[] | null }>;

const memo = new Map<string, { at: number; url: string }>();
export const forgetSignedUrls = () => memo.clear();

/** path → ลิงก์ (ขอเฉพาะที่ยังไม่มีหรือเก่าเกินไป) · path ที่ขอไม่ได้จะไม่อยู่ในผลลัพธ์ และไม่ถูกจำ */
export async function signedUrls(bucket: string, paths: string[], sign: Signer, now: () => number = Date.now): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const need: string[] = [];
  for (const p of new Set(paths)) {
    const hit = memo.get(`${bucket}/${p}`);
    if (hit && now() - hit.at < REUSE_MS) out.set(p, hit.url);
    else need.push(p);
  }
  if (!need.length) return out;
  const at = now();
  const { data } = await sign(need, TTL_S);
  if (memo.size + need.length > MAX) memo.clear();
  for (const s of data ?? []) {
    if (!s.path || !s.signedUrl) continue;
    memo.set(`${bucket}/${s.path}`, { at, url: s.signedUrl });
    out.set(s.path, s.signedUrl);
  }
  return out;
}
