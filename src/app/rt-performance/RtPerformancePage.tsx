"use client";

// ผลงานรถยก RT: Dashboard หน้าเดียว (พนักงาน + หัวหน้าคลังขึ้นไป) และลงเวลางานนอกของพนักงาน RT
// คะแนนคำนวณที่แอป Warehouse Ops ที่เดียว หน้านี้ถามสด ๆ ทุกครั้ง
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { PageHelper } from "@/components/Puinun";
import { RtDashboard } from "@/components/rt/RtDashboard";
import { RtOffForm } from "@/components/rt/RtOffForm";
import { Alert, Button, Loading } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import type { RtView } from "@/lib/rt-performance";
import { api, errText } from "@/lib/supabase";

export default function RtPerformancePage() {
  const { demo, viewAs, profile } = useApp();
  const { t } = useI18n();
  const [tab, setTab] = useState<"board" | "off">("board");
  const [anchor, setAnchor] = useState<string | null>(null);
  const [data, setData] = useState<RtView | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    if (viewAs) return;
    setBusy(true);
    try {
      setData(demo ? (demo.previewRtPerformance(profile.role) as RtView) : await api<RtView>("/api/rt-performance", "POST", { action: "view", anchor }));
      setErr("");
    } catch (e) {
      setErr(localizeError(errText(e), t));
    } finally {
      setBusy(false);
    }
  }, [anchor, demo, profile.role, t, viewAs]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลเมื่อเปิดหน้าหรือเปลี่ยนช่วง
    void load();
  }, [load]);

  const running = data?.logs.some((l) => !l.ended_at);
  return (
    <AppShell title={t("nav.rt-performance")}>
      <PageHelper pose={tab === "off" ? "paper" : "team"} title={t("nav.rt-performance")}>{t(tab === "off" ? "rt.offHelper" : "rt.helper")}</PageHelper>
      {viewAs ? (
        <Alert tone="warning">{t("rt.viewAs")}</Alert>
      ) : (
        <>
          {data?.isRt && (
            <div className="mb-4 grid grid-cols-2 rounded-2xl bg-white p-1 ring-1 ring-line sm:max-w-md" role="tablist">
              {(["board", "off"] as const).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-12 rounded-xl px-3 text-[16px] font-semibold ${tab === k ? "bg-brand text-white" : "text-muted"}`}>
                  {t(k === "board" ? "rt.tabBoard" : "rt.tabOff")}
                  {k === "off" && running && <span className="ml-1.5 inline-block h-2.5 w-2.5 rounded-full bg-warn" aria-label={t("rt.running")} />}
                </button>
              ))}
            </div>
          )}
          {err && (
            <div className="mb-3 space-y-2">
              <Alert tone="error">{err}</Alert>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => void load()}>{t("rt.retry")}</Button>
            </div>
          )}
          {!data ? !err && <Loading /> : tab === "off" && data.isRt ? <RtOffForm data={data} reload={load} /> : <RtDashboard data={data} busy={busy} onAnchor={setAnchor} />}
        </>
      )}
    </AppShell>
  );
}
