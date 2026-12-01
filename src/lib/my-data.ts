// ข้อมูลส่วนตัวของคนที่แสดงอยู่ (เวลาเข้า-ออก, OT)
// ปกติ = ของผู้ใช้ที่ล็อกอิน · ผู้ดูแลระบบสูงสุดที่ดูในมุมมองพนักงาน = ของพนักงานคนนั้น (อ่านผ่านสิทธิ์ดูทั้งคลัง)
import { sb } from "./supabase";
import { hideUnpublished, monthsBetween } from "./my-data-mask";
import type { AttendanceRow } from "./attendance";
import type { OtRow } from "./ot";
import type { ViewAs } from "./view-scope";

type Res<T> = { data: T[] | null; error: { message: string } | null };

/** เดือนที่ประกาศตารางกะแล้วของคนนี้ (พนักงานเห็นกะเฉพาะเดือนที่ประกาศ) */
async function publishedMonths(userId: string, from: string, to: string): Promise<Set<string>> {
  const months = monthsBetween(from, to);
  const res = await Promise.all(months.map((m) => sb().rpc("is_published_for", { p_user: userId, p_date: `${m}-01` })));
  return new Set(months.filter((_, i) => res[i].data === true));
}

export async function attendanceOf(as: ViewAs | null, from: string, to: string): Promise<Res<AttendanceRow>> {
  if (!as) {
    const { data, error } = await sb().rpc("my_attendance", { p_from: from, p_to: to });
    return { data: (data ?? null) as AttendanceRow[] | null, error };
  }
  const p = as.profile;
  const { data, error } = await sb().rpc("warehouse_attendance", { p_wh: p.warehouse_id, p_from: from, p_to: to }).eq("user_id", p.id).order("work_date");
  if (error) return { data: null, error };
  const rows = (data ?? []) as AttendanceRow[];
  return { data: p.role === "employee" ? hideUnpublished(rows, await publishedMonths(p.id, from, to)) : rows, error: null };
}

/** งาน ECOM ที่หัวหน้ามอบหมาย (เฉพาะเดือนที่ประกาศแล้ว) วันที่ → ข้อความ */
export async function ecomOf(as: ViewAs | null, userId: string, from: string, to: string): Promise<Map<string, string>> {
  const { data } = await sb().from("shift_ecom").select("work_date, task").eq("user_id", userId).gte("work_date", from).lte("work_date", to).order("work_date");
  const rows = (data ?? []) as { work_date: string; task: string }[];
  if (!rows.length) return new Map();
  const ok = as && as.profile.role === "employee" ? await publishedMonths(userId, from, to) : null;
  return new Map(rows.filter((r) => !ok || ok.has(r.work_date.slice(0, 7))).map((r) => [r.work_date, r.task]));
}

export async function otOf(as: ViewAs | null, from: string, to: string): Promise<Res<OtRow>> {
  if (!as) {
    const { data, error } = await sb().rpc("my_ot", { p_from: from, p_to: to });
    return { data: (data ?? null) as OtRow[] | null, error };
  }
  const p = as.profile;
  const { data, error } = await sb().rpc("warehouse_ot", { p_wh: p.warehouse_id, p_from: from, p_to: to }).eq("user_id", p.id).order("work_date");
  return { data: (data ?? null) as OtRow[] | null, error };
}
