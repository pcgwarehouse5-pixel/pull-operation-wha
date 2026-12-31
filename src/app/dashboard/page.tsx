import { FirstDashboard } from "./FirstDashboard";

// หน้านี้ต้องรอเช็กการล็อกอินก่อนแสดงผล จึงไม่ใช่หน้าที่ "แสดงได้ทันที"
export const instant = false;

// ลิงก์ /dashboard: เปิด Dashboard ใบแรกที่คนนี้มีสิทธิ์ (รายการอยู่ที่ src/lib/nav.ts)
export default function Page() {
  return <FirstDashboard />;
}
