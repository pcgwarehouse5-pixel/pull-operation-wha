// คิวอนุมัติใบลา: เรียงตามวันลา และบอกว่าใกล้ถึงวันลาแค่ไหน (ทดสอบด้วย tests/leave-queue.test.mjs)

export type LeaveDueKind = "overdue" | "ongoing" | "today" | "tomorrow" | "soon" | "later";
export type LeaveDue = { kind: LeaveDueKind; text: string; level: "urgent" | "soon" | "normal" };

const SOON_DAYS = 3; // ไม่เกินกี่วันนับเป็น "ใกล้ถึง" (ใช้จัดสีป้ายอย่างเดียว ไม่เกี่ยวกับสิทธิ์วันลา)

const utc = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86_400_000);

/** เรียงจากวันลาที่มาถึงก่อน → วันลาหลัง · วันเริ่มเท่ากัน = จบก่อนขึ้นก่อน แล้วตามเวลาที่ยื่น */
export function sortLeaveQueue<T extends { start_date: string; end_date: string; created_at: string }>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date) || a.created_at.localeCompare(b.created_at),
  );
}

/** ป้ายบอกความเร่งด่วนเทียบกับวันนี้ (today = YYYY-MM-DD ตามเวลาไทย) */
export function leaveDue(start: string, end: string, today: string): LeaveDue {
  if (end < today) return { kind: "overdue", text: `เลยมาแล้ว ${daysBetween(end, today)} วัน`, level: "urgent" };
  if (start < today) return { kind: "ongoing", text: "กำลังลาอยู่", level: "urgent" };
  const left = daysBetween(today, start);
  if (left === 0) return { kind: "today", text: "ลาวันนี้", level: "urgent" };
  if (left === 1) return { kind: "tomorrow", text: "ลาพรุ่งนี้", level: "soon" };
  return { kind: left <= SOON_DAYS ? "soon" : "later", text: `อีก ${left} วัน`, level: left <= SOON_DAYS ? "soon" : "normal" };
}

// ---------- แท็บประวัติ: ค้นหา / ช่วงวันลา / ใครยกเลิก ----------

/** ช่วงวันลาเริ่มต้นของแท็บประวัติ: เมื่อวาน–วันนี้ */
export function defaultHistoryRange(today: string): { from: string; to: string } {
  return { from: new Date(utc(today) - 86_400_000).toISOString().slice(0, 10), to: today };
}

/** ค้นหาจากทุกคำที่พิมพ์ (ชื่อ ชื่อเล่น รหัส ตำแหน่ง ประเภทลา) · ไม่พิมพ์ = ผ่านทุกใบ */
export function matchesLeave(q: string, fields: (string | null | undefined)[]): boolean {
  const hay = fields.filter(Boolean).join(" ").toLowerCase();
  return q.trim().toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

type Act = { action: string; actor_name: string | null; note: string | null; created_at: string };
export type CancelInfo = { by: string; at: string; reason: string | null; how: "approver" | "request" | "self" };

/** ใครยกเลิกใบนี้: ผู้อนุมัติกดยกเลิกเอง / พนักงานขอแล้วผู้อนุมัติยืนยัน / ผู้ยื่นยกเลิกก่อนอนุมัติ */
export function cancelInfo(acts: Act[]): CancelInfo | null {
  const last = [...acts].sort((a, b) => b.created_at.localeCompare(a.created_at)).find((a) => ["cancel", "cancel_approve", "cancel_request"].includes(a.action));
  if (!last) return null;
  const req = acts.filter((a) => a.action === "cancel_request").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return {
    by: last.actor_name ?? "-",
    at: last.created_at,
    reason: last.action === "cancel_approve" ? (req?.note ?? null) : last.note,
    how: last.action === "cancel" ? "approver" : last.action === "cancel_approve" ? "request" : "self",
  };
}
