// ลิงก์ของแต่ละรายงาน (/reports/ot) · ใช้ทั้งฝั่งเซิร์ฟเวอร์และหน้าเว็บ · การ์ดอยู่ที่ src/lib/nav.ts
export const REPORT_IDS = ["ot", "diligence", "travel", "leave", "timesheet", "leave-form", "shift-plan"] as const;
export type ReportId = (typeof REPORT_IDS)[number];
