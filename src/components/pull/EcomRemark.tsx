"use client";

// Remark "แผน ECOM": หัวหน้ามอบหมายงาน ECOM ให้คนนี้ไว้ในตารางกะ (เตือนคนที่จะจอง ไม่กันการจอง)
import { ECOM_COLOR } from "@/lib/shift-ecom";

export const ECOM_REMARK = "แผน ECOM";

export function EcomRemark({ task }: { task: string | undefined }) {
  if (!task) return null;
  return (
    <span className="inline-block rounded-md px-2 py-0.5 text-[13px] leading-snug font-bold whitespace-nowrap" style={{ background: ECOM_COLOR.bg, color: ECOM_COLOR.text }} title={task}>
      {ECOM_REMARK}
    </span>
  );
}
