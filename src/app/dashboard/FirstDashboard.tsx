"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { useDashCards } from "@/components/dash/DashKit";
import { Empty, Loading } from "@/components/ui";
import { useI18n } from "@/i18n";

export function FirstDashboard() {
  const { t } = useI18n();
  const router = useRouter();
  const first = useDashCards()[0]?.href;
  useEffect(() => {
    if (first) router.replace(first);
  }, [first, router]);
  return (
    <AppShell title={t("nav.dashboards")} minRole="supervisor" back="/">
      {first ? <Loading /> : <Empty>{t("hub.empty")}</Empty>}
    </AppShell>
  );
}
