// ตรวจความปลอดภัยของฐานข้อมูลจริงแบบอ่านอย่างเดียว: RLS, สิทธิ์ของคนที่ไม่ได้ล็อกอิน, สิทธิ์เรียกฟังก์ชัน
// ใช้: npm run db:security
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
process.loadEnvFile(".env.local");
const e = process.env;
const c = new pg.Client({ connectionString: e.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
let bad = 0;
const rls = await c.query(`select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`);
for (const r of rls.rows) if (!r.relrowsecurity) { bad++; console.log("RLS ปิดอยู่:", r.relname); }
console.log(`ตารางทั้งหมด ${rls.rows.length} ตาราง เปิด RLS ${rls.rows.filter((r) => r.relrowsecurity).length}`);
const anonT = await c.query(`select table_name, string_agg(privilege_type, ',') p from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public' group by 1`);
for (const r of anonT.rows) { bad++; console.log("anon ยังมีสิทธิ์ตาราง:", r.table_name, r.p); }
const fns = await c.query(`select p.proname, has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') auth, p.prosecdef secdef, coalesce(array_to_string(p.proconfig, ','), '') cfg
  from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`);
// ท่อเชื่อมกับ Warehouse Ops: เรียกได้โดยไม่ล็อกอิน แต่ต้องมีรหัสลับ (ลองเรียกด้วยรหัสปลอมด้านล่าง)
const TOKEN_FNS = { ops_push_warning_report: { p_sent_at: "2026-12-01T00:00:00Z", p_rows: [] }, ops_employee_feed: {}, ops_ecom_feed: { p_codes: [], p_from: "2026-12-01", p_to: "2026-12-01" }, ops_worktime_feed: { p_codes: [], p_from: "2026-12-01", p_to: "2026-12-01" }, ops_shift_feed: { p_codes: [], p_from: "2026-12-01", p_to: "2026-12-01" }, ops_push_loading_scores: { p_sent_at: "2026-12-01T00:00:00Z", p_from: "2026-12-01", p_to: "2026-12-01", p_rows: [] }, ops_push_mistakes: { p_sent_at: "2026-12-01T00:00:00Z", p_from: "2026-12-01", p_rows: [] }, ops_push_warnings: { p_sent_at: "2026-12-01T00:00:00Z", p_rows: [] } };
for (const f of fns.rows) {
  if (f.anon && !(f.proname in TOKEN_FNS)) { bad++; console.log("anon เรียกฟังก์ชันได้:", f.proname); }
  if (f.secdef && !f.cfg.includes("search_path")) { bad++; console.log("security definer ไม่ได้ล็อก search_path:", f.proname); }
}
console.log(`ฟังก์ชัน ${fns.rows.length} ตัว | authenticated เรียกได้: ${fns.rows.filter((f) => f.auth).map((f) => f.proname).join(", ")}`);
await c.end();
// ลองอ่านผ่าน API ด้วยกุญแจสาธารณะโดยไม่ล็อกอิน
const anon = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
for (const t of ["profiles", "warehouses", "audit_logs", "dropdown_options", "user_warehouses", "skills", "employee_skills", "headcount_budgets", "shift_schedules", "schedule_months", "holidays", "app_settings", "attendance_punches", "attendance_corrections", "leave_requests", "leave_approvals", "leave_quota_overrides", "ot_approvals", "notifications", "schedule_group_order", "pull_skills", "pull_workload_types", "pull_tasks", "pull_task_rates", "pull_shift_hours", "pull_workloads", "pull_bookings", "pull_leftover_notes", "shift_cell_notes", "shift_ecom", "pull_type_splits", "employee_signatures", "ecom_worktimes", "ops_mistakes", "ops_loading_scores", "ops_warnings", "mou_documents", "hr_users"]) {
  const { data, error } = await anon.from(t).select("*").limit(1);
  const blocked = !!error || (data ?? []).length === 0;
  if (!blocked) bad++;
  console.log(`API ไม่ล็อกอิน อ่าน ${t}:`, error ? "ถูกปฏิเสธ" : `${data.length} แถว`);
}
const r = await anon.rpc("set_user_access", { p_user: "00000000-0000-0000-0000-000000000000", p_role: "super_admin", p_home: null });
console.log("API ไม่ล็อกอิน เรียก set_user_access:", r.error ? "ถูกปฏิเสธ" : "ผ่าน (อันตราย!)");
if (!r.error) bad++;
for (const [fn, args] of [["warning_report", { p_from: "2027-01-01", p_to: "2027-01-31" }], ["team_schedule", { p_month: "2026-01-01" }], ["apply_shifts", { p_wh: "00000000-0000-0000-0000-000000000000", p_rows: [], p_source: "x" }], ["schedule_history", { p_wh: "00000000-0000-0000-0000-000000000000", p_month: "2026-01-01" }], ["punch", { p_kind: "in", p_lat: 13, p_lng: 100 }], ["submit_leave", { p_type: "sick", p_start: "2026-01-01", p_end: "2026-01-01", p_period: "full", p_reason: "x" }], ["warehouse_attendance", { p_wh: "00000000-0000-0000-0000-000000000000", p_from: "2026-01-01", p_to: "2026-01-01" }], ["decide_ot", { p_items: [], p_approve: true }], ["dashboard_summary", { p_date: "2026-01-01" }], ["run_jobs", {}], ["mark_notifications_read", {}], ["set_group_order", { p_wh: "00000000-0000-0000-0000-000000000000", p_positions: [] }], ["set_pull_skills", { p_wh: "00000000-0000-0000-0000-000000000000", p_skills: [] }], ["set_pull_rates", { p_wh: "00000000-0000-0000-0000-000000000000", p_from: "2026-01-01", p_rates: [] }], ["set_pull_shift_hours", { p_wh: "00000000-0000-0000-0000-000000000000", p_from: "2026-01-01", p_morning: 8, p_night: 8 }], ["pull_skill_counts", {}], ["pull_rate_at", { p_task: "00000000-0000-0000-0000-000000000000", p_date: "2026-01-01" }], ["save_pull_workloads", { p_wh: "00000000-0000-0000-0000-000000000000", p_date: "2026-01-01", p_shift: "morning", p_items: [] }], ["pull_requirements", { p_wh: "00000000-0000-0000-0000-000000000000", p_date: "2026-01-01", p_shift: "morning" }], ["pull_requirement_rows", { p_wh: "00000000-0000-0000-0000-000000000000", p_date: "2026-01-01", p_shift: "morning" }], ["pull_pool", { p_to_wh: "00000000-0000-0000-0000-000000000000", p_date: "2026-01-01", p_shift: "morning" }], ["pull_ecom", { p_to_wh: "00000000-0000-0000-0000-000000000000", p_date: "2026-01-01" }], ["book_pull", { p_to_wh: "00000000-0000-0000-0000-000000000000", p_date: "2026-01-01", p_shift: "morning", p_items: [] }], ["cancel_pull_booking", { p_id: "00000000-0000-0000-0000-000000000000", p_reason: "x" }], ["pull_network", { p_from: "2026-01-01", p_to: "2026-01-02", p_shift: "morning" }], ["set_pull_break", { p_id: "00000000-0000-0000-0000-000000000000", p_time: "12:00" }], ["can_approve_user", { p_user: "00000000-0000-0000-0000-000000000000" }], ["is_lead", { p_user: "00000000-0000-0000-0000-000000000000" }], ["set_schedule_status_scope", { p_wh: "00000000-0000-0000-0000-000000000000", p_month: "2026-01-01", p_status: "draft", p_scope: "lead" }], ["clear_schedule_scope", { p_wh: "00000000-0000-0000-0000-000000000000", p_month: "2026-01-01", p_reason: "x", p_scope: "lead" }], ["set_member_order", { p_wh: "00000000-0000-0000-0000-000000000000", p_members: [] }], ["can_config_pull", { p_wh: "00000000-0000-0000-0000-000000000000" }], ["supervised_user_ids", {}], ["schedule_visible_months", {}], ["save_announcement", { p_id: null, p_title: "x", p_image_path: "x", p_link_type: "none", p_link_url: null, p_link_menu: null, p_starts: "2026-01-01", p_ends: "2026-01-01" }], ["delete_announcement", { p_id: "00000000-0000-0000-0000-000000000000" }], ["pull_requirements_core", { p_wh: "00000000-0000-0000-0000-000000000000", p_date: "2026-01-01", p_shift: "morning" }], ["pull_meeting_at", { p_shift: "morning", p_date: "2026-01-01" }], ["pull_round_th", { p_date: "2026-01-01", p_shift: "morning" }], ["set_pull_positions", { p_items: [] }], ["set_pull_type_split", { p_type: "00000000-0000-0000-0000-000000000000", p_from: "2026-01-01", p_source: null, p_share: null, p_divisor: null }], ["delete_pull_type_split", { p_type: "00000000-0000-0000-0000-000000000000", p_from: "2026-01-01" }], ["pull_volume_at", { p_type: "00000000-0000-0000-0000-000000000000", p_date: "2026-01-01", p_shift: "morning" }], ["leave_form_rows", { p_wh: "00000000-0000-0000-0000-000000000000", p_year: 2026 }], ["user_has_module", { p_user: "00000000-0000-0000-0000-000000000000", p_module: "leave_hours" }], ["ot_min_minutes", { p_type: "mou", p_date: "2026-12-01" }], ["set_pull_duty", { p_ids: [], p_duty: null }], ["photo_paths", { p_users: [] }], ["ack_my_mistakes", { p_ids: [] }], ["mistake_ranking", { p_month: "2026-12-01" }], ["has_loading_score", {}], ["loading_ranking", { p_from: "2026-12-01", p_to: "2026-12-01" }], ["set_ecom_worktimes", { p_date: "2026-12-01", p_ranges: [] }], ["can_log_ecom", { p_user: "00000000-0000-0000-0000-000000000000" }], ["mou_doc_report", {}], ["my_mou_docs", {}], ["save_mou_docs", { p_user: "00000000-0000-0000-0000-000000000000", p_docs: {} }], ["reply_my_mou_doc", { p_type: "visa", p_reply: "renewed" }], ["set_hr_access", { p_user: "00000000-0000-0000-0000-000000000000", p_hr: true }], ["is_hr", {}], ["can_see_photo", { p_owner: "00000000-0000-0000-0000-000000000000" }]]) {
  const x = await anon.rpc(fn, args);
  console.log(`API ไม่ล็อกอิน เรียก ${fn}:`, x.error ? "ถูกปฏิเสธ" : "ผ่าน (อันตราย!)");
  if (!x.error) bad++;
}
for (const [fn, args] of Object.entries(TOKEN_FNS)) {
  const x = await anon.rpc(fn, { ...args, p_token: "0".repeat(64) });
  const ok = !!x.error && (x.error.code === "42501" || /ไม่มีสิทธิ์/.test(x.error.message));
  if (!ok) bad++;
  console.log(`รหัสลับปลอม เรียก ${fn}:`, ok ? "ถูกปฏิเสธ" : `ต้องตรวจ (${x.error?.message ?? "ผ่าน อันตราย!"})`);
}
console.log(bad ? `พบปัญหา ${bad} จุด` : "ผ่านทั้งหมด");
process.exit(bad ? 1 : 0);
