// โหมดดูอย่างเดียว (ดูในมุมมองของพนักงาน): กันการบันทึกทุกชนิดที่ต้นทาง ไม่ว่าจะกดปุ่มไหน
// หลักการ: ปิดไว้ก่อนทั้งหมด เปิดเฉพาะการอ่านที่รู้จัก · ทดสอบที่ tests/view-scope.test.mjs
export const VIEW_ONLY_TEXT = "กำลังดูในมุมมองของพนักงาน (อ่านอย่างเดียว) บันทึกไม่ได้ กด \"ออกจากมุมมอง\" ก่อน";

// ฟังก์ชันในฐานข้อมูลที่อ่านอย่างเดียว (STABLE) และหน้าจอเรียกใช้
// ไม่มี my_attendance / my_ot เพราะจะได้ข้อมูลของผู้ดูแลเอง ไม่ใช่ของคนที่กำลังดู
const READ_RPC = new Set([
  "my_modules", "setting", "is_published_for", "leave_balance", "leave_days_preview", "leave_form_rows", "team_schedule",
  "warehouse_attendance", "warehouse_ot", "warehouse_diligence", "warehouse_travel", "warehouse_leave_summary",
  "dashboard_summary", "payroll_period", "photo_paths", "schedule_history", "warehouse_signatures", "mistake_ranking", "loading_ranking", "has_loading_score", "mou_doc_report",
]);

/** คำขอนี้ส่งได้ในโหมดดูอย่างเดียวไหม */
export function viewOnlyAllows(url: string, method: string): boolean {
  const u = new URL(url, "http://localhost");
  const m = method.toUpperCase();
  const p = u.pathname;
  if (p.includes("/auth/v1/")) {
    // ต่ออายุการล็อกอินของผู้ดูแล และออกจากระบบ ใช้ได้ · เปลี่ยนรหัส/ล็อกอินใหม่ ไม่ได้
    if (m === "GET") return true;
    if (p.endsWith("/auth/v1/token")) return u.searchParams.get("grant_type") === "refresh_token";
    return p.endsWith("/auth/v1/logout");
  }
  const rpc = /\/rest\/v1\/rpc\/([a-z0-9_]+)$/.exec(p);
  if (rpc) return READ_RPC.has(rpc[1]);
  // ลิงก์ชั่วคราว: เฉพาะรูปพนักงาน (ไฟล์แนบใบลา เช่น ใบรับรองแพทย์ เป็นข้อมูลสุขภาพ ไม่เปิดในโหมดนี้)
  if (/\/storage\/v1\/object\/sign\/avatars(\/|$)/.test(p)) return true;
  if (p.includes("/storage/v1/")) return false;
  return m === "GET" || m === "HEAD";
}

let on = false;
export const setViewOnly = (v: boolean) => {
  on = v;
};
export const isViewOnly = () => on;

/** ใช้แทน fetch ของ Supabase: โหมดดูอย่างเดียวตอบปฏิเสธแทนการส่งจริง */
export const guardedFetch: typeof fetch = (input, init) => {
  if (on) {
    const req = input instanceof Request ? input : null;
    const url = req ? req.url : String(input);
    if (!viewOnlyAllows(url, init?.method ?? req?.method ?? "GET")) {
      const body = JSON.stringify({ message: VIEW_ONLY_TEXT, error: "view_only", code: "view_only", statusCode: "403" });
      return Promise.resolve(new Response(body, { status: 403, headers: { "content-type": "application/json" } }));
    }
  }
  return fetch(input, init);
};
