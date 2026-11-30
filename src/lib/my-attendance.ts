// เวลาเข้า-ออกของฉัน: ถ้าหลายส่วนในหน้าขอช่วงวันเดียวกันพร้อมกัน ใช้คำขอเดียว (ข้อมูลใหม่ทุกครั้งที่เปิดหน้า)
import { attendanceOf } from "./my-data";
import type { AttendanceRow } from "./attendance";
import type { ViewAs } from "./view-scope";

type Res = { data: AttendanceRow[] | null; error: unknown };
const flying = new Map<string, Promise<Res>>();

export function loadMyAttendance(from: string, to: string, as: ViewAs | null = null): Promise<Res> {
  const key = `${as?.profile.id ?? ""}|${from}|${to}`;
  const hit = flying.get(key);
  if (hit) return hit;
  const job: Promise<Res> = attendanceOf(as, from, to).finally(() => flying.delete(key));
  flying.set(key, job);
  return job;
}
