import MouDocsPage from "./MouDocsPage";
import { ModuleGuard } from "@/components/ModuleGuard";

// หน้านี้ต้องรอเช็กการล็อกอินก่อนแสดงผล จึงไม่ใช่หน้าที่ "แสดงได้ทันที"
export const instant = false;

// ใช้โมดูล pull เป็นตัวบอกว่าเป็นหน่วยงานคลัง WHA (หน้าร้านไม่มีพนักงาน MOU)
export default function Page() {
  return (
    <ModuleGuard module="pull">
      <MouDocsPage />
    </ModuleGuard>
  );
}
