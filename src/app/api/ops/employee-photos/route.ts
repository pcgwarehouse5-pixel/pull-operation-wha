// ส่งรูปพนักงานให้แอป Warehouse Ops (ผู้ใช้ขอ 13/12/2026 · migration 0048)
//   Warehouse Ops (ฝั่งเซิร์ฟเวอร์) ส่งรหัสลับมาใน header x-ops-token → ฐานข้อมูลตรวจรหัสลับเอง
//   ตอบกลับเฉพาะ รหัสพนักงาน + ลิงก์ชั่วคราว 5 นาที ของคนที่ยังทำงานอยู่ใน WH5/WH32 ที่มีรูป
import { adminClient, json } from "@/lib/server";

const BUCKET = "avatars";
const LINK_SECONDS = 300;

export async function POST(req: Request) {
  try {
    const token = req.headers.get("x-ops-token") ?? "";
    if (token.length < 32) return json({ error: "ไม่มีสิทธิ์" }, 401);
    const admin = adminClient();
    const { data, error } = await admin.rpc("ops_employee_photos", { p_token: token });
    if (error) {
      if (error.code === "42501") return json({ error: "ไม่มีสิทธิ์" }, 401);
      if (error.code === "PGRST202" || error.code === "42883") return json({ error: "ยังไม่ได้รัน SQL 0048" }, 404);
      return json({ error: "อ่านรายการรูปไม่สำเร็จ" }, 500);
    }
    const rows = ((data ?? []) as { employee_code: string; path: string }[]).filter((r) => r.employee_code && r.path);
    if (rows.length === 0) return json({ photos: [] });
    const { data: signed, error: se } = await admin.storage.from(BUCKET).createSignedUrls(
      rows.map((r) => r.path),
      LINK_SECONDS,
    );
    if (se) return json({ error: "สร้างลิงก์รูปไม่สำเร็จ" }, 500);
    const urlOf = new Map((signed ?? []).filter((s) => s.signedUrl && s.path).map((s) => [s.path as string, s.signedUrl]));
    const photos = rows.filter((r) => urlOf.has(r.path)).map((r) => ({ employee_code: r.employee_code, path: r.path, url: urlOf.get(r.path)! }));
    return Response.json({ photos }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return json({ error: "เกิดข้อผิดพลาด" }, 500);
  }
}
