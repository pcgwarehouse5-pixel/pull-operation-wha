// ใบเตือนของฉัน: ถามแอป Warehouse Ops ในนามผู้ใช้ที่ล็อกอินอยู่ (ฝั่งโน้นหาใบเตือนจากรหัสพนักงานใน token เอง จึงเห็นได้เฉพาะของตัวเอง)
import { getCaller, json } from "@/lib/server";

const URL = `${(process.env.WAREHOUSE_OPS_URL || "https://warehouse-ops-ashy.vercel.app").replace(/\/$/, "")}/api/ops/warnings`;
const OFFLINE = "เชื่อมต่อ Warehouse Ops ไม่ได้ ลองใหม่อีกครั้ง";

export async function POST(req: Request) {
  const caller = await getCaller(req);
  if (!caller) return json({ error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || (b.action !== "view" && b.action !== "ack")) return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
  try {
    const res = await fetch(URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${caller.token}` },
      body: JSON.stringify(b.action === "view" ? { action: "view" } : { action: "ack", id: b.id, path: b.path, width: b.width, height: b.height }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!data) return json({ error: OFFLINE }, 502);
    return res.ok ? json(data) : json({ error: data.error ?? "ทำรายการไม่สำเร็จ ลองอีกครั้ง" }, res.status);
  } catch {
    return json({ error: OFFLINE }, 502);
  }
}
