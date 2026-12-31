// รายการเมนูทั้งแอป (ใช้ร่วมกันทั้งแถบซ้ายบนจอคอม แถบล่างบนมือถือ หน้ารวมเมนู และการ์ดในหน้า Dashboard / รายงาน)
import type { IconName } from "@/components/Icon";
import { ROLE_RANK, noTimekeeping, type AppRole, type UnitModule } from "./types.ts";

/** เมนูที่รวมหลายหน้าไว้ด้วยกันตามหมายเลข: Dashboard = แถบหมายเลขในหน้า · รายงาน = หน้ารวมการ์ด */
export type HubId = "dashboards" | "reports";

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
  staffOnly?: boolean; // เฉพาะพนักงานทั่วไป (หัวหน้าขึ้นไปเปิดจากการ์ดในหน้า Dashboard แทน)
  hub?: HubId; // เมนูที่เปิดหน้ารวมการ์ด: ขึ้นเมื่อมีการ์ดให้ดูอย่างน้อย 1 ใบ
  loadingTeam?: boolean; // พนักงานทั่วไปเห็นตาม seesLoadingScores (หัวหน้าขึ้นไปเห็นทุกคน) · ฐานข้อมูลตรวจซ้ำใน loading_ranking
};

/** การ์ดในหน้ารวม · no = หมายเลขคงที่ ทุกคนเห็นเลขเดียวกัน (ไม่เรียงใหม่ตามสิทธิ์ และห้ามสลับเลขเดิม) */
export type HubCard = NavItem & { no: number };

export const DASHBOARD_CARDS: HubCard[] = [
  { no: 1, key: "overview", href: "/dashboard/overview", label: "ภาพรวมการเข้างานและ OT", desc: "วันนี้ใครมา สาย ขาด ลา และ OT ตั้งแต่ต้นเดือน แยกรายคลัง", icon: "users", minRole: "supervisor" },
  { no: 2, key: "pull-dashboard", module: "pull", href: "/pull/dashboard", label: "Dashboard ผู้บริหาร", desc: "ความต้องการเทียบจองแล้ว ทุกคลัง แนวโน้ม 7 วัน", icon: "chart", minRole: "supervisor" },
  { no: 3, key: "pull-stats", module: "pull", href: "/pull/stats", label: "สถิติจองคน & คนเหลือ", desc: "ย้อนหลังแต่ละตำแหน่ง จองเท่าไหร่ เหลือเท่าไหร่ ใช้ตัดสินลด/เพิ่มคน", icon: "chart", minRole: "supervisor" },
  { no: 4, key: "pull-ranking", module: "pull", href: "/pull/ranking", label: "ลำดับทักษะพนักงาน", desc: "ในแต่ละตำแหน่ง ใครมีทักษะมากที่สุด แต่ละทักษะมีกี่คน", icon: "chart", minRole: "supervisor" },
  { no: 5, key: "loading-scores", href: "/loading-scores", label: "คะแนนทีมโหลด", desc: "คะแนนการโหลดของฉัน และอันดับเทียบกับเพื่อน", icon: "truck", short: "คะแนนโหลด", module: "pull", loadingTeam: true },
  { no: 6, key: "rt-performance", href: "/rt-performance", label: "ผลงาน RT · OP", desc: "อันดับ คะแนน ความเร็ว และลงเวลางานนอก", icon: "forklift", short: "ผลงาน", module: "pull", rtTeam: true },
  { no: 7, key: "ot-dashboard", href: "/dashboard/ot", label: "บริหารจัดการ OT", desc: "คลังไหน ตำแหน่งไหน ใครใช้ OT มาก และใครเกินเกณฑ์ต่อสัปดาห์", icon: "ot", minRole: "supervisor" },
];

export const REPORT_CARDS: HubCard[] = [
  { no: 1, key: "report-ot", href: "/reports/ot", label: "สรุป OT", desc: "ชั่วโมง OT ที่อนุมัติแล้ว รายคน พิมพ์ใบ OT", icon: "ot", minRole: "supervisor" },
  { no: 2, key: "report-diligence", href: "/reports/diligence", label: "เบี้ยขยัน", desc: "ใครได้เบี้ยขยันเท่าไร ตามรอบเงินเดือน", icon: "check", minRole: "supervisor" },
  { no: 3, key: "report-travel", href: "/reports/travel", label: "ค่าเดินทาง", desc: "จำนวนวันและยอดค่าเดินทางรายคน", icon: "truck", minRole: "supervisor" },
  { no: 4, key: "report-leave", href: "/reports/leave", label: "สรุปการลา", desc: "วันลาแต่ละประเภท รายคน", icon: "leave", minRole: "supervisor" },
  { no: 5, key: "report-timesheet", href: "/reports/timesheet", label: "ใบลงเวลา", desc: "พิมพ์ฟอร์มบริษัท MOU ครึ่งเดือน / คนไทยเต็มเดือน", icon: "clock", minRole: "supervisor" },
  { no: 6, key: "warnings", module: "pull", href: "/warnings", label: "สรุปใบเตือน", desc: "คลังไหน ใครได้ใบเตือนเรื่องอะไร กี่ใบ", icon: "alert", minRole: "super_admin", hrToo: true, short: "ใบเตือน" },
  { no: 7, key: "report-leave-form", href: "/reports/leave-form", label: "แบบฟอร์มลางาน", desc: "แบบฟอร์มของหน้าร้าน รายคนทั้งปี", icon: "clipboard", minRole: "supervisor", module: "shop_forms" },
  { no: 8, key: "report-shift-plan", href: "/reports/shift-plan", label: "ใบแจ้งตารางกะ", desc: "ใบแจ้งตารางการปฏิบัติงานของหน้าร้าน", icon: "calendar", minRole: "supervisor", module: "shop_forms" },
];

const HUB_CARDS: Record<HubId, HubCard[]> = { dashboards: DASHBOARD_CARDS, reports: REPORT_CARDS };

// กลุ่ม top อยู่บนสุดเสมอ ไม่พับ · กลุ่ม pull เรียงตามขั้นตอนทำงานจริง
export const NAV_GROUPS: { id: "top" | "mine" | "time" | "staff" | "pull" | "manage"; title: string; items: NavItem[] }[] = [
  {
    id: "top",
    title: "เมนูหลัก",
    items: [
      { key: "home", href: "/", label: "หน้าหลัก", desc: "ภาพรวมของฉัน", icon: "home" },
      { key: "dashboards", href: "/dashboard", label: "Dashboard", desc: "ดูภาพรวมและอันดับ สลับตามหมายเลข", icon: "chart", minRole: "supervisor", hub: "dashboards" },
      { key: "reports", href: "/reports", label: "รายงาน", desc: "เลือกรายงานที่ต้องการ ดู พิมพ์ ส่งออก", icon: "clipboard", hub: "reports" },
    ],
  },
  {
    id: "mine",
    title: "ของฉัน",
    items: [
      { key: "attendance", href: "/attendance", label: "ลงเวลา", desc: "กดเข้า-ออกงาน ดูเวลาย้อนหลัง ขอแก้เวลา", icon: "pin", timekeeping: true },
      { key: "attendance-fix", href: "/attendance/fix", label: "ขอแก้เวลา", desc: "ลืมกดเข้า-ออกงาน หรือ GPS ใช้ไม่ได้ ส่งให้หัวหน้าอนุมัติ", icon: "clock", timekeeping: true, activeAs: "attendance" },
      { key: "leave", href: "/leave", label: "ลางาน", desc: "ยื่นใบลา ดูวันลาคงเหลือ", icon: "leave", timekeeping: true },
      { key: "my-shifts", href: "/my-shifts", label: "ตารางกะของฉัน", desc: "กะของฉันรายเดือน", icon: "calendar", short: "กะของฉัน", timekeeping: true },
      { key: "my-position", href: "/my-position", label: "ตำแหน่งงานวันนี้", desc: "ตำแหน่งที่หัวหน้าจัดให้ และเวลาพัก", icon: "grid", short: "ตำแหน่ง", timekeeping: true, module: "pull" },
      { key: "mistakes", href: "/mistakes", label: "การทำงานผิดพลาด", desc: "รายการของฉัน และอันดับของแต่ละตำแหน่ง", icon: "alert", short: "ผิดพลาด", module: "pull" },
      { key: "loading-scores", href: "/loading-scores", label: "คะแนนทีมโหลด", desc: "คะแนนการโหลดของฉัน และอันดับเทียบกับเพื่อน", icon: "truck", short: "คะแนนโหลด", module: "pull", loadingTeam: true, staffOnly: true },
      { key: "rt-performance", href: "/rt-performance", label: "ผลงาน RT · OP", desc: "อันดับ คะแนน ความเร็ว และลงเวลางานนอก", icon: "forklift", short: "ผลงาน", module: "pull", rtTeam: true, staffOnly: true },
      { key: "notifications", href: "/notifications", label: "แจ้งเตือน", desc: "ใบลา คำขอแก้เวลา ตารางกะ ลืมลงเวลา", icon: "bell" },
      { key: "profile", href: "/profile", label: "ข้อมูลของฉัน", desc: "ข้อมูลส่วนตัวและรหัสผ่าน", icon: "user" },
    ],
  },
  {
    id: "time",
    title: "กะและเวลางาน",
    items: [
      { key: "shifts", href: "/shifts", label: "ตารางกะ", desc: "วางกะ ประกาศ นำเข้า/ส่งออก", icon: "calendar", minRole: "supervisor" },
      { key: "shifts-leads", href: "/shifts/leads", label: "ตารางกะหัวหน้าคลัง", desc: "แยกจากตารางกะปกติ แก้ได้เฉพาะผู้จัดการ", icon: "calendar", minRole: "supervisor" },
      { key: "team-attendance", href: "/attendance/team", label: "ติดตามการเข้างาน", desc: "มา/สาย/ขาด รายวัน สรุปรายเดือน อนุมัติแก้เวลา", icon: "clock", minRole: "supervisor", short: "การเข้างาน" },
      { key: "leave-approvals", href: "/leave/approvals", label: "อนุมัติใบลา", desc: "อนุมัติ/ตีกลับ ยื่นใบลาแทนพนักงาน", icon: "check", minRole: "supervisor", short: "อนุมัติลา" },
      { key: "ot", href: "/ot", label: "OT", desc: "OT จากเวลาจริง อนุมัติ/ไม่อนุมัติ", icon: "ot", minRole: "supervisor" },
    ],
  },
  {
    id: "staff",
    title: "พนักงาน",
    items: [
      { key: "employees", href: "/employees", label: "ทะเบียนพนักงาน", desc: "ข้อมูล ทักษะ ลาออก นำเข้า Excel", icon: "users", minRole: "supervisor", hrToo: true, short: "พนักงาน" },
      { key: "mou-docs", module: "pull", href: "/mou-docs", label: "เอกสาร MOU", desc: "วันหมดอายุ Passport VISA Work permit และรายงานตัว 90 วัน", icon: "clipboard", minRole: "supervisor", hrToo: true, short: "เอกสาร MOU" },
      { key: "organization", href: "/organization", label: "ผังองค์กร", desc: "อัตรากำลังเทียบคนจริง", icon: "grid", minRole: "supervisor" },
    ],
  },
  {
    id: "pull",
    title: "Pull Operation",
    items: [
      { key: "pull-workload", module: "pull", href: "/pull/workload", label: "กรอกปริมาณงาน", desc: "ยอดงานคาดการณ์ต่อวัน/กะ เห็นคนที่ต้องการทันที", icon: "leave", minRole: "supervisor" },
      { key: "pull-requirements", module: "pull", href: "/pull/requirements", label: "ผลคำนวณกำลังคน", desc: "สูตรและตัวเลขรายทักษะ ตรวจสอบย้อนกลับได้", icon: "chart", minRole: "supervisor" },
      { key: "pull-board", module: "pull", href: "/pull", label: "สรุปกำลังพล & ดึงคน", desc: "ต้องการ / จองแล้ว / ขาด ต่อตำแหน่ง แล้วดึงคนจากคลังกลาง", icon: "users", minRole: "supervisor" },
      { key: "pull-layout", module: "pull", href: "/pull/layout", label: "ผังตำแหน่งพนักงาน", desc: "ใครอยู่ตำแหน่งไหน เวลาพัก ใช้ประชุมก่อนเริ่มงาน", icon: "grid", minRole: "supervisor" },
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

type Who = [role: AppRole, modules: readonly UnitModule[], loadingTeam?: boolean, rtTeam?: boolean, hr?: HrAccess];

// กฎเดียวกันทั้งเมนูและการ์ด: คนที่ไม่มีสิทธิ์เปิดหน้า ต้องไม่เห็นทั้งสองที่
function sees(i: NavItem, ...[role, modules, loadingTeam = false, rtTeam = false, hr = null]: Who): boolean {
  const rank = ROLE_RANK[role];
  return (
    (!i.minRole || rank >= ROLE_RANK[i.minRole] || (!!i.hrToo && !!hr)) &&
    (!i.onlyRole || i.onlyRole === role) &&
    !(i.staffOnly && rank >= 2) &&
    !(i.timekeeping && (noTimekeeping(role) || hr?.office)) &&
    (!i.module || modules.includes(i.module)) &&
    (!i.loadingTeam || rank >= 2 || loadingTeam) &&
    (!i.rtTeam || rank >= 2 || rtTeam)
  );
}

/** การ์ดที่คนนี้เห็นในหน้ารวม Dashboard / รายงาน */
export const cardsFor = (hub: HubId, ...who: Who): HubCard[] => HUB_CARDS[hub].filter((c) => sees(c, ...who));

export function navFor(...who: Who) {
  return NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.flatMap((i) => {
      if (!sees(i, ...who)) return [];
      if (!i.hub) return [i];
      // ไม่มีการ์ด = ไม่ขึ้นเมนู · Dashboard เปิดใบแรกเลย (สลับใบอื่นที่แถบหมายเลขในหน้า) · รายงานเปิดหน้ารวมการ์ด ยกเว้นมีใบเดียวเปิดหน้านั้นเลย
      const cards = cardsFor(i.hub, ...who);
      return cards.length === 0 ? [] : [cards.length === 1 || i.hub === "dashboards" ? { ...i, href: cards[0].href } : i];
    }),
  })).filter((g) => g.items.length);
}

// ปุ่มบนแถบล่างของมือถือ (ที่เหลืออยู่ในปุ่ม "เมนู")
export function bottomKeys(role: AppRole, hr: HrAccess = null): string[] {
  if (hr?.office && ROLE_RANK[role] < 2) return ["home", "employees", "mou-docs", "reports"];
  if (noTimekeeping(role)) return ["home", "shifts", "team-attendance", "leave-approvals"];
  return ROLE_RANK[role] >= 2 ? ["home", "attendance", "shifts", "team-attendance"] : ["home", "attendance", "leave", "my-shifts"];
}

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");

/** เมนูที่ต้องไฮไลต์ · groups = เมนูที่คนนี้เห็น (จาก navFor) · หน้าที่เปิดจากการ์ดจะไฮไลต์เมนูหน้ารวมของมัน */
export function activeKey(pathname: string, groups: { items: NavItem[] }[]): string | null {
  if (pathname === "/") return "home";
  const shown = new Set(groups.flatMap((g) => g.items.map((i) => i.key)));
  const menus = NAV_GROUPS.flatMap((g) => g.items).filter((i) => !i.staffOnly || shown.has(i.key));
  const cards = (["dashboards", "reports"] as const).flatMap((hub) => HUB_CARDS[hub].filter((c) => !shown.has(c.key)).map((c) => ({ href: c.href, key: hub as string })));
  const pages = [...menus.map((i) => ({ href: i.href, key: i.activeAs ?? i.key })), ...cards].filter((p) => p.href !== "/" && under(pathname, p.href));
  // เลือกหน้าที่ตรงยาวที่สุด (/attendance/team ไม่ใช่ /attendance)
  return pages.sort((a, b) => b.href.length - a.href.length)[0]?.key ?? null;
}

/** ปุ่มย้อนกลับ: รายงานที่เปิดจากการ์ด กลับไปหน้ารวม · หน้าอื่น (รวม Dashboard ที่สลับกันด้วยแถบหมายเลข) กลับหน้าหลัก */
export function backHref(pathname: string, groups: { items: NavItem[] }[]): string {
  const key = activeKey(pathname, groups);
  const hub = groups.flatMap((g) => g.items).find((i) => i.key === key && i.hub === "reports");
  return hub && hub.href !== pathname ? hub.href : "/";
}
