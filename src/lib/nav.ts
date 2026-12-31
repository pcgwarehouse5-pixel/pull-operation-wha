// รายการเมนูทั้งแอป (ใช้ร่วมกันทั้งแถบซ้ายบนจอคอม แถบล่างบนมือถือ และหน้ารวมเมนู)
import type { IconName } from "@/components/Icon";
import { ROLE_RANK, noTimekeeping, type AppRole, type UnitModule } from "./types.ts";

export type NavItem = {
  key: string;
  href: string;
  label: string;
  desc: string;
  icon: IconName;
  minRole?: AppRole; // บทบาทขั้นต่ำที่เห็นเมนูนี้
  onlyRole?: AppRole; // เฉพาะบทบาทนี้
  short?: string; // ชื่อสั้นบนแถบล่างของมือถือ
  timekeeping?: boolean; // เฉพาะคนที่ลงเวลา/อยู่ในตารางกะ (ซ่อนจากผู้จัดการฝ่ายขึ้นไป)
  activeAs?: string; // เปิดหน้านี้แล้วให้ไฮไลต์เมนูอื่นแทน (หน้าย่อยของเมนูนั้น)
  module?: UnitModule; // เฉพาะหน่วยงานที่เปิดเมนูเสริมนี้ (เช่น หน้าร้านไม่มี Pull)
  rtTeam?: boolean; // พนักงานทั่วไปเห็นตาม seesRtPerformance (หัวหน้าขึ้นไปเห็นทุกคน) · Warehouse Ops ตรวจซ้ำ
  hrToo?: boolean; // ผู้ใช้สิทธิ์ HR เห็นด้วย แม้บทบาทต่ำกว่า minRole
  loadingTeam?: boolean; // พนักงานทั่วไปเห็นตาม seesLoadingScores (หัวหน้าขึ้นไปเห็นทุกคน) · ฐานข้อมูลตรวจซ้ำใน loading_ranking
};

export const NAV_GROUPS: { id: "mine" | "staff" | "pull" | "manage"; title: string; items: NavItem[] }[] = [
  {
    id: "mine",
    title: "ของฉัน",
    items: [
      { key: "home", href: "/", label: "หน้าหลัก", desc: "ภาพรวมของฉัน", icon: "home" },
      { key: "attendance", href: "/attendance", label: "ลงเวลา", desc: "กดเข้า-ออกงาน ดูเวลาย้อนหลัง ขอแก้เวลา", icon: "pin", timekeeping: true },
      { key: "attendance-fix", href: "/attendance/fix", label: "ขอแก้เวลา", desc: "ลืมกดเข้า-ออกงาน หรือ GPS ใช้ไม่ได้ ส่งให้หัวหน้าอนุมัติ", icon: "clock", timekeeping: true, activeAs: "attendance" },
      { key: "leave", href: "/leave", label: "ลางาน", desc: "ยื่นใบลา ดูวันลาคงเหลือ", icon: "leave", timekeeping: true },
      { key: "my-shifts", href: "/my-shifts", label: "ตารางกะของฉัน", desc: "กะของฉันรายเดือน", icon: "calendar", short: "กะของฉัน", timekeeping: true },
      { key: "my-position", href: "/my-position", label: "ตำแหน่งงานวันนี้", desc: "ตำแหน่งที่หัวหน้าจัดให้ และเวลาพัก", icon: "grid", short: "ตำแหน่ง", timekeeping: true, module: "pull" },
      { key: "mistakes", href: "/mistakes", label: "การทำงานผิดพลาด", desc: "รายการของฉัน และอันดับของแต่ละตำแหน่ง", icon: "alert", short: "ผิดพลาด", module: "pull" },
      { key: "loading-scores", href: "/loading-scores", label: "คะแนนทีมโหลด", desc: "คะแนนการโหลดของฉัน และอันดับเทียบกับเพื่อน", icon: "truck", short: "คะแนนโหลด", module: "pull", loadingTeam: true },
      { key: "rt-performance", href: "/rt-performance", label: "ผลงานรถยก RT", desc: "อันดับ คะแนน ความเร็ว และลงเวลางานนอก", icon: "forklift", short: "ผลงาน RT", module: "pull", rtTeam: true },
      { key: "notifications", href: "/notifications", label: "แจ้งเตือน", desc: "ใบลา คำขอแก้เวลา ตารางกะ ลืมลงเวลา", icon: "bell" },
      { key: "profile", href: "/profile", label: "ข้อมูลของฉัน", desc: "ข้อมูลส่วนตัวและรหัสผ่าน", icon: "user" },
    ],
  },
  {
    id: "staff",
    title: "พนักงาน",
    items: [
      { key: "employees", href: "/employees", label: "ทะเบียนพนักงาน", desc: "ข้อมูล ทักษะ ลาออก นำเข้า Excel", icon: "users", minRole: "supervisor", hrToo: true, short: "พนักงาน" },
      { key: "mou-docs", module: "pull", href: "/mou-docs", label: "เอกสาร MOU", desc: "วันหมดอายุ Passport VISA Work permit และรายงานตัว 90 วัน", icon: "clipboard", minRole: "supervisor", hrToo: true, short: "เอกสาร MOU" },
      { key: "warnings", module: "pull", href: "/warnings", label: "สรุปใบเตือน", desc: "คลังไหน ใครได้ใบเตือนเรื่องอะไร กี่ใบ", icon: "alert", minRole: "super_admin", hrToo: true, short: "ใบเตือน" },
      { key: "shifts", href: "/shifts", label: "ตารางกะ", desc: "วางกะ ประกาศ นำเข้า/ส่งออก", icon: "calendar", minRole: "supervisor" },
      { key: "shifts-leads", href: "/shifts/leads", label: "ตารางกะหัวหน้าคลัง", desc: "แยกจากตารางกะปกติ แก้ได้เฉพาะผู้จัดการ", icon: "calendar", minRole: "supervisor" },
      { key: "team-attendance", href: "/attendance/team", label: "ติดตามการเข้างาน", desc: "มา/สาย/ขาด รายวัน สรุปรายเดือน อนุมัติแก้เวลา", icon: "clock", minRole: "supervisor", short: "การเข้างาน" },
      { key: "leave-approvals", href: "/leave/approvals", label: "อนุมัติใบลา", desc: "อนุมัติ/ตีกลับ ยื่นใบลาแทนพนักงาน", icon: "check", minRole: "supervisor", short: "อนุมัติลา" },
      { key: "ot", href: "/ot", label: "OT", desc: "OT จากเวลาจริง อนุมัติ/ไม่อนุมัติ", icon: "ot", minRole: "supervisor" },
      { key: "reports", href: "/reports", label: "รายงาน", desc: "ภาพรวม OT เบี้ยขยัน ค่าเดินทาง การลา พิมพ์ A4", icon: "chart", minRole: "supervisor" },
      { key: "organization", href: "/organization", label: "ผังองค์กร", desc: "อัตรากำลังเทียบคนจริง", icon: "grid", minRole: "supervisor" },
    ],
  },
  {
    id: "pull",
    title: "Pull Operation",
    items: [
      { key: "pull-board", module: "pull", href: "/pull", label: "สรุปกำลังพล & ดึงคน", desc: "ต้องการ / จองแล้ว / ขาด ต่อตำแหน่ง แล้วดึงคนจากคลังกลาง", icon: "users", minRole: "supervisor" },
      { key: "pull-workload", module: "pull", href: "/pull/workload", label: "กรอกปริมาณงาน", desc: "ยอดงานคาดการณ์ต่อวัน/กะ เห็นคนที่ต้องการทันที", icon: "leave", minRole: "supervisor" },
      { key: "pull-requirements", module: "pull", href: "/pull/requirements", label: "ผลคำนวณกำลังคน", desc: "สูตรและตัวเลขรายทักษะ ตรวจสอบย้อนกลับได้", icon: "chart", minRole: "supervisor" },
      { key: "pull-layout", module: "pull", href: "/pull/layout", label: "ผังตำแหน่งพนักงาน", desc: "ใครอยู่ตำแหน่งไหน เวลาพัก ใช้ประชุมก่อนเริ่มงาน", icon: "grid", minRole: "supervisor" },
      { key: "pull-ranking", module: "pull", href: "/pull/ranking", label: "ลำดับทักษะพนักงาน", desc: "ในแต่ละตำแหน่ง ใครมีทักษะมากที่สุด แต่ละทักษะมีกี่คน", icon: "chart", minRole: "supervisor" },
      { key: "pull-stats", module: "pull", href: "/pull/stats", label: "สถิติจองคน & คนเหลือ", desc: "ย้อนหลังแต่ละตำแหน่ง จองเท่าไหร่ เหลือเท่าไหร่ ใช้ตัดสินลด/เพิ่มคน", icon: "chart", minRole: "supervisor" },
      { key: "pull-dashboard", module: "pull", href: "/pull/dashboard", label: "Dashboard ผู้บริหาร", desc: "ความต้องการเทียบจองแล้ว ทุกคลัง แนวโน้ม 7 วัน", icon: "chart", minRole: "supervisor" },
      { key: "pull-settings", module: "pull", href: "/pull/settings", label: "ตั้งค่า Pull", desc: "ทักษะที่ดึงได้ Productivity ประเภทงาน ชั่วโมงต่อกะ", icon: "link", minRole: "admin" },
    ],
  },
  {
    id: "manage",
    title: "จัดการ",
    items: [
      { key: "users", href: "/users", label: "ผู้ใช้และสิทธิ์", desc: "บทบาท คลัง และรีเซ็ตรหัสผ่าน", icon: "key", minRole: "supervisor" },
      { key: "warehouses", href: "/warehouses", label: "คลัง", desc: "รายชื่อคลังและพิกัด", icon: "warehouse", minRole: "supervisor" },
      { key: "announcements", href: "/announcements", label: "ประชาสัมพันธ์", desc: "ป๊อปอัปภาพประกาศเมื่อเปิดแอป ตั้งช่วงวันที่ได้", icon: "bulb", minRole: "supervisor" },
      { key: "holidays", href: "/holidays", label: "วันหยุดประจำปี", desc: "วันหยุดตามประกาศบริษัท แสดงในตารางกะ คิด OT ให้เอง", icon: "calendar", minRole: "supervisor" },
      { key: "settings", href: "/settings", label: "ตั้งค่าตัวเลือก", desc: "ตำแหน่ง รหัสกะ ประเภทลา", icon: "gear", minRole: "supervisor" },
      { key: "audit", href: "/audit", label: "ประวัติการใช้งาน", desc: "ใครทำอะไร เมื่อไร", icon: "clock", minRole: "supervisor" },
    ],
  },
];

/** พนักงานคนนี้เห็นเมนูคะแนนทีมโหลดไหม: มีคะแนนแล้ว หรือเป็น Team Load ของคลัง 5 (คลังอื่นรอมีคะแนนก่อน เมนูจะขึ้นเอง) */
export const seesLoadingScores = (position: string | null | undefined, warehouseCode: string | null | undefined, hasScore: boolean) =>
  hasScore || (position?.trim() === "Team Load" && warehouseCode === "WH5");

/** พนักงานคนนี้เห็นเมนูผลงานไหม: รถยก RT และพนักงานจัดงาน OP ของคลัง 5 และ 32 */
export const seesRtPerformance = (position: string | null | undefined, warehouseCode: string | null | undefined) =>
  ["RT", "OP"].includes(position?.trim() ?? "") && (warehouseCode === "WH5" || warehouseCode === "WH32");

/** สิทธิ์ HR (null = ไม่ใช่ HR) · office = บัญชี HR โดยเฉพาะ ไม่ลงเวลา ไม่อยู่ในตารางกะ */
export type HrAccess = { office: boolean } | null;

export function navFor(role: AppRole, modules: readonly UnitModule[], loadingTeam = false, rtTeam = false, hr: HrAccess = null) {
  return NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(
      (i) =>
        (!i.minRole || ROLE_RANK[role] >= ROLE_RANK[i.minRole] || (!!i.hrToo && !!hr)) &&
        (!i.onlyRole || i.onlyRole === role) &&
        !(i.timekeeping && (noTimekeeping(role) || hr?.office)) &&
        (!i.module || modules.includes(i.module)) &&
        (!i.loadingTeam || ROLE_RANK[role] >= 2 || loadingTeam) &&
        (!i.rtTeam || ROLE_RANK[role] >= 2 || rtTeam),
    ),
  })).filter((g) => g.items.length);
}

// ปุ่มบนแถบล่างของมือถือ (ที่เหลืออยู่ในปุ่ม "เมนู")
export function bottomKeys(role: AppRole, hr: HrAccess = null): string[] {
  if (hr?.office && ROLE_RANK[role] < 2) return ["home", "employees", "mou-docs", "warnings"];
  if (noTimekeeping(role)) return ["home", "shifts", "team-attendance", "leave-approvals"];
  return ROLE_RANK[role] >= 2 ? ["home", "attendance", "shifts", "team-attendance"] : ["home", "attendance", "leave", "my-shifts"];
}

export function activeKey(pathname: string): string | null {
  if (pathname === "/") return "home";
  // เลือกเมนูที่ตรงยาวที่สุด (/attendance/team ไม่ใช่ /attendance)
  let best: NavItem | null = null;
  for (const g of NAV_GROUPS)
    for (const i of g.items)
      if (i.href !== "/" && (pathname === i.href || pathname.startsWith(i.href + "/")) && (!best || i.href.length > best.href.length)) best = i;
  return best ? (best.activeAs ?? best.key) : null;
}
