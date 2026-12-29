// ชนิดเอกสารพนักงาน MOU (แยกไฟล์ไว้ให้ตัวอ่าน Excel ใช้ได้โดยไม่ต้องโหลดตัวเชื่อมฐานข้อมูล)
export type DocType = "passport" | "visa" | "work_permit" | "report90";
export const DOC_TYPES: DocType[] = ["passport", "visa", "work_permit", "report90"];
export const DOC_NAME: Record<DocType, string> = { passport: "Passport", visa: "VISA", work_permit: "Work permit", report90: "รายงานตัว 90 วัน" };
export type Reply = "renewed" | "ask_hr";

/** left = เหลืออีกกี่วัน (ติดลบ = หมดแล้ว) · due = ถึงช่วงเตือนแล้ว */
export type MouDoc = { type: DocType; expires_on: string; left: number; due: boolean; reply: Reply | null; replied_at: string | null };
export type MouPerson = {
  user_id: string; employee_code: string; first_name_th: string; last_name_th: string | null; nickname: string | null;
  position: string | null; warehouse_id: string | null; docs: MouDoc[];
};

export const docOf = (p: Pick<MouPerson, "docs">, t: DocType) => p.docs.find((d) => d.type === t) ?? null;
