// ผลงานรถยก RT และพนักงานจัดงาน OP: ถามแอป Warehouse Ops ในนามผู้ใช้ที่ล็อกอินอยู่ (ฝั่งโน้นตรวจตัวตนและสิทธิ์ซ้ำเอง ไม่เชื่อค่าที่ส่งไป)
// รูปของ 3 อันดับแรกเติมที่นี่ เฉพาะคนที่ผู้เรียกมีสิทธิ์เห็นรูปอยู่แล้ว (photo_paths) · รหัสพนักงานตัดทิ้งก่อนส่งให้หน้าจอ
import { getCaller, json, userClient } from "@/lib/server";

const URL = `${(process.env.WAREHOUSE_OPS_URL || "https://warehouse-ops-ashy.vercel.app").replace(/\/$/, "")}/api/ops/rt-performance`;
const ACTIONS = ["view", "save", "cancel"];

type Top = { code?: string; photo?: string | null };
type View = { week?: { top?: Top[] }; month?: { top?: Top[] } };

export async function POST(req: Request) {
  const caller = await getCaller(req);
  if (!caller) return json({ error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || !ACTIONS.includes(String(b.action))) return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);

  let res: Response;
  try {
    res = await fetch(URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${caller.token}` },
      body: JSON.stringify({ action: b.action, team: b.team, anchor: b.anchor, id: b.id ?? null, task: b.task, start: b.start, end: b.end ?? null, note: b.note }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(28_000),
    });
  } catch {
    return json({ error: "เชื่อมต่อ Warehouse Ops ไม่ได้ ลองใหม่อีกครั้ง" }, 502);
  }
  const data = (await res.json().catch(() => null)) as (View & { error?: string }) | null;
  if (!data) return json({ error: "เชื่อมต่อ Warehouse Ops ไม่ได้ ลองใหม่อีกครั้ง" }, 502);
  if (!res.ok) return json({ error: data.error ?? "ทำรายการไม่สำเร็จ ลองอีกครั้ง" }, res.status);

  const tops = [...(data.week?.top ?? []), ...(data.month?.top ?? [])];
  const codes = [...new Set(tops.map((t) => t.code).filter((c): c is string => !!c))];
  const photo = codes.length ? await photosOf(caller, codes) : new Map<string, string>();
  for (const t of tops) {
    t.photo = photo.get(t.code ?? "") ?? null;
    delete t.code;
  }
  return json(data);
}

/** ลิงก์ชั่วคราว 1 ชม. · อ่านไม่ได้ = ใช้ตัวอักษรแทนรูป ไม่ทำให้หน้าพัง */
async function photosOf(caller: NonNullable<Awaited<ReturnType<typeof getCaller>>>, codes: string[]): Promise<Map<string, string>> {
  const { data: people } = await caller.admin.from("profiles").select("id, employee_code").in("employee_code", codes);
  if (!people?.length) return new Map();
  const { data } = await userClient(caller.token).rpc("photo_paths", { p_users: people.map((p) => p.id) });
  const rows = (data ?? []) as { user_id: string; path: string }[];
  if (!rows.length) return new Map();
  const signed = await caller.admin.storage.from("avatars").createSignedUrls(rows.map((r) => r.path), 3600);
  const byPath = new Map((signed.data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
  const codeOf = new Map(people.map((p) => [p.id as string, p.employee_code as string]));
  return new Map(rows.filter((r) => byPath.has(r.path)).map((r) => [codeOf.get(r.user_id) ?? "", byPath.get(r.path)!]));
}
