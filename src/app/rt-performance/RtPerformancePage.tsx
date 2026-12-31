"use client";

// ผลงานรถยก RT และพนักงานจัดงาน OP: Dashboard หน้าเดียว (พนักงานเห็นทีมตัวเอง · หัวหน้าคลังขึ้นไปเลือกทีมได้) และลงเวลางานนอก
// คะแนนคำนวณที่แอป Warehouse Ops ที่เดียว หน้านี้ถามสด ๆ ทุกครั้ง
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { PageHelper } from "@/components/Puinun";
import { MyResults } from "@/components/rt/MyResults";
import { HowScored, RtDashboard } from "@/components/rt/RtDashboard";
import { RtOffForm } from "@/components/rt/RtOffForm";
import { Icon } from "@/components/Icon";
import { Alert, Button, Loading } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import type { RtTeamKey, RtView } from "@/lib/rt-performance";
import { api, errText } from "@/lib/supabase";

export default function RtPerformancePage() {
  const { demo, viewAs, profile } = useApp();
  const { t } = useI18n();
  const [tab, setTab] = useState<"board" | "off">("board");
  const [anchor, setAnchor] = useState<string | null>(null);
  const [team, setTeam] = useState<RtTeamKey | null>(null); // หัวหน้าเลือกเอง · null = ให้ Warehouse Ops ใช้ทีมของคนที่เปิด
  const [data, setData] = useState<RtView | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    if (viewAs) return;
    setBusy(true);
    try {
      setData(demo ? (demo.previewRtPerformance(profile.role, team) as RtView) : await api<RtView>("/api/rt-performance", "POST", { action: "view", anchor, team }));
      setErr("");
    } catch (e) {
      setErr(localizeError(errText(e), t));
    } finally {
      setBusy(false);
    }
  }, [anchor, demo, profile.role, t, team, viewAs]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลเมื่อเปิดหน้าหรือเปลี่ยนช่วง
    void load();
  }, [load]);

  const mine = !!data?.isRt && tab === "board"; // พนักงานเห็นหน้า "ผลงานของฉัน" ที่มีหัวและปุ่มสลับภาษาในตัว
  const shown = data?.team ?? "rt";
  const title = t(!data ? "nav.rt-performance" : shown === "op" ? "rt.title.op" : "rt.title.rt");
  return (
    <AppShell title={mine ? t("app.name") : title} ownLang={mine}>
      {!mine && <PageHelper pose={tab === "off" ? "paper" : "team"} title={title}>{t(tab === "off" ? "rt.offHelper" : "rt.helper")}</PageHelper>}
      {viewAs ? (
        <Alert tone="warning">{t("rt.viewAs")}</Alert>
      ) : (
        <>
          {data?.boss && (
            <div className="mb-4 grid grid-cols-2 rounded-2xl bg-white p-1 ring-1 ring-line sm:max-w-md" role="group" aria-label={t("rt.teamPick")}>
              {(["rt", "op"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={shown === k} disabled={busy} onClick={() => (setTab("board"), setTeam(k))} className={`min-h-12 rounded-xl px-3 text-[16px] font-semibold ${shown === k ? "bg-brand text-white" : "text-muted"}`}>
                  {t(k === "op" ? "rt.pickOp" : "rt.pickRt")}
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
          {!data ? (
            !err && <Loading />
          ) : tab === "off" && data.isRt ? (
            <>
              <Button variant="secondary" className="mb-4" onClick={() => (setTab("board"), window.scrollTo({ top: 0 }))}><Icon name="back" size={18} />{t("rt.mb.backBoard")}</Button>
              <RtOffForm data={data} reload={load} />
            </>
          ) : (
            <>
              {mine && (
                <div className="-mx-3 -mt-4 sm:-mx-4 lg:mx-0 lg:mt-0">
                  <MyResults data={data} busy={busy} onAnchor={setAnchor} onOff={() => (setTab("off"), window.scrollTo({ top: 0 }))} />
                  <div className="mx-auto mt-4 max-w-[820px] px-3 lg:px-0"><HowScored data={data} /></div>
                </div>
              )}
              {data.boss && <RtDashboard data={data} busy={busy} onAnchor={setAnchor} />}
            </>
          )}
        </>
      )}
    </AppShell>
  );
}
