// ข้อมูลสมมติของโหมดดูดีไซน์ (ไม่ใช่ข้อมูลพนักงานจริง) โหลดเฉพาะตอน npm run dev
import type { AppRole, AuditLog, DropdownOption, Employee, HeadcountBudget, Profile, Skill, Unit, Warehouse } from "./types";

// ข้อมูลสมมติทั้งหมด (ไม่ใช่ข้อมูลพนักงานจริง)
const W5 = "preview-wh-5";
const W32 = "preview-wh-32";

export const PREVIEW_UNITS: Unit[] = [
  { id: "preview-unit-wha", code: "WHA", name: "คลังสินค้า WHA (ตัวอย่าง)", modules: ["pull"], is_default: true },
  { id: "preview-unit-shop", code: "SHOP5", name: "หน้าร้านคลัง 5 (ตัวอย่าง)", modules: ["leave_hours", "shop_forms"], is_default: false },
];

export const PREVIEW_WAREHOUSES: Warehouse[] = [
  { id: W5, code: "WH5", name: "คลัง 5 (ตัวอย่าง)", address: null, latitude: 13.08, longitude: 100.92, checkin_radius_m: 200, color: "#2563eb", is_active: true, unit_id: "preview-unit-wha" },
  { id: W32, code: "WH32", name: "คลัง 32 (ตัวอย่าง)", address: null, latitude: null, longitude: null, checkin_radius_m: 300, color: "#16a34a", is_active: true, unit_id: "preview-unit-wha" },
  { id: "preview-wh-5s", code: "WH5S", name: "หน้าร้านคลัง 5 (ตัวอย่าง)", address: null, latitude: 13.08, longitude: 100.92, checkin_radius_m: 200, color: "#db2777", is_active: true, unit_id: "preview-unit-shop" },
];

const base = { title: null, last_name_th: "ตัวอย่าง", position: null, department: null, employment_type: "monthly_employee", phone: null, line_id: null, status: "active" as const, created_at: "2026-11-01T00:00:00Z" };

export const PREVIEW_USERS: Profile[] = [
  { ...base, id: "p1", employee_code: "D0001", first_name_th: "ผู้ทดลอง", nickname: "หนึ่ง", position: "RT", warehouse_id: W5, role: "employee", must_change_password: true },
  { ...base, id: "p2", employee_code: "D0002", first_name_th: "ทดสอบ", nickname: null, position: "Checker", warehouse_id: W5, role: "supervisor", must_change_password: false },
  { ...base, id: "p3", employee_code: "D0003", first_name_th: "สมมติ", nickname: "สาม", position: "Admin คลัง", warehouse_id: W32, role: "admin", must_change_password: false },
  { ...base, id: "p5", employee_code: "D0005", first_name_th: "หน้าร้าน", nickname: "ห้า", position: "พนักงาน", warehouse_id: "preview-wh-5s", role: "employee", must_change_password: false },
  { ...base, id: "p6", employee_code: "D0006", first_name_th: "หัวหน้าร้าน", nickname: "หก", position: "หัวหน้า", warehouse_id: "preview-wh-5s", role: "supervisor", must_change_password: false },
  { ...base, id: "p4", employee_code: "D0004", first_name_th: "จำลอง", nickname: null, position: "ผู้จัดการฝ่าย", warehouse_id: null, role: "executive", must_change_password: false },
];

export function previewProfile(role: AppRole): Profile {
  return { ...base, id: "preview-me", employee_code: "DEMO01", first_name_th: "ผู้ใช้", last_name_th: "ตัวอย่าง", nickname: "เดโม", position: "ตัวอย่าง", warehouse_id: ["division_manager", "deputy_gm", "gm", "executive", "super_admin"].includes(role) ? null : W5, role, must_change_password: false };
}

export const PREVIEW_OPTIONS: DropdownOption[] = [
  { id: "o1", category: "position", value: "RT", label: "RT", sort_order: 1, extra: {}, is_active: true },
  { id: "o2", category: "position", value: "Checker", label: "Checker", sort_order: 2, extra: {}, is_active: true },
  { id: "o3", category: "shift_type", value: "STD1", label: "08:00-17:00", sort_order: 1, extra: { start_time: "08:00", end_time: "17:00", bg: "#00b341" }, is_active: true },
  { id: "o4", category: "leave_type", value: "sick", label: "ป่วย", sort_order: 1, extra: {}, is_active: true },
];

export const PREVIEW_AUDIT: AuditLog[] = [
  { id: 2, created_at: "2026-11-04T09:15:00Z", actor_id: "p3", action: "update", table_name: "profiles", record_id: "p1", warehouse_id: W5, old_data: { position: "Picker" }, new_data: { position: "RT" } },
  { id: 1, created_at: "2026-11-04T08:00:00Z", actor_id: "p1", action: "login", table_name: "profiles", record_id: "p1", warehouse_id: W5, old_data: null, new_data: null },
];

export const PREVIEW_EXTRA_OPTIONS: DropdownOption[] = [
  { id: "u1", category: "pull_unit", value: "pallet", label: "พาเลท", sort_order: 1, extra: {}, is_active: true },
  { id: "u2", category: "pull_unit", value: "piece", label: "ชิ้น", sort_order: 2, extra: {}, is_active: true },
  { id: "bt0", category: "pull_break_time", value: "11:00", label: "พัก 11:00", sort_order: 1, extra: { shift: "morning", second: "16:30", second_note: "ก่อนเริ่ม OT" }, is_active: true },
  { id: "bt1", category: "pull_break_time", value: "12:00", label: "พัก 12:00", sort_order: 2, extra: { shift: "morning", second: "17:00", second_note: "ก่อนเริ่ม OT" }, is_active: true },
  { id: "bt2", category: "pull_break_time", value: "13:00", label: "พัก 13:00", sort_order: 3, extra: { shift: "morning", second: "17:30", second_note: "ก่อนเริ่ม OT" }, is_active: true },
  { id: "bt3", category: "pull_break_time", value: "02:00", label: "พัก 02:00", sort_order: 21, extra: { shift: "night", before: "00:00", before_end: "00:30" }, is_active: true },
  { id: "bt4", category: "pull_break_time", value: "03:00", label: "พัก 03:00", sort_order: 22, extra: { shift: "night", before: "00:00", before_end: "00:30" }, is_active: true },
  { id: "du0", category: "pull_duty", value: "CT4_FORK", label: "เปลี่ยน CT 4งา", sort_order: 1, extra: {}, is_active: true },
  { id: "bt5", category: "pull_break_time", value: "04:00", label: "พัก 04:00", sort_order: 23, extra: { shift: "night", before: "00:00", before_end: "00:30" }, is_active: true },
  { id: "cr0", category: "pull_cancel_reason", value: "r0", label: "งานลดลง", sort_order: 1, extra: {}, is_active: true },
  { id: "cr1", category: "pull_cancel_reason", value: "r1", label: "เปลี่ยนแผนกำลังคน", sort_order: 2, extra: {}, is_active: true },
  { id: "cr2", category: "pull_cancel_reason", value: "r2", label: "พนักงานไม่พร้อม", sort_order: 3, extra: {}, is_active: true },
  { id: "cr3", category: "pull_cancel_reason", value: "r3", label: "จองผิด", sort_order: 4, extra: {}, is_active: true },
  { id: "cr4", category: "pull_cancel_reason", value: "r4", label: "อื่น ๆ", sort_order: 5, extra: {}, is_active: true },
  { id: "o5", category: "employment_type", value: "monthly_employee", label: "พนักงานรายเดือน", sort_order: 1, extra: {}, is_active: true },
  { id: "o6", category: "employment_type", value: "mou", label: "MOU", sort_order: 2, extra: {}, is_active: true },
  { id: "o7", category: "employment_type", value: "daily_worker", label: "คนงานรายวัน", sort_order: 3, extra: {}, is_active: true },
  { id: "o9", category: "shift_type", value: "GN_5", label: "20:00-05:00", sort_order: 2, extra: { start_time: "20:00", end_time: "05:00", bg: "#3b82f6" }, is_active: true },
  { id: "o10", category: "shift_type", value: "OFF", label: "OFF", sort_order: 3, extra: { bg: "#ff0000" }, is_active: true },
  { id: "o10b", category: "shift_type", value: "OFFC", label: "OFF", sort_order: 3, extra: { bg: "#facc15", text: "#16204a", no_ot: true }, is_active: true },
  { id: "o11", category: "shift_type", value: "HOL", label: "นักขัตฤกษ์", sort_order: 4, extra: { bg: "#7c3aed" }, is_active: true },
  { id: "o8", category: "subcontractor_company", value: "บริษัทตัวอย่าง", label: "บริษัทตัวอย่าง", sort_order: 1, extra: {}, is_active: true },
];

export const PREVIEW_SKILLS: Skill[] = [
  { id: "s1", position: "RT", name: "RT ยกรับ (ตัวอย่าง)", sort_order: 1, is_active: true },
  { id: "s2", position: "RT", name: "RT ยกจ่าย (ตัวอย่าง)", sort_order: 2, is_active: true },
  { id: "s3", position: "Checker", name: "เช็ครับ (ตัวอย่าง)", sort_order: 1, is_active: true },
];

export const PREVIEW_BUDGETS: HeadcountBudget[] = [
  { id: "b1", warehouse_id: W5, position: "RT", budget_count: 3 },
  { id: "b2", warehouse_id: W5, position: "Checker", budget_count: 2 },
];

// ข้อมูลพนักงานแบบเต็มสำหรับหน้าทะเบียน
export function previewEmployees(): Employee[] {
  return PREVIEW_USERS.map((p, i) => ({
    ...p,
    salary_code: i === 1 ? null : `S${String(i + 1).padStart(4, "0")}`,
    birth_date: null,
    hire_date: null,
    subcontractor_company: null,
    resigned_date: i === 3 ? "2026-10-31" : null,
    status: i === 3 ? "resigned" : "active",
    exclude_from_shift: false,
    show_in_org_chart: true,
    ot_eligible: true,
    travel_eligible: false,
    show_in_ot_report: true,
    auto_check_in: false,
  }));
}

// ทักษะของพนักงานสมมติ (p2 ยังไม่มีทักษะ ไว้ดูป้าย "ข้อมูลไม่ครบ")
export const PREVIEW_EMPLOYEE_SKILLS = [
  { user_id: "p1", skill_id: "s1" },
  { user_id: "p1", skill_id: "s2" },
  { user_id: "p3", skill_id: "s3" },
  { user_id: "p4", skill_id: "s3" },
];

// ประชาสัมพันธ์ตัวอย่าง (ใช้ภาพในแอป) · วันที่คำนวณจากวันนี้ ให้มีทั้งกำลังแสดง / รอแสดง / หมดเวลา
export function previewAnnouncements(today: string): import("./announcements").AnnouncementView[] {
  const day = (n: number) => {
    const d = new Date(today + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  return [
    { id: "an1", title: "ประกาศตัวอย่าง: กิจกรรมทำความสะอาดคลัง", image_path: "00000000-0000-0000-0000-000000000001.webp", image_url: "/mascot/scene-warehouse.jpg", link_type: "menu", link_url: null, link_menu: "/my-position", starts_on: day(-1), ends_on: day(5) },
    { id: "an2", title: "ประกาศตัวอย่าง: แนะนำทีมงาน", image_path: "00000000-0000-0000-0000-000000000002.webp", image_url: "/mascot/team.jpg", link_type: "url", link_url: "https://example.com/", link_menu: null, starts_on: day(0), ends_on: day(2) },
    { id: "an3", title: "ประกาศตัวอย่าง: รอแสดงสัปดาห์หน้า", image_path: "00000000-0000-0000-0000-000000000003.webp", image_url: "/mascot/hello.jpg", link_type: "none", link_url: null, link_menu: null, starts_on: day(7), ends_on: day(14) },
    { id: "an4", title: "ประกาศตัวอย่าง: หมดเวลาแล้ว", image_path: "00000000-0000-0000-0000-000000000004.webp", image_url: "/mascot/wave.jpg", link_type: "none", link_url: null, link_menu: null, starts_on: day(-10), ends_on: day(-3) },
  ];
}

export const PREVIEW_HOLIDAYS = [
  { id: "h0", holiday_date: "2026-11-20", name: "วันหยุดตัวอย่าง พ.ย." },
  { id: "h1", holiday_date: "2026-12-05", name: "วันหยุดตัวอย่าง 1" },
  { id: "h2", holiday_date: "2026-12-31", name: "วันหยุดตัวอย่าง 2" },
];

// ตารางกะสมมติ: หมุนกะเช้า/ดึก หยุดวันอาทิตย์
export function previewShifts(dates: string[]) {
  const ids = ["p1", "p2", "preview-me", "preview-lead"];
  return ids.flatMap((id, i) =>
    dates.map((d, j) => {
      const dow = new Date(d + "T00:00:00Z").getUTCDay();
      // ตัวอย่าง: อาทิตย์ = OFF แดง · เสาร์ของบางคน = OFF เหลือง · วันที่ 10 ของคนแรก = มาทำงานวัน OFF (ได้ OT)
      const code = dow === 0 ? "OFF" : dow === 6 && i % 2 === 0 ? "OFFC" : (Math.floor(j / 7) + i) % 2 ? "GN_5" : "STD1";
      return { user_id: id, work_date: d, shift_code: code, holiday_work: (i === 0 && j === 9 ? "OFF" : null) as "OFF" | "HOL" | null, is_volunteer: false };
    }),
  );
}

// งาน ECOM สมมติ (ตารางกะคลัง 5)
export const PREVIEW_ECOM_RULE = { warehouses: "WH5", fill: "RT, OP", fill_text: "เติมงาน ECOM", check: "Checker", check_text: "เช็คงาน ECOM" };
export function previewEcom(dates: string[]) {
  return previewShifts(dates)
    .filter((r, i) => !r.shift_code.startsWith("OFF") && ((r.user_id === "p1" && (i === 9 || i === 10)) || (r.user_id === "preview-me" && Number(r.work_date.slice(8)) % 3 === 0)))
    .map((r) => ({ user_id: r.user_id, work_date: r.work_date, task: "เติมงาน ECOM" }));
}

// วันที่ขาดงานสมมติ (ตารางกะ): คนที่ 2 ไม่ลงเวลาบางวันที่มีกะทำงานและผ่านไปแล้ว
export function previewAbsent(dates: string[], today: string) {
  return previewShifts(dates)
    .filter((r, i) => r.user_id === "p2" && r.work_date < today && !r.shift_code.startsWith("OFF") && i % 3 === 0)
    .map((r, i) => ({ user_id: r.user_id, work_date: r.work_date, pending_correction: i === 0 }));
}

// พนักงานในตารางกะของโหมดดูดีไซน์ (รวมผู้ใช้เดโม)
export function previewRoster(wh: string) {
  const list = previewEmployees().filter((e) => e.warehouse_id === wh);
  if (wh === W5) {
    list.push({ ...list[0], id: "preview-me", employee_code: "DEMO01", first_name_th: "ผู้ใช้", nickname: "เดโม", position: "RT" });
    list.push({ ...list[0], id: "preview-lead", employee_code: "DEMO05", first_name_th: "หัวหน้า", nickname: "ห้า", position: "Supervisor" });
  }
  return list;
}

// ตารางกะของเพื่อนร่วมคลัง (หน้า "ตารางกะของฉัน")
export function previewTeam(dates: string[], meId: string) {
  const names: Record<string, [string, string | null, string]> = { p1: ["ผู้ทดลอง", "หนึ่ง", "RT"], p2: ["ทดสอบ", null, "Checker"], "preview-me": ["ผู้ใช้", "เดโม", "RT"], "preview-lead": ["หัวหน้า", "ห้า", "Supervisor"] };
  return previewShifts(dates).filter((r) => names[r.user_id]).map((r) => ({
    ...r,
    holiday_work: null as "OFF" | "HOL" | null,
    user_id: r.user_id === "preview-me" ? meId : r.user_id,
    first_name_th: names[r.user_id][0],
    nickname: names[r.user_id][1],
    position: names[r.user_id][2],
  }));
}

// ---------- ลงเวลา/ลา (ข้อมูลสมมติ) ----------
export function previewAttendance(dates: string[], userId: string, today: string) {
  const sts = ["ok", "late", "ok", "ok", "no_out", "ok", "off"] as const;
  return dates.map((d, i) => {
    const past = d < today;
    const status = d === today ? "working" : past ? sts[i % 7] : "upcoming";
    const st = status === "off" ? null : `${d}T08:00:00+07:00`;
    return {
      user_id: userId, work_date: d, shift_code: status === "off" ? "OFF" : "STD1",
      shift_start: st, shift_end: st && `${d}T17:00:00+07:00`,
      first_in: past || d === today ? (status === "off" ? null : `${d}T0${status === "late" ? "8:12" : "7:52"}:00+07:00`) : null,
      last_out: past && status !== "no_out" && status !== "off" ? `${d}T17:04:00+07:00` : null,
      punch_count: past ? 2 : 0, leave_type: null, leave_period: null, status,
      late_min: status === "late" ? 12 : 0, early_min: 0, pending_correction: status === "no_out" && i < 7,
    };
  });
}

export function previewTeamAttendance(dates: string[], today: string) {
  const people = [["p1", "D0001", "ผู้ทดลอง", "หนึ่ง", "RT"], ["p2", "D0002", "ทดสอบ", null, "Checker"], ["preview-me", "DEMO01", "ผู้ใช้", "เดโม", "RT"], ["pe1", "D0011", "อีคอม", "เอ", "Picker Ecommerce"], ["pe2", "D0012", "แพ็ก", "บี", "Checker Ecommerce"], ["pe3", "D0013", "รายเดือน", "ซี", "Picker Ecommerce"]] as const;
  return people.flatMap(([id, code, first, nick, pos], k) =>
    previewAttendance(dates, id, today).map((r, i) => ({
      ...r,
      status: k === 1 && r.status === "ok" && i % 3 === 0 ? "absent" : r.status,
      employee_code: code, first_name_th: first, last_name_th: "ตัวอย่าง", nickname: nick, position: pos,
    })),
  );
}

export const PREVIEW_LEAVE_TYPES = [
  { id: "lt1", category: "leave_type", value: "sick", label: "ป่วย", sort_order: 1, extra: { my: "ဆေးခွင့်" }, is_active: true },
  { id: "lt2", category: "leave_type", value: "personal", label: "กิจ", sort_order: 2, extra: { my: "ရှောင်တခင်ခွင့်" }, is_active: true },
  { id: "lt3", category: "leave_type", value: "vacation", label: "พักผ่อน", sort_order: 3, extra: { my: "လုပ်သက်ခွင့်" }, is_active: true },
];

export function previewLeaves(userId: string) {
  return [
    { id: "lr1", user_id: userId, leave_type: "sick", start_date: "2026-11-03", end_date: "2026-11-03", period: "full" as const, days: 1, reason: "ไข้หวัด (ตัวอย่าง)", attachment_path: null, status: "approved" as const, steps_required: 1, steps_done: 1, over_quota: false, created_by: userId, created_at: "2026-11-03T07:00:00Z" },
    { id: "lr2", user_id: "p1", leave_type: "vacation", start_date: "2026-11-20", end_date: "2026-11-24", period: "full" as const, days: 4, reason: "กลับบ้าน (ตัวอย่าง)", attachment_path: null, status: "pending" as const, steps_required: 2, steps_done: 1, over_quota: false, created_by: "p1", created_at: "2026-11-05T07:00:00Z" },
    { id: "lr3", user_id: "p2", leave_type: "personal", start_date: "2026-11-12", end_date: "2026-11-12", period: "morning" as const, days: 0.5, reason: "ติดต่อราชการ (ตัวอย่าง)", attachment_path: null, status: "pending" as const, steps_required: 1, steps_done: 0, over_quota: true, created_by: "p2", created_at: "2026-11-06T02:00:00Z" },
  ];
}

export const PREVIEW_BALANCE = [
  { leave_type: "sick", label: "ป่วย", quota: 30, approved: 1, pending: 0, remaining: 29 },
  { leave_type: "personal", label: "กิจ", quota: 6, approved: 0, pending: 0.5, remaining: 5.5 },
  { leave_type: "vacation", label: "พักผ่อน", quota: 6, approved: 0, pending: 4, remaining: 2 },
];

export function previewCorrections(userId: string) {
  return [
    { id: "c1", user_id: userId, work_date: "2026-11-05", check_in: null, check_out: "17:05:00", reason: "ลืมกดออก (ตัวอย่าง)", status: "pending" as const, decision_note: null, created_at: "2026-11-06T01:00:00Z" },
  ];
}

const PREVIEW_PEOPLE: Record<string, { employee_code: string; first_name_th: string; last_name_th: string | null; nickname: string | null; position: string | null }> = {
  p1: { employee_code: "D0001", first_name_th: "ผู้ทดลอง", last_name_th: "ตัวอย่าง", nickname: "หนึ่ง", position: "RT" },
  p2: { employee_code: "D0002", first_name_th: "ทดสอบ", last_name_th: "ตัวอย่าง", nickname: null, position: "Checker" },
};

// ใบลาของคนในคลัง (หน้าอนุมัติ)
export function previewLeaveQueue(meId: string) {
  return previewLeaves(meId).filter((r) => PREVIEW_PEOPLE[r.user_id]).map((r) => ({ ...r, profiles: PREVIEW_PEOPLE[r.user_id] }));
}

// แท็บประวัติในหน้าอนุมัติใบลา (วันลาเทียบกับวันนี้)
export function previewLeaveHistory(today: string) {
  const at = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const mk = (id: string, user_id: string, leave_type: string, s: number, e: number, days: number, status: "approved" | "rejected" | "cancelled") => ({
    id, user_id, leave_type, start_date: at(s), end_date: at(e), period: "full" as const, days, reason: "ตัวอย่าง", attachment_path: null, status,
    steps_required: 1, steps_done: 1, over_quota: false, created_by: user_id, created_at: `${at(s - 5)}T07:00:00Z`, profiles: { ...PREVIEW_PEOPLE[user_id], warehouse_id: PREVIEW_WAREHOUSES[0].id },
  });
  const act = (id: string, request_id: string, action: "approve" | "cancel", note: string | null, d: number) => ({ id, request_id, step: action === "approve" ? 1 : 0, action, actor_name: "หัวหน้า ตัวอย่าง", actor_role: "supervisor", note, created_at: `${at(d)}T03:00:00Z` });
  return {
    rows: [
      mk("h1", "p1", "vacation", 6, 8, 3, "approved"),
      mk("h2", "p2", "personal", 0, 0, 1, "approved"),
      mk("h3", "p1", "sick", -1, -1, 1, "approved"),
      mk("h4", "p2", "vacation", -1, -1, 1, "cancelled"),
      mk("h5", "p1", "personal", -20, -20, 1, "approved"),
    ],
    approvals: [act("a1", "h1", "approve", null, -4), act("a2", "h2", "approve", null, -3), act("a3", "h3", "approve", null, -1), act("a4", "h4", "approve", null, -4), act("a5", "h4", "cancel", "มาทำงานแทน (ตัวอย่าง)", -2), act("a6", "h5", "approve", null, -21)],
  };
}

// ใบลาที่อนุมัติแล้ว (ตารางกะ): ป่วย 1 วัน · พักร้อนคร่อมวันหยุด · กิจครึ่งวันเช้า
export function previewShiftLeaves(dates: string[]) {
  const at = (i: number) => dates[Math.min(i, dates.length - 1)];
  return [
    { user_id: "p1", leave_type: "sick", start_date: at(2), end_date: at(2), period: "full" as const, status: "approved" },
    { user_id: "p2", leave_type: "vacation", start_date: at(4), end_date: at(8), period: "full" as const, status: "approved" },
    { user_id: "preview-me", leave_type: "personal", start_date: at(9), end_date: at(9), period: "morning" as const, status: "approved" },
    { user_id: "preview-me", leave_type: "sick", start_date: at(15), end_date: at(15), period: "full" as const, status: "approved" },
    { user_id: "p2", leave_type: "sick", start_date: at(9), end_date: at(9), period: "full" as const, status: "pending" },
  ];
}

// คำขอแก้เวลาของคนในคลัง (หน้าติดตาม)
export function previewFixQueue() {
  return previewCorrections("p1").map((c) => ({ ...c, profiles: PREVIEW_PEOPLE.p1 }));
}

export const PREVIEW_NOTIFICATIONS = [
  { id: 3, kind: "leave_pending", title: "ใบลารออนุมัติ: ผู้ทดลอง (หนึ่ง)", body: "ลาพักผ่อน 4 วัน (20 พ.ย. – 24 พ.ย.)", link: "/leave/approvals", created_at: "2026-11-06T03:00:00Z", read_at: null },
  { id: 2, kind: "missing_in", title: "ยังไม่ได้ลงเวลาเข้างาน", body: "กะ STD1 เริ่ม 08:00 น. ถ้ามาแล้วให้กดเข้างาน หรือขอแก้เวลา", link: "/attendance", created_at: "2026-11-06T01:35:00Z", read_at: null },
  { id: 1, kind: "schedule", title: "ประกาศตารางกะ ธันวาคม 2569 แล้ว", body: "ดูกะของคุณได้ที่เมนู ตารางกะของฉัน", link: "/my-shifts", created_at: "2026-11-05T09:00:00Z", read_at: "2026-11-05T10:00:00Z" },
];

// OT สมมติ (หน้า OT / รายงาน)
type OtDay = "normal" | "OFF" | "HOL";
type OtApproval = "pending" | "approved" | "changed" | "rejected";
export function previewOt(from: string) {
  const ym = from.slice(0, 7);
  const mk = (id: string, d: string, nh: number, nr: number | null, oh: number, or: number | null, dt: OtDay, ap: OtApproval) => ({
    user_id: id,
    work_date: `${ym}-${d}`,
    day_type: dt,
    shift_code: dt === "normal" ? "STD1" : "OFF",
    first_in: `${ym}-${d}T07:55:00+07:00`,
    last_out: `${ym}-${d}T${dt === "normal" ? "19:10" : "19:30"}:00+07:00`,
    normal_hours: nh,
    normal_rate: nr,
    ot_hours: oh,
    ot_rate: or,
    approval: ap,
    decided_by_name: ap === "approved" ? "ทดสอบ" : null,
    decided_at: ap === "approved" ? `${ym}-${d}T12:00:00Z` : null,
    note: null,
    ...PREVIEW_PEOPLE[id],
    salary_code: null,
    employment_type: "monthly_employee",
  });
  return [
    mk("p1", "02", 0, null, 2, 1.5, "normal", "approved"),
    mk("p1", "06", 8, 1, 2.5, 3, "OFF", "approved"),
    mk("p2", "03", 0, null, 1.5, 1.5, "normal", "pending"),
    mk("p2", "04", 0, null, 1, 1.5, "normal", "changed"),
  ];
}

// เบี้ยขยัน / ค่าเดินทาง / สรุปลา / ภาพรวม (สมมติ)
export function previewDiligence(start: string, end: string) {
  return [
    { user_id: "p1", period_start: start, period_end: end, absent: 0, late: 0, no_punch: 0, leave_days: 0, streak: 3, amount: 500, qualified: true, ...PREVIEW_PEOPLE.p1, salary_code: null },
    { user_id: "p2", period_start: start, period_end: end, absent: 1, late: 2, no_punch: 0, leave_days: 0, streak: 0, amount: 0, qualified: false, ...PREVIEW_PEOPLE.p2, salary_code: null },
  ];
}
export function previewTravel() {
  return [{ user_id: "p1", days: 21, amount: 630, ...PREVIEW_PEOPLE.p1, salary_code: null }];
}
export function previewLeaveSummary() {
  return [
    { user_id: "p1", leave_type: "sick", days: 1, requests: 1, ...PREVIEW_PEOPLE.p1 },
    { user_id: "p2", leave_type: "personal", days: 0.5, requests: 1, ...PREVIEW_PEOPLE.p2 },
  ];
}
export const PREVIEW_DASHBOARD = [
  { warehouse_id: W5, code: "WH5", name: "คลัง 5 (ตัวอย่าง)", headcount: 117, scheduled: 98, present: 90, late: 4, waiting: 3, absent: 1, on_leave: 4, mtd_absent: 6, mtd_leave_days: 12.5, mtd_ot_hours: 186, mtd_ot_pending: 9 },
  { warehouse_id: W32, code: "WH32", name: "คลัง 32 (ตัวอย่าง)", headcount: 74, scheduled: 60, present: 57, late: 2, waiting: 1, absent: 0, on_leave: 2, mtd_absent: 2, mtd_leave_days: 5, mtd_ot_hours: 94.5, mtd_ot_pending: 0 },
];

// ---------- Pull Operation: ข้อมูลสำหรับสอนใช้งาน (ดู preview-pull.ts) ----------
export * from "./preview-pull";

// ตำแหน่งงานที่หัวหน้าจัดให้ผู้ใช้เดโม: วันนี้ในคลังตัวเอง (มีเวลาพัก) / พรุ่งนี้ไปช่วยคลัง 32 / อีก 3 วัน Checker
export function previewMyPullBookings(today: string): import("./my-position").MyPos[] {
  const day = (n: number) => {
    const d = new Date(today + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  return [
    { id: "mb0", work_date: today, shift: "morning", skill_name: "RT รับ(Domestics)", to_code: "WH5", to_name: "คลัง 5 (ตัวอย่าง)", break_time: "12:00:00", away: false },
    { id: "mb1", work_date: day(1), shift: "morning", skill_name: "RT รับ(Domestics)", to_code: "WH32", to_name: "คลัง 32 (ตัวอย่าง)", break_time: null, away: true },
    { id: "mb2", work_date: day(3), shift: "morning", skill_name: "Checker", to_code: "WH5", to_name: "คลัง 5 (ตัวอย่าง)", break_time: "11:00:00", away: false },
  ];
}

// ภาพรวมทุกคลังสมมติ 7 วัน (ตัวเลขตัวอย่าง)
export function previewPullNetwork(from: string, to: string): import("./pull").NetRow[] {
  const out: import("./pull").NetRow[] = [];
  const d = new Date(from + "T00:00:00Z");
  for (let i = 0; d.toISOString().slice(0, 10) <= to; i++, d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.toISOString().slice(0, 10);
    const w5 = { pool: 62 + (i % 3), need: 58 + ((i * 3) % 7), booked: 52 + ((i * 5) % 6) };
    const w32 = { pool: 44 + (i % 2), need: i === 2 ? null : 38 + (i % 4), booked: 34 + ((i * 2) % 5) };
    out.push(
      { work_day: day, wh_id: W5, wh_code: "WH5", wh_name: "คลัง 5 (ตัวอย่าง)", pool_count: w5.pool, on_leave: 3, need: w5.need, complete: true, short: Math.max(0, w5.need - w5.booked), booked: w5.booked, pulled_in: 4, lent_out: 1 },
      { work_day: day, wh_id: W32, wh_code: "WH32", wh_name: "คลัง 32 (ตัวอย่าง)", pool_count: w32.pool, on_leave: 2, need: w32.need, complete: w32.need !== null, short: w32.need === null ? null : Math.max(0, w32.need - w32.booked), booked: w32.booked, pulled_in: 1, lent_out: 4 },
    );
  }
  return out;
}

// ใบลงเวลา (สมมติ): ข้อความหัวฟอร์ม + ข้อมูลพนักงานเพิ่มเติม (ไม่ใช่ข้อมูลจริง)
export const PREVIEW_TIMESHEET_FORM = {
  mou: { company: "[C00] บริษัท ตัวอย่าง จำกัด (MOU)", title: "แบบฟอร์มการบันทึกเวลาปฏิบัติงาน และ แบบขออนุมัติทำงานล่วงเวลา คนงาน", subject: "การบันทึกเวลาปฏิบัติงาน คนงาน", to: "ผู้จัดการโรงงาน/ผู้จัดการทั่วไป", notes: ["เซ็นเวลาเข้า - ออก ด้วยตัวเอง", "ห้ามลงรายชื่อแทนกันเด็ดขาด", "การทำงานล่วงเวลา 1 สัปดาห์ ไม่เกิน 36 ชั่วโมง"] },
  thai: { company: "บริษัท ตัวอย่าง จำกัด [000]", title: "แบบฟอร์มการบันทึกเวลาปฏิบัติงาน และ แบบขออนุมัติทำงานล่วงเวลา ทำงานวันหยุด และล่วงเวลาวันหยุด", notes: ["รอบการทำงานปกติ (ตัวอย่างหมายเหตุ บรรทัดที่ 1)", "การทำงานล่วงเวลา 1 สัปดาห์ ไม่เกิน 36 ชั่วโมง"] },
  wh: { WH5: { mou_dept: "คลังสินค้า5", mou_ul: "000", thai_dept: "แผนกคลังสินค้า 5", thai_ul: "000.000" } },
};
export const PREVIEW_TIMESHEET_PEOPLE_FORMS = { mou: "", daily: "", thai: "", thai15: "D0013" };
export function previewTimesheetPeople() {
  return [
    { id: "p1", employee_code: "D0001", title: "นาย", first_name_th: "ผู้ทดลอง", last_name_th: "ตัวอย่าง", position: "RT", salary_code: "S0001", employment_type: "monthly_employee" },
    { id: "p2", employee_code: "D0002", title: "นาย", first_name_th: "ทดสอบ", last_name_th: "ตัวอย่าง", position: "Checker", salary_code: "S0002", employment_type: "mou" },
    { id: "preview-me", employee_code: "DEMO01", title: null, first_name_th: "ผู้ใช้", last_name_th: "ตัวอย่าง", position: "RT", salary_code: null, employment_type: "mou" },
    { id: "pe1", employee_code: "D0011", title: "นางสาว", first_name_th: "อีคอม", last_name_th: "ตัวอย่าง", position: "Picker Ecommerce", salary_code: "S0011", employment_type: "daily_worker" },
    { id: "pe2", employee_code: "D0012", title: "นาย", first_name_th: "แพ็ก", last_name_th: "ตัวอย่าง", position: "Checker Ecommerce", salary_code: "S0012", employment_type: "monthly_employee" },
    { id: "pe3", employee_code: "D0013", title: "นาย", first_name_th: "รายเดือน", last_name_th: "รอบสิบห้าวัน", position: "Picker Ecommerce", salary_code: "S0013", employment_type: "monthly_worker" },
  ];
}

// ---------- แบบฟอร์มหน้าร้าน (ข้อมูลสมมติ ใช้เฉพาะโหมดดูดีไซน์ตอนพัฒนา) ----------
export function previewShopPeople() {
  return [
    { id: "s1", employee_code: "D9001", title: "นางสาว", first_name_th: "ทดลอง", last_name_th: "หน้าร้าน", position: "พนักงานขาย", department: null, hire_date: "2001-10-01" },
    { id: "s2", employee_code: "D9002", title: "นาย", first_name_th: "ตัวอย่าง", last_name_th: "หน้าร้าน", position: "แคชเชียร์", department: null, hire_date: "2019-07-17" },
    { id: "preview-me", employee_code: "DEMO01", title: null, first_name_th: "ผู้ใช้", last_name_th: "ตัวอย่าง", position: "หัวหน้าหน้าร้าน", department: null, hire_date: null },
  ];
}

export function previewLeaveFormRows(year: number) {
  const r = (o: Record<string, unknown>) => ({ request_id: null, leave_type: null, start_date: null, end_date: null, period: null, start_time: null, hours: null, days: null, reason: null, approved_by: null, vacation_quota: 12, ...o });
  return [
    r({ user_id: "s1", request_id: "x1", leave_type: "vacation", start_date: `${year}-03-02`, end_date: `${year}-03-02`, period: "hours", start_time: "13:00:00", hours: 4, days: 0.5, reason: "ธุระส่วนตัว (ตัวอย่าง)", approved_by: "หัวหน้า ตัวอย่าง" }),
    r({ user_id: "s1", request_id: "x2", leave_type: "sick", start_date: `${year}-04-05`, end_date: `${year}-04-06`, period: "full", days: 2, reason: "ไข้หวัด (ตัวอย่าง)", approved_by: "หัวหน้า ตัวอย่าง" }),
    r({ user_id: "s1", request_id: "x3", leave_type: "personal", start_date: `${year}-05-07`, end_date: `${year}-05-07`, period: "hours", start_time: "08:00:00", hours: 2, days: 0.25, approved_by: "หัวหน้า ตัวอย่าง" }),
    r({ user_id: "s2" }),
    r({ user_id: "preview-me" }),
  ];
}

export function previewShopShifts(days: string[]) {
  const codes = ["STD1", "STD1", "STD1", "STD1", "STD1", "OFF", "OFF"];
  return previewShopPeople().flatMap((p, k) =>
    days.map((d, i) => ({ user_id: p.id, work_date: d, shift_code: k === 1 && i % 7 === 2 ? "WH_3" : codes[(i + k) % 7] })),
  );
}
