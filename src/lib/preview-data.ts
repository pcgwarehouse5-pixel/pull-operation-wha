// ข้อมูลสมมติของโหมดดูดีไซน์ (ไม่ใช่ข้อมูลพนักงานจริง) โหลดเฉพาะตอน npm run dev
import type { AppRole, AuditLog, DropdownOption, Employee, HeadcountBudget, Profile, Skill, Unit, Warehouse } from "./types";
import { patternAt } from "./shift-rotation.ts";
import { addMonths, currentMonth, todayIso } from "./shifts.ts";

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
  { ...base, id: "p1", employee_code: "D0001", first_name_th: "ผู้ทดลอง", nickname: "หนึ่ง", position: "RT", employment_type: "mou", warehouse_id: W5, role: "employee", must_change_password: true },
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
  { id: "mc1", category: "mistake_cause", value: "หยิบสินค้าผิด SKU", label: "หยิบสินค้าผิด SKU", sort_order: 1, extra: { my: "ကုန်ပစ္စည်း SKU မှားယူခြင်း" }, is_active: true },
  { id: "mc2", category: "mistake_cause", value: "จำนวนผิด", label: "จำนวนผิด", sort_order: 2, extra: { my: "အရေအတွက် မှားခြင်း" }, is_active: true },
  { id: "mc3", category: "mistake_cause", value: "ลืมสแกน / ไม่ยืนยันในระบบ", label: "ลืมสแกน / ไม่ยืนยันในระบบ", sort_order: 6, extra: { my: "စကင်ဖတ်ရန် မေ့ခြင်း / စနစ်တွင် အတည်မပြုခြင်း" }, is_active: true },
  { id: "mc4", category: "mistake_cause", value: "สาเหตุใหม่ (ตัวอย่าง)", label: "สาเหตุใหม่ (ตัวอย่าง)", sort_order: 900, extra: {}, is_active: true },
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
  { id: "o10c", category: "shift_type", value: "GN_3", label: "13:00-22:00", sort_order: 3, extra: { bg: "#0aff27", text: "#fff", start_time: "13:00", end_time: "22:00" }, is_active: true },
  { id: "o10d", category: "shift_type", value: "G_2", label: "15:00-23:00", sort_order: 3, extra: { bg: "#af77f3", text: "#fff", start_time: "15:00", end_time: "23:00" }, is_active: true },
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
// Checker Ecommerce สมมติ 5 คน หมุนผลัดถึงสิ้นเดือนนี้ (เดือนหน้าว่าง ไว้ลองจัดอัตโนมัติ)
const PREVIEW_ROTATION = [["ec1", "เอ", "sun", 0], ["ec2", "บี", "sun", 1], ["ec3", "ซี", "mon", 0], ["ec4", "ดี", "mon", 1], ["ec5", "อี", "wed", 0]] as const;
function previewRotation(dates: string[]) {
  const end = `${addMonths(currentMonth(), 1)}-01`;
  const code = { D: "STD1", A: "GN_3", N: "GN_5", R: "OFF", Y: "OFFC", H: "HOL" };
  return PREVIEW_ROTATION.flatMap(([id, , role, parity]) =>
    dates.filter((d) => d < end).map((d) => ({ user_id: id as string, work_date: d, shift_code: code[patternAt(role, parity, d)], holiday_work: null as "OFF" | "HOL" | null, is_volunteer: false })),
  );
}

export function previewShifts(dates: string[]) {
  const ids = ["p1", "p2", "preview-me", "preview-lead"];
  return ids.flatMap((id, i) =>
    dates.map((d, j) => {
      const dow = new Date(d + "T00:00:00Z").getUTCDay();
      // ตัวอย่าง: อาทิตย์ = OFF แดง · เสาร์ของบางคน = OFF เหลือง · วันที่ 10 ของคนแรก = มาทำงานวัน OFF (ได้ OT)
      const code = dow === 0 ? "OFF" : dow === 6 && i % 2 === 0 ? "OFFC" : (Math.floor(j / 7) + i) % 2 ? "GN_5" : "STD1";
      return { user_id: id, work_date: d, shift_code: code, holiday_work: (i === 0 && j === 9 ? "OFF" : null) as "OFF" | "HOL" | null, is_volunteer: false };
    }),
  ).concat(previewRotation(dates));
}

// งาน ECOM สมมติ (ตารางกะคลัง 5)
export const PREVIEW_ECOM_RULE = { warehouses: "WH5", fill: "RT, OP", fill_text: "เติมงาน ECOM", check: "Checker", check_text: "เช็คงาน ECOM" };
export const PREVIEW_ECOM_TIME_RULE = { warehouses: "WH5", check: "Checker, ตัวอย่าง" };
/** เวลาไปทำงาน Ecom สมมติ: เมื่อวานของผู้ใช้เดโม และของคนคุมงานในหน้าติดตาม */
export function previewEcomTimes(users: string[], dates: string[]) {
  return users.flatMap((user_id) => dates.map((work_date) => ({ user_id, work_date, start_at: `${work_date}T13:00:00+07:00`, end_at: `${work_date}T15:30:00+07:00` })));
}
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
    PREVIEW_ROTATION.forEach(([id, name], i) => list.push({ ...list[0], id, employee_code: `D01${i}0`, first_name_th: `เช็คเกอร์${name}`, nickname: name, position: "Checker Ecommerce" }));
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

const previewSatShift = (d: string) => ({ shift_code: "G_2", first_in: `${d}T14:52:00+07:00`, last_out: new Date(new Date(`${d}T00:00:00+07:00`).getTime() + 26.1 * 3600_000).toISOString() });

export function previewTeamAttendance(dates: string[], today: string) {
  const people = [["p1", "D0001", "ผู้ทดลอง", "หนึ่ง", "RT"], ["p2", "D0002", "ทดสอบ", null, "Checker"], ["preview-me", "DEMO01", "ผู้ใช้", "เดโม", "RT"], ["pe1", "D0011", "อีคอม", "เอ", "Picker Ecommerce"], ["pe2", "D0012", "แพ็ก", "บี", "Checker Ecommerce"], ["pe3", "D0013", "รายเดือน", "ซี", "Picker Ecommerce"]] as const;
  return people.flatMap(([id, code, first, nick, pos], k) =>
    previewAttendance(dates, id, today).map((r, i) => ({
      ...r,
      // วันที่มี OT สมมติ: ออกงานหลังเลิก OT (เวลาในใบลงเวลาจึงตรงกับชั่วโมง)
      ...(r.first_in && dates[0] && previewOt(dates[0]).some((o) => o.user_id === id && o.work_date === r.work_date && o.approval === "approved") ? { last_out: `${r.work_date}T20:05:00+07:00` } : {}),
      status: k === 1 && r.status === "ok" && i % 3 === 0 ? "absent" : r.status,
      ...(id === "p1" && dates[0] && r.work_date < today && previewOt(dates[0]).some((o) => "sun_ot_hours" in o && o.work_date === r.work_date) ? { ...previewSatShift(r.work_date), shift_start: `${r.work_date}T15:00:00+07:00`, shift_end: `${r.work_date}T23:00:00+07:00`, status: "ok" as const } : {}),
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
  const sat = String(28 - ((new Date(`${ym}-28T00:00:00Z`).getUTCDay() + 1) % 7)).padStart(2, "0"); // เสาร์สุดท้ายไม่เกินวันที่ 28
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
    // กะเสาร์ 15:00-23:00 ทำต่อถึง 02:00 วันอาทิตย์: 1.5 เท่า 1 ชม. + 3 เท่า 2 ชม. (หน้าร้าน · 0065)
    { ...mk("p1", sat, 0, null, 1, 1.5, "normal", "approved"), ...previewSatShift(`${ym}-${sat}`), sun_ot_hours: 2, sun_ot_rate: 3 },
    // MOU (ใบลงเวลาฟอร์ม MOU): วันทำงาน 1.5 · วันหยุดประจำสัปดาห์ 2 และ 3
    ...[mk("preview-me", "02", 0, null, 3, 1.5, "normal", "approved"), mk("preview-me", "04", 0, null, 2, 1.5, "normal", "approved"), mk("preview-me", "06", 8, 2, 2, 3, "OFF", "approved"), mk("preview-me", "10", 0, null, 3, 1.5, "normal", "approved")].map((r) => ({ ...r, employee_code: "DEMO01", first_name_th: "ผู้ใช้", last_name_th: "ตัวอย่าง", nickname: "เดโม", position: "RT", employment_type: "mou" })),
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
// ลายเซ็นสมมติ (วาดด้วยสูตร ไม่ใช่ลายเซ็นของใคร) · p2 ไม่มี เพื่อดูกรณียังไม่เพิ่มลายเซ็น
export const PREVIEW_SIGNATURES = [
  { user_id: "p1", path: "M87 0Q100 0 106 0Q112 0 118 0Q123 0 129 0Q134 1 139 1Q144 2 149 2Q153 3 157 4Q160 6 163 7Q166 9 169 11Q171 13 172 15Q174 17 174 20Q175 23 175 26Q174 30 173 33Q172 37 170 41Q168 45 165 50Q162 54 159 59Q155 64 151 69Q147 74 142 80Q137 85 132 90Q126 96 121 101Q115 107 109 113Q103 118 97 124Q91 129 85 135Q78 140 72 146Q66 151 60 156Q55 161 49 166Q43 171 38 175Q33 179 29 183Q24 188 20 191Q16 195 13 198Q10 201 7 204Q5 207 3 209Q2 212 1 213Q0 215 1 218Q2 221 6 222Q11 223 14 223Q18 223 22 223L26 223M207 70Q220 71 226 74Q232 76 236 80Q241 84 244 89Q248 94 249 101Q251 107 251 115Q251 122 250 129Q248 137 245 144Q242 151 238 158Q234 164 229 169Q224 175 219 179Q213 182 208 184Q202 186 197 186Q192 186 188 184Q184 182 181 178Q178 175 176 169Q175 163 175 156Q176 150 178 142Q180 134 184 126Q187 117 193 109Q198 101 205 94Q212 86 220 80Q228 74 236 69Q245 64 253 61Q262 59 270 58Q278 57 286 58Q293 60 299 63Q305 66 310 72Q315 77 318 83Q321 90 322 98Q323 105 322 114Q321 122 319 130Q317 138 313 146Q309 153 304 160Q299 166 293 171Q288 176 282 180Q276 183 271 184Q265 186 260 185Q255 184 252 181Q248 179 246 174Q243 169 243 163Q242 157 243 150Q244 143 246 136Q249 128 253 121Q258 113 263 106Q269 98 276 92Q282 86 290 80Q297 75 305 72Q313 68 320 66Q328 65 335 65Q342 65 348 66Q354 68 359 72Q364 75 367 80Q371 84 373 90Q375 96 375 102Q376 109 375 115Q374 121 372 128Q370 134 367 139Q364 145 361 149Q357 154 353 157Q349 161 345 162Q341 164 338 165Q334 165 332 164Q329 163 327 160Q325 158 324 154Q323 151 324 146Q324 142 325 137Q327 132 329 127Q332 122 336 117Q339 111 344 107Q348 102 353 98Q358 94 364 91Q369 88 374 86Q380 85 385 84Q390 83 395 83Q399 84 403 85Q407 86 411 89Q414 91 416 94Q419 97 420 101Q422 104 422 108Q423 112 423 116Q423 120 422 123Q421 127 420 130Q419 133 417 136Q415 138 413 140Q412 142 409 143Q405 143 404 141Q402 139 402 137Q402 134 403 132Q404 129 406 126Q407 123 409 120Q411 117 414 114Q417 111 420 108Q423 105 427 103Q430 100 434 98Q438 97 442 95Q445 94 449 93Q453 93 457 93Q460 93 463 94Q466 95 469 96Q472 98 474 100Q476 102 478 104Q479 107 480 109Q481 112 481 115Q482 117 481 120Q481 123 481 125Q480 128 479 130Q478 132 476 134Q474 136 471 135Q469 133 470 129Q471 125 472 122Q473 119 475 116Q477 113 480 110Q483 107 486 104Q489 101 493 99Q496 96 500 94Q504 92 508 91Q512 89 516 89Q520 88 524 88Q528 88 531 89Q535 90 538 91Q540 93 543 95Q545 98 547 101Q548 103 549 107Q550 110 550 113Q550 117 550 120Q549 123 548 126Q547 129 546 132Q544 134 542 136Q541 138 539 139Q537 140 534 139Q531 139 530 135Q529 130 530 127Q531 124 532 121Q534 117 536 113Q539 110 542 106Q545 102 548 98Q552 95 556 92Q561 89 565 87Q570 84 574 83Q579 81 584 81L588 80M62 219Q76 218 83 218Q90 217 97 217Q104 216 111 215Q118 214 124 212Q131 210 138 209Q145 207 152 204Q159 202 166 199Q173 197 180 194Q186 191 193 188Q200 185 207 182Q214 179 221 177Q228 174 235 172Q242 170 248 168Q255 166 262 165Q269 164 276 163Q283 162 290 162Q297 162 304 163Q311 163 317 164Q324 165 331 167Q338 168 345 170Q352 171 359 173Q366 174 373 176Q379 177 386 179Q393 180 400 181Q407 182 414 183Q421 184 428 184Q435 185 441 185Q448 185 455 185Q462 185 469 184Q476 184 483 184Q490 184 497 184Q504 184 510 184Q517 184 524 185Q531 186 538 187Q545 188 552 189Q559 191 566 193Q572 195 579 198Q586 201 593 204L600 207", width: 600, height: 223 },
  { user_id: "preview-me", path: "M113 8Q129 9 135 12Q142 14 148 17Q153 21 158 26Q162 32 165 38Q167 44 169 52Q170 60 169 68Q169 76 167 85Q165 94 162 104Q158 113 154 122Q149 131 143 140Q137 149 130 158Q124 166 116 173Q109 181 101 187Q93 193 85 198Q77 203 69 206Q62 210 54 212Q47 214 40 214Q34 215 28 214Q22 213 18 210Q13 207 9 204Q6 200 4 195Q2 190 1 184Q0 178 0 171Q1 165 3 158Q4 151 7 143Q10 136 14 129Q18 121 22 114Q27 107 32 100Q38 94 44 87Q50 81 56 76Q62 70 69 66Q75 61 81 57Q88 54 94 51Q100 48 106 46Q112 45 118 44Q123 43 128 43Q133 43 138 44Q142 45 146 47Q149 49 152 52Q155 54 157 57Q159 61 161 65Q162 68 163 73Q163 77 163 82Q163 86 162 91Q161 96 159 101Q157 106 155 111Q152 115 149 120Q147 125 143 129Q140 133 136 137Q132 141 128 144Q125 148 121 150Q117 153 113 155Q109 157 105 158Q101 159 98 159Q94 160 91 159Q88 159 86 157Q83 156 82 154Q80 152 79 149L78 146M141 161Q145 146 147 139Q149 133 151 126Q154 120 156 116Q158 111 160 107Q162 104 164 102Q166 100 168 100Q170 100 172 102Q175 104 177 107Q179 110 181 114Q183 119 185 124Q187 130 189 136Q191 142 194 149Q196 156 198 162Q200 169 202 175Q204 181 206 187Q208 192 210 196Q212 201 215 204Q217 207 219 208Q221 210 223 210Q225 210 227 209Q229 207 231 204Q234 201 236 197Q238 193 240 188Q242 183 244 177Q246 171 248 165Q250 159 253 153Q255 147 257 141Q259 135 261 130Q263 124 265 120Q267 116 269 112Q271 109 274 107Q276 106 278 105Q280 105 282 105Q284 106 286 108Q288 111 290 114Q293 117 295 121Q297 126 299 130Q301 135 303 141Q305 146 307 151Q309 156 311 161Q314 167 316 171Q318 176 320 179Q322 183 324 186Q326 188 328 190Q330 192 333 192Q335 192 337 192Q339 191 341 189Q343 187 345 184Q347 181 349 177Q351 173 354 169Q356 164 358 159Q360 155 362 150Q364 145 366 140Q368 135 370 131Q373 127 375 123Q377 120 379 117Q381 114 383 112Q385 111 387 110Q389 109 392 110Q394 110 396 111Q398 113 400 115Q402 117 404 120Q406 123 408 127Q410 130 413 134Q415 138 417 142Q419 146 421 150Q423 153 425 157Q427 160 429 163Q432 166 434 168Q436 171 438 172Q440 173 442 174Q444 174 446 174Q448 174 450 172Q453 171 455 169Q457 167 459 164Q461 162 463 159Q465 155 467 152Q469 148 472 145Q474 141 476 138Q478 134 480 131Q482 128 484 125Q486 123 488 121Q490 118 493 117Q495 115 497 115Q499 114 501 114Q503 114 505 115Q507 115 509 117Q512 118 514 120Q516 122 518 124Q520 126 522 129Q524 132 526 134Q528 137 531 139Q533 142 535 144Q537 147 539 149Q541 151 543 152Q545 154 547 155Q549 156 552 156Q554 156 556 156Q558 156 560 155Q562 155 564 153Q566 152 568 150Q571 149 573 147Q575 145 577 143Q579 141 581 138Q583 136 585 134Q587 132 589 130Q592 128 594 126Q596 124 598 123L600 122M322 36Q331 35 335 34Q340 33 344 32Q349 31 354 31Q358 30 363 29Q367 28 372 28Q376 27 381 26Q385 25 390 24Q394 24 399 23Q403 22 408 21Q412 20 417 20Q422 19 426 18Q431 17 435 17Q440 16 444 15Q449 14 453 13Q458 13 462 12Q467 11 471 10Q476 9 481 9Q485 8 490 7Q494 6 499 6Q503 5 508 4Q512 3 517 2Q521 2 526 1L530 0M572 50L572 50", width: 600, height: 215 },
];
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

// การทำงานผิดพลาดสมมติ (วันที่อิงเดือนปัจจุบัน)
const PM = new Date().toISOString().slice(0, 7);
export const PREVIEW_MISTAKES = [
  { id: "mk1", incident_date: `${PM}-04`, queue_no: "Q-1042", cause: "หยิบสินค้าผิด SKU", acked_at: null },
  { id: "mk2", incident_date: `${PM}-02`, queue_no: null, cause: "ลืมสแกน / ไม่ยืนยันในระบบ", acked_at: null },
  { id: "mk3", incident_date: `${PM}-01`, queue_no: "Q-0987", cause: "จำนวนผิด", acked_at: `${PM}-01T06:00:00Z` },
];
// ใบเตือนสมมติ
const letter = (id: string, no: number, day: string, ackedAt: string | null) => ({
  id, no, ackedAt, mistakeId: null, name: "สมชาย ตัวอย่าง 0000101", level: "verbal", levelText: "ตักเตือนด้วยวาจา ครั้งที่ 1", levelNo: 1, hrCode: "5.3.15",
  hrDetail: "ฝ่าฝืนหลีกเลี่ยงขัดขืนไม่ปฏิบัติ และ/หรือละเลยเพิกเฉยต่อกฎ ข้อบังคับ (ตัวอย่าง)", fact: "นำโทรศัพท์เข้ามาในคลังโดยไม่ฝากไว้ที่จุดรับฝาก (ตัวอย่าง)",
  body: "ท่านในฐานะพนักงานของบริษัทฯ มีหน้าที่ปฏิบัติตามข้อบังคับ กฎระเบียบที่บริษัทกำหนดไว้ (ตัวอย่างข้อความเต็ม)", points: 50, date: day, time: "09:30", issuedOn: day,
  issuedBy: "หัวหน้า ตัวอย่าง", issuedRole: "หัวหน้าคลัง", paper: false, signature: ackedAt ? { path: "M20 170Q90 10 160 120L240 60Q320 200 400 80L560 130", width: 600, height: 200 } : null,
});
export const PREVIEW_WARNINGS = [letter("wn1", 1102, `${PM}-03`, null), letter("wn2", 1101, `${PM}-01`, `${PM}-01T06:00:00Z`)];
export const PREVIEW_RANKING = {
  min_people: 3,
  positions: [
    { position: "OP", people: 40, ranks: [{ rank: 1, times: 6, persons: 1 }, { rank: 2, times: 4, persons: 2 }, { rank: 3, times: 2, persons: 5 }] },
    { position: "Team Load", people: 37, ranks: [{ rank: 1, times: 5, persons: 1 }, { rank: 2, times: 3, persons: 1 }, { rank: 3, times: 1, persons: 4 }] },
    { position: "RT", people: 34, ranks: [{ rank: 1, times: 5, persons: 1 }, { rank: 2, times: 3, persons: 2 }, { rank: 3, times: 2, persons: 3 }] },
    { position: "Checker Dispatch", people: 16, ranks: [{ rank: 1, times: 2, persons: 1 }, { rank: 2, times: 1, persons: 2 }] },
    { position: "CT", people: 13, ranks: [] },
  ],
  me: { position: "RT", times: 3, rank: 2, total: 4 },
};

// ชื่อสมมติทั้งหมด
const board = (list: [string, number, number, boolean?][]) => list.map(([name, score, units, me]) => ({ rank: 1 + list.filter((x) => x[1] > score).length, name, score, units, me: !!me }));
export const PREVIEW_LOADING_SCORES = {
  updated_at: new Date().toISOString(),
  crew: board([
    ["สมชาย ตัวอย่าง", 214, 29], ["อานนท์ ตัวอย่าง", 206, 28], ["วิชัย ตัวอย่าง", 198, 27], ["ปรีชา ตัวอย่าง", 187, 25, true], ["Aung Min (ตัวอย่าง)", 187, 24],
    ["ธนพล ตัวอย่าง", 171, 23], ["Kyaw Zin (ตัวอย่าง)", 160, 22], ["สุรศักดิ์ ตัวอย่าง", 142, 19], ["นพดล ตัวอย่าง", 118, 16], ["มานะ ตัวอย่าง", 86, 12], ["ชัยวัฒน์ ตัวอย่าง", 41, 6],
  ]),
  lead: board([["กิตติ ตัวอย่าง", 263.5, 36.5], ["ประเสริฐ ตัวอย่าง", 241, 33], ["ณัฐพล ตัวอย่าง", 198.5, 27.5], ["วีระ ตัวอย่าง", 152, 21], ["เอกชัย ตัวอย่าง", 97, 13]]),
};

// ผลงานรถยก RT / พนักงานจัดงาน OP (คำนวณจริงที่ Warehouse Ops · ที่นี่เป็นข้อมูลสมมติ)
const RT_DEMO: [string, number, number, number, number][] = [
  // ชื่อ, คะแนนในระบบ/วัน, คะแนนงานนอก, ความผิดพลาด, ความเร็ว
  ["ผู้ใช้ ตัวอย่าง", 196, 90, 1, 27.4], ["สมชาย ตัวอย่าง", 251, 60, 0, 33.2], ["อานนท์ ตัวอย่าง", 243, 0, 0, 31.8], ["วิชัย ตัวอย่างนามสกุลยาวมาก", 214, 135, 0, 29.6], ["ปรีชา ตัวอย่าง", 208, 30, 0, 28.1],
  ["ธนพล ตัวอย่าง", 222, 0, 2, 30.4], ["Aung Min (ตัวอย่าง)", 176, 120, 0, 24.9], ["สุรศักดิ์ ตัวอย่าง", 168, 0, 0, 23.3], ["นพดล ตัวอย่าง", 121, 210, 0, 20.6], ["มานะ ตัวอย่าง", 98, 0, 1, 18.2],
];
function rtBoard(from: string, to: string, days: number, boss: boolean, isRt: boolean, op: boolean) {
  const [speedGoal, monthGoal, k0] = op ? [24, 4500, 0.86] : [28, 5000, 1]; // k0 = ย่อตัวเลขรถยกให้ใกล้งานจัด
  const rows = RT_DEMO.map(([name, dayPoints, off, bad, fast], i) => {
    const [perDay, speed] = [Math.round(dayPoints * k0), fast * k0];
    const mistakes = Array.from({ length: bad }, (_, k) => ({ date: from, cause: k ? "สินค้าเสียหายระหว่างตัก" : "เก็บสินค้าผิด Location" }));
    const offHours = (off / 30) * (days > 7 ? 2 : 1);
    const offPoints = Math.round(offHours * speed * 1.2); // ความเร็วเฉลี่ย + 20%
    return { i, name, systemPoints: perDay * days, offPoints, offHours, penalty: bad * 400, mistakes, points: perDay * days + offPoints - bad * 400, speed, perDay };
  }).sort((a, b) => b.points - a.points);
  const target = (monthGoal / 31) * days;
  // จำนวนงานและคะแนนตามกลุ่ม รวมกันเท่าคะแนนในระบบเสมอ (เติม 2 คะแนน · ลากรับ 0.6 คะแนน)
  const jobPoints = (n: number) => (op ? { receive: 0, replen: 0, pick: 0, other: 0, case: Math.round(n * 0.8), drag: n - Math.round(n * 0.8) } : { receive: Math.round(n * 0.4), pick: n - Math.round(n * 0.4) - 2 * Math.round(n * 0.15), replen: 2 * Math.round(n * 0.15), other: 0 });
  const palletsOf = (n: number) => {
    const j = jobPoints(n);
    return { ...j, replen: j.replen / 2, ...(op ? { drag: Math.round((j.drag ?? 0) / 0.6) } : {}) };
  };
  const people = rows.map((r, k) => ({
    name: r.name, rank: k + 1, total: rows.length, points: r.points, pointsPct: (r.points / target) * 100, systemPoints: r.systemPoints, offPoints: r.offPoints, offHours: r.offHours, penalty: r.penalty, mistakes: r.mistakes,
    speed: r.speed, speedPct: (r.speed / speedGoal) * 100, speedRank: 1 + rows.filter((x) => x.speed > r.speed).length, hours: 7.5 * days, days, pallets: palletsOf(r.systemPoints),
    jobPoints: jobPoints(r.systemPoints), emptyDays: 0,
    group: r.speed >= speedGoal ? (r.points >= target ? "star" : "fast") : r.points >= target ? "busy" : "coach",
    daily: Array.from({ length: days }, (_, d) => ({ date: new Date(Date.parse(from) + d * 864e5).toISOString().slice(0, 10), points: r.perDay * (0.75 + ((d * 7 + r.i * 3) % 10) / 20), speed: r.speed + ((d % 3) - 1) })),
    up: k ? { rank: k, gap: Math.ceil(rows[k - 1].points - r.points) } : null, i: r.i,
  }));
  const sum = (f: (p: (typeof people)[number]) => number) => people.reduce((n, p) => n + f(p), 0);
  return {
    from, to, hasData: true, pointsTarget: target, speedRanked: people.length,
    team: { people: people.length, speed: 26.8 * k0, avgVolume: sum((p) => p.points) / people.length, mistakes: sum((p) => p.mistakes.length), penalty: sum((p) => p.penalty), offHours: sum((p) => p.offHours), pallets: op ? { receive: 0, replen: 0, pick: 0, other: 0, case: 4180 * days, drag: 1049 * days } : { receive: 412 * days, replen: 96 * days, pick: 530 * days, other: 0 } },
    top: people.slice(0, 3).map((p) => ({ name: p.name, rank: p.rank, points: p.points, speed: p.speed, photo: null })),
    me: isRt ? people.find((p) => p.i === 0)! : null, people: boss ? people : null,
  };
}
/** team = ทีมที่หัวหน้าเลือก · พนักงาน: ?team=op ดูตัวอย่างหน้าของ OP */
export function previewRtPerformance(role: AppRole, team: "rt" | "op" | null = null) {
  const op = (team ?? new URLSearchParams(window.location.search).get("team")) === "op";
  const isRt = role === "employee";
  return {
    boss: !isRt, isRt, team: op ? "op" : "rt", anchor: "2026-12-24", today: "2026-12-26", dataUntil: "2026-12-26T01:00:00Z", timeSource: "punch", speedTarget: op ? 24 : 28, monthTarget: op ? 4500 : 5000, offPerHour: op ? 25 : 30, offBonus: 20, mistakePenalty: 400,
    week: rtBoard("2026-12-21", "2026-12-27", 5, !isRt, isRt, op), month: rtBoard("2026-12-01", "2026-12-31", 25, !isRt, isRt, op),
    logs: isRt
      ? [
          { id: "l1", task_label: "นับ Stock", started_at: "2026-12-26T02:00:00Z", ended_at: null, minutes: null, points: 0, note: null, status: "pending", decided_by_name: null, decide_note: null },
          { id: "l2", task_label: "จัดเรียงสินค้าใน Location", started_at: "2026-12-25T06:00:00Z", ended_at: "2026-12-25T08:30:00Z", minutes: 150, points: 0, note: null, status: "pending", decided_by_name: null, decide_note: null },
          { id: "l3", task_label: "ทำความสะอาดพื้นที่", started_at: "2026-12-24T03:00:00Z", ended_at: "2026-12-24T05:00:00Z", minutes: 120, points: 62.6, note: null, status: "approved", decided_by_name: "หัวหน้า ตัวอย่าง", decide_note: null },
          { id: "l4", task_label: "ทำ Dummy", started_at: "2026-12-23T03:00:00Z", ended_at: "2026-12-23T04:00:00Z", minutes: 60, points: 0, note: null, status: "rejected", decided_by_name: "หัวหน้า ตัวอย่าง", decide_note: "เวลาไม่ตรงกับที่ใช้ไปทำ" },
        ]
      : [],
    tasks: isRt ? ["นับ Stock", "จัดเรียงสินค้าใน Location", "ทำความสะอาดพื้นที่", "ทำ Dummy"] : [], pendingOff: isRt ? 0 : 3,
  };
}

// เอกสารพนักงาน MOU สมมติ (ไม่ใช่ข้อมูลจริง) · วันที่นับจากวันนี้ ให้เห็นครบทุกสถานะ
type MDoc = import("./mou-docs").MouDoc;
const mouDay = (n: number) => new Date(Date.parse(`${todayIso()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mouDoc = (type: MDoc["type"], left: number, reply: MDoc["reply"] = null): MDoc => ({
  type, left, expires_on: mouDay(left), due: left <= (type === "report90" ? 30 : 60), reply, replied_at: reply ? `${mouDay(-1)}T03:00:00Z` : null,
});
const mouPerson = (id: string, name: string, nickname: string | null, position: string, warehouse_id: string, docs: MDoc[]): import("./mou-docs").MouPerson => ({
  user_id: id, employee_code: `DM${id.slice(2).padStart(3, "0")}`, first_name_th: name, last_name_th: null, nickname, position, warehouse_id, docs,
});
let mouPeople = [
  mouPerson("p1", "ผู้ทดลอง ตัวอย่าง", "หนึ่ง", "RT", W5, [mouDoc("passport", 800), mouDoc("visa", 25), mouDoc("work_permit", 6), mouDoc("report90", 40)]),
  mouPerson("mo1", "MR. SAMPLE ONE", "วัน", "Team Load", W5, [mouDoc("passport", 412), mouDoc("visa", 45), mouDoc("work_permit", 45), mouDoc("report90", 12, "ask_hr")]),
  mouPerson("mo2", "MS. SAMPLE TWO", null, "OP", W5, [mouDoc("passport", -3), mouDoc("visa", 210), mouDoc("work_permit", 210), mouDoc("report90", 71)]),
  mouPerson("mo3", "MR. SAMPLE LONGNAME THREE", "สาม", "OP", W32, [mouDoc("passport", 900), mouDoc("visa", 5, "renewed"), mouDoc("work_permit", 0), mouDoc("report90", 28)]),
  mouPerson("mo4", "MR. SAMPLE FOUR", null, "พ่อบ้าน", W32, []),
  mouPerson("mo5", "MS. SAMPLE FIVE", "ห้า", "CT", W5, [mouDoc("passport", 300)]),
  mouPerson("mo6", "MR. SAMPLE SIX", null, "Team Load", W5, [mouDoc("passport", 1200), mouDoc("visa", 380), mouDoc("work_permit", 380), mouDoc("report90", 66)]),
];
export const previewMouPeople = () => mouPeople;
export function previewSaveMouDocs(id: string, docs: Partial<Record<MDoc["type"], string | null>>) {
  mouPeople = mouPeople.map((p) => {
    if (p.user_id !== id) return p;
    const keep = p.docs.filter((d) => !(d.type in docs));
    const set = Object.entries(docs).filter(([, v]) => v).map(([k, v]) => mouDoc(k as MDoc["type"], Math.round((Date.parse(v!) - Date.parse(todayIso())) / 86_400_000)));
    return { ...p, docs: [...keep, ...set] };
  });
}
let myMouDocs = [mouDoc("report90", 12), mouDoc("visa", 45), mouDoc("passport", 412)].map((d) => ({ ...d, popup: d.due }));
export const previewMyMouDocs = () => myMouDocs;
export function previewReplyMouDoc(type: MDoc["type"], reply: NonNullable<MDoc["reply"]>) {
  myMouDocs = myMouDocs.map((d) => (d.type === type ? { ...d, reply, popup: false, replied_at: new Date().toISOString() } : d));
}

// รายงานใบเตือนสมมติ (ไม่ใช่ข้อมูลจริง) · วันที่นับจากวันนี้
type WRow = import("./warning-report").WarningRow;
const T1 = "RU-GE3 สูบบุหรี่นอกบริเวณที่กำหนด (ตัวอย่าง)";
const T2 = "RU-GE9 นำโทรศัพท์เข้าพื้นที่ปฏิบัติงานโดยไม่ฝากไว้ที่จุดรับฝาก และใช้ระหว่างทำงาน (ตัวอย่าง)";
const T3 = "RU-LD4 ไม่สวมอุปกรณ์ความปลอดภัย (ตัวอย่าง)";
let warnNo = 1120;
const warnRow = (code: string | null, name: string, nickname: string | null, position: string | null, warehouse_id: string | null, topic: string, ago: number, o: Partial<WRow> = {}): WRow => ({
  id: `wr${--warnNo}`, user_id: warehouse_id ? `wp-${code}` : null, employee_code: code, name, nickname, position, warehouse_id, resigned: false, letter_no: warnNo, level: "verbal", level_no: 1,
  topic, hr_code: topic === T1 ? "5.1.1.5" : topic === T3 ? "5.1.2" : "5.3.15", hr_detail: "ข้อความระเบียบ HR ตัวอย่าง ใช้ดูการจัดหน้าเท่านั้น", incident_date: mouDay(-ago - 1), issued_on: mouDay(-ago), acked_at: ago > 5 ? `${mouDay(-ago + 1)}T03:00:00Z` : null, ...o,
});
const warnRows = [
  warnRow("DW001", "สมชาย ตัวอย่าง", "ชาย", "Team Load", W5, T2, 2, { level: "written", level_no: 2 }),
  warnRow("DW001", "สมชาย ตัวอย่าง", "ชาย", "Team Load", W5, T2, 20),
  warnRow("DW001", "สมชาย ตัวอย่าง", "ชาย", "Team Load", W5, T1, 41),
  warnRow("DW002", "MR. SAMPLE LONGNAME TWO", null, "OP", W32, T3, 3),
  warnRow("DW003", "สมหญิง ตัวอย่าง", "หญิง", "CT", W32, T2, 12, { resigned: true }),
  warnRow("DW004", "มานะ ตัวอย่าง", null, "RT", W5, T1, 15),
  warnRow("DW004", "มานะ ตัวอย่าง", null, "RT", W5, T1, 60),
  warnRow(null, "พนักงานรับเหมา ตัวอย่าง", null, null, null, T3, 9),
];
export const previewWarningReport = (from: string, to: string): import("./warning-report").WarningReport => ({
  synced_at: new Date().toISOString(), rows: warnRows.filter((r) => r.issued_on >= from && r.issued_on <= to),
});

// ---------- Dashboard OT (ดู preview-ot.ts) ----------
export * from "./preview-ot";
