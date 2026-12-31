import { HubPage } from "@/components/HubPage";

// หน้านี้ต้องรอเช็กการล็อกอินก่อนแสดงผล จึงไม่ใช่หน้าที่ "แสดงได้ทันที"
export const instant = false;

// หน้ารวม Dashboard: การ์ดเรียงหมายเลข (รายการอยู่ที่ src/lib/nav.ts)
export default function Page() {
  return <HubPage hub="dashboards" />;
}
