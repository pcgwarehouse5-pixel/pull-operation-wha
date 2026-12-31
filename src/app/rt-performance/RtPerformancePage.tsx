"use client";

// ผลงานรถยก RT และพนักงานจัดงาน OP: Dashboard หน้าเดียว (พนักงานเห็นทีมตัวเอง · หัวหน้าคลังขึ้นไปเลือกทีมได้) และลงเวลางานนอก
// คะแนนคำนวณที่แอป Warehouse Ops ที่เดียว หน้านี้ถามสด ๆ ทุกครั้ง
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { DashHero, HeroPills, HeroStepper, MainTile, MeterTile, NumTile, SplitTile, type Mood } from "@/components/dash/DashKit";
import { PageHelper } from "@/components/Puinun";
import { MyResults } from "@/components/rt/MyResults";
import { HowScored, RtDashboard, spanLabel, type Span } from "@/components/rt/RtDashboard";
import { RtOffForm } from "@/components/rt/RtOffForm";
import { Icon } from "@/components/Icon";
import { Alert, Button, Loading } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import { moveAnchor, n0, n1, type RtTeamKey, type RtView } from "@/lib/rt-performance";
import { api, errText } from "@/lib/supabase";
import { ROLE_RANK } from "@/lib/types";

const APPROVE_URL = "https://warehouse-ops-ashy.vercel.app/performance/approve"; // อนุมัติเวลางานนอกที่แอป Warehouse Ops

export default function RtPerformancePage() {
  const { demo, viewAs, profile } = useApp();
  const { t, fmt } = useI18n();
  const [span, setSpan] = useState<Span>("week");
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
  const b = data?.[span];
  const has = !!b?.hasData;
  const speed = data && b?.team.speed != null && data.speedTarget ? (b.team.speed / data.speedTarget) * 100 : null;
  const volume = b?.pointsTarget ? (b.team.avgVolume / b.pointsTarget) * 100 : null;
  const hit = [speed, volume].filter((p) => p !== null && Math.round(p) >= 100).length;
  const talk: { mood: Mood; say: string[] } =
    !data ? (err ? { mood: "worry", say: [t("dash.failed")] } : { mood: "ok", say: [t("dash.loading")] })
    : !has ? { mood: "ok", say: [t("rt.sayNoData")] }
    : {
        mood: hit === 2 ? "good" : hit ? "ok" : "worry",
        say: [t(hit === 2 ? "rt.sayBoth" : hit ? "rt.sayHalf" : "rt.sayNot"), ...(volume === null ? [] : [t("rt.sayVol", { n: Math.round(volume) })]), ...(speed === null ? [] : [t("rt.saySpeed", { n: Math.round(speed) })])],
      };
  const pallets = b?.team.pallets;
  const num = (v: number | undefined) => (has ? n0(v ?? 0) : "–");
  const jobs = shown === "op"
    ? [{ label: t("rt.k.case"), value: num(pallets?.case) }, { label: t("rt.k.drag"), value: num(pallets?.drag) }]
    : [{ label: t("rt.k.receive"), value: num(pallets?.receive) }, { label: t("rt.k.replen"), value: num(pallets?.replen) }, { label: t("rt.k.pick"), value: num(pallets?.pick) }];

  return (
    <AppShell title={mine ? t("app.name") : title} ownLang={mine}>
      {mine && !data.boss ? null : viewAs || tab === "off" || (!data && ROLE_RANK[profile.role] < 2) ? (
        <PageHelper pose={tab === "off" ? "paper" : "team"} title={title}>{t(tab === "off" ? "rt.offHelper" : "rt.helper")}</PageHelper>
      ) : (
        <DashHero
          cardKey="rt-performance"
          title={title}
          sub={t("rt.helper")}
          {...talk}
          alerts={data?.boss && data.pendingOff > 0 ? [{ icon: "clock", label: t("rt.pendingOff"), value: t("rt.items", { n: data.pendingOff }), href: APPROVE_URL }] : []}
          filters={
            data && b && (
              <>
                {data.boss && <HeroPills label={t("rt.teamPick")} value={shown} disabled={busy} onChange={setTeam} options={[{ key: "rt", label: t("rt.pickRt") }, { key: "op", label: t("rt.pickOp") }]} />}
                <HeroPills label={t("ls.span")} value={span} onChange={setSpan} options={[{ key: "week", label: t("rt.week") }, { key: "month", label: t("rt.month") }]} />
                <HeroStepper
                  text={spanLabel(data, span, fmt)}
                  prev={t("rt.prev")}
                  next={t("rt.next")}
                  onPrev={() => setAnchor(moveAnchor(b, -1, data.today))}
                  onNext={() => setAnchor(moveAnchor(b, 1, data.today))}
                  prevOff={busy}
                  nextOff={busy || b.to >= data.today}
                />
              </>
            )
          }
        >
          {data?.boss && b && (
            <>
              <MainTile size="sm" icon="users" title={t("rt.people")} value={has ? b.team.people : "–"} unit={t("rt.person")} />
              <SplitTile icon="box" title={t("rt.jobsTitle")} items={[...jobs, { label: t("rt.k.off"), value: has ? n1(b.team.offHours) : "–" }]} />
              <MeterTile goal icon="clock" title={t("rt.speed")} value={has && b.team.speed !== null ? n1(b.team.speed) : "–"} unit={t("rt.perHour")} pct={has ? speed : null} target={t("rt.target", { n: n1(data.speedTarget) })} />
              <MeterTile goal icon="chart" title={t("rt.volume")} value={num(b.team.avgVolume)} unit={t("rt.perPerson")} pct={has ? volume : null} target={t("rt.target", { n: n0(b.pointsTarget) })} />
              <NumTile size="sm" icon="alert" title={t("rt.mistakes")} value={num(b.team.mistakes)} unit={t("rt.timesUnit")} tone={b.team.mistakes ? "text-bad" : ""} note={has && b.team.mistakes ? t("rt.teamCut", { n: n0(b.team.penalty) }) : undefined} />
            </>
          )}
        </DashHero>
      )}
      {viewAs ? (
        <Alert tone="warning">{t("rt.viewAs")}</Alert>
      ) : (
        <>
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
              {data.boss && <RtDashboard data={data} busy={busy} span={span} />}
            </>
          )}
        </>
      )}
    </AppShell>
  );
}
