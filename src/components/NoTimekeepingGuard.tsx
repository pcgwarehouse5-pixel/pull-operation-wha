"use client";

// ผู้จัดการฝ่ายขึ้นไป และบัญชี HR โดยเฉพาะ ไม่ลงเวลา ไม่อยู่ในตารางกะ ไม่ใช้ระบบลา: เปิดหน้าลงเวลา/ลา/กะของฉัน จะเห็นคำอธิบายแทน
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Empty } from "@/components/ui";
import { useI18n } from "@/i18n";

export function NoTimekeepingGuard({ children }: { children: ReactNode }) {
  const { timekeeping } = useApp();
  const { t } = useI18n();
  if (timekeeping) return <>{children}</>;
  return (
    <AppShell title={t("guard.title")}>
      <Empty>{t("guard.notice")}</Empty>
    </AppShell>
  );
}
