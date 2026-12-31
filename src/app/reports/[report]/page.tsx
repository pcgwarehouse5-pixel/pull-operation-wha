import { HubPage } from "@/components/HubPage";
import ReportsPage from "../ReportsPage";
import { REPORT_IDS } from "../report-ids";

// หน้านี้ต้องรอเช็กการล็อกอินก่อนแสดงผล จึงไม่ใช่หน้าที่ "แสดงได้ทันที"
export const instant = false;

export default async function Page({ params }: PageProps<"/reports/[report]">) {
  const { report } = await params;
  const id = REPORT_IDS.find((r) => r === report);
  return id ? <ReportsPage report={id} /> : <HubPage hub="reports" />; // ลิงก์ผิด: ให้เลือกจากหน้ารวม
}
