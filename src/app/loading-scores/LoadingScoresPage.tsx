"use client";

// คะแนนทีมโหลด: คะแนนและอันดับของฉัน + อันดับของทุกคน แยกหัวหน้าทีมโหลด / พนักงานทีมโหลด
// ข้อมูลมาจากแอป Warehouse Ops แบบเรียลไทม์ (กติกาคะแนนเดียวกับ Dashboard 9 และ 10)
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { DashHero, DashPanel, HeroPills, HeroStepper, MainTile, NumTile, TopThree, type Mood } from "@/components/dash/DashKit";
import { Puinun } from "@/components/Puinun";
import { Alert, Badge, Loading } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import { fmtScore, loadingWorkDate, myStanding, type ScoreRow } from "@/lib/loading-day";
import { loadLoadingScores, type LoadingBoards } from "@/lib/loading-scores";
import { addDays, addMonths, monthDates } from "@/lib/shifts";
import { errText } from "@/lib/supabase";
import { ROLE_RANK } from "@/lib/types";

type Span = "day" | "month";
type Kind = "lead" | "crew";

export default function LoadingScoresPage() {
  const { demo, viewAs, profile } = useApp();
  const { t, fmt } = useI18n();
  const today = loadingWorkDate();
  const [span, setSpan] = useState<Span>("month");
  const [day, setDay] = useState(today);
  const ym = day.slice(0, 7);
  const from = span === "day" ? day : `${ym}-01`;
  const to = span === "day" ? day : `${monthDates(ym).at(-1)}`;
  const key = `${from}|${to}`;
  const [got, setGot] = useState<{ key: string; data: LoadingBoards } | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await loadLoadingScores(from, to, demo);
      setGot({ key: `${from}|${to}`, data });
      setErr("");
    } catch (e) {
      setErr(localizeError(errText(e), t));
    }
  }, [from, to, demo, t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปิดหน้า/เปลี่ยนช่วง
    load();
    // เปิดหน้าค้างไว้: ดึงใหม่ทุก 1 นาที (เฉพาะตอนที่กำลังดูอยู่) และเมื่อสลับกลับมาที่แอป
    const tick = () => void (document.visibilityState === "visible" && load());
    const timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  const data = got?.key === key ? got.data : null;
  const atEnd = span === "day" ? day >= today : ym >= today.slice(0, 7);
  const move = (d: 1 | -1) => {
    if (span === "day") return setDay(addDays(day, d));
    const next = addMonths(ym, d);
    setDay(next === today.slice(0, 7) ? today : `${next}-01`);
  };
  const mine = data && !viewAs ? (["lead", "crew"] as Kind[]).filter((k) => data[k].some((r) => r.me)) : [];

  const boss = ROLE_RANK[profile.role] >= 2;
  const avg = (rows: ScoreRow[]) => (rows.length ? fmtScore(rows.reduce((s, r) => s + r.score, 0) / rows.length) : "–");
  // คนเดียวกันอาจอยู่ทั้งสองกลุ่ม นับครั้งเดียว
  const cut = data ? new Set([...data.lead, ...data.crew].filter((r) => r.cut).map((r) => r.name)).size : 0;
  const first = data?.crew[0] ?? data?.lead[0];
  const talk: { mood: Mood; say: string[] } =
    !data ? (err ? { mood: "worry", say: [t("dash.failed")] } : { mood: "ok", say: [t("dash.loading")] })
    : !first ? { mood: "ok", say: [t("ls.sayNone")] }
    : { mood: cut ? "ok" : "good", say: [t("ls.sayTop"), first.name, cut ? t("ls.sayCut", { n: cut }) : t("ls.sayClean")] };

  return (
    <AppShell title={t("nav.loading-scores")}>
      <DashHero
        cardKey="loading-scores"
        sub={t("ls.helper")}
        {...talk}
        filters={
          <>
            <HeroPills label={t("ls.span")} value={span} onChange={setSpan} options={[{ key: "day", label: t("ls.day") }, { key: "month", label: t("ls.month") }]} />
            <HeroStepper
              text={span === "day" ? fmt.date(day) : fmt.month(ym)}
              prev={t(span === "day" ? "ls.prevDay" : "common.prevMonth")}
              next={t(span === "day" ? "ls.nextDay" : "common.nextMonth")}
              onPrev={() => move(-1)}
              onNext={() => move(1)}
              nextOff={atEnd}
            />
          </>
        }
      >
        {boss && (
          <>
            <MainTile full icon="users" title={t("ls.kCrew")} value={data ? data.crew.length : "–"} unit={t("ls.person")} />
            <NumTile icon="user" title={t("ls.kLead")} value={data ? data.lead.length : "–"} unit={t("ls.person")} />
            <NumTile icon="chart" title={t("ls.kAvgCrew")} value={data ? avg(data.crew) : "–"} unit={t("ls.perPerson")} />
            <NumTile icon="chart" title={t("ls.kAvgLead")} value={data ? avg(data.lead) : "–"} unit={t("ls.perPerson")} />
            <NumTile icon="alert" title={t("ls.kCut")} value={data ? cut : "–"} unit={t("ls.person")} tone={cut ? "text-bad" : ""} />
          </>
        )}
      </DashHero>
      {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
      {!data ? (
        !err && <Loading />
      ) : (
        <>
          {mine.length > 0 ? (
            <div className={`mb-5 grid gap-3 ${mine.length > 1 ? "lg:grid-cols-2" : ""}`}>
              {mine.map((k) => <MyScore key={k} rows={data[k]} title={t(k === "lead" ? "ls.lead" : "ls.crew")} />)}
            </div>
          ) : (
            !viewAs && !boss && (data.lead.length > 0 || data.crew.length > 0) && <p className="mb-5 rounded-2xl bg-white px-4 py-3 text-[15px] text-muted ring-1 ring-line">{t("ls.noMine")}</p>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Board title={t("ls.crew")} hint={t("ls.crewHint")} rows={data.crew} />
            <Board title={t("ls.lead")} hint={t("ls.leadHint")} rows={data.lead} />
          </div>
          <p className="mt-4 px-1 text-[13px] leading-relaxed text-muted">
            {t("ls.formula")}
            {data.updated_at && <> · {t("ls.updated", { t: fmt.dateTime(data.updated_at) })}</>}
          </p>
        </>
      )}
    </AppShell>
  );
}

function MyScore({ rows, title }: { rows: ScoreRow[]; title: string }) {
  const { t } = useI18n();
  const s = myStanding(rows)!;
  return (
    <section className="flex items-end gap-2 overflow-hidden rounded-[22px] bg-[#fff6d6] pr-4 pl-2">
      <Puinun pose={s.row.rank <= 3 ? "happy" : "run"} height={128} className="-mb-1" />
      <div className="min-w-0 flex-1 py-3.5">
        <p className="text-[14px] text-ink/75">{t("ls.mine", { g: title })}</p>
        <p className="num text-[22px] leading-tight font-bold text-brand sm:text-[25px]">{t("ls.rankOf", { r: s.row.rank, n: s.total })}</p>
        <p className="num mt-0.5 text-[16px] font-semibold">{t("ls.points", { n: fmtScore(s.row.score) })} · {t("ls.units", { n: fmtScore(s.row.units) })}</p>
        {s.row.cut ? <p className="num mt-0.5 text-[14px] leading-snug font-semibold text-bad">{t("ls.cut", { n: fmtScore(s.row.cut), u: s.row.cut_units ?? 0 })}</p> : null}
        <p className="mt-0.5 text-[14px] leading-snug">{s.up ? t("ls.gap", { n: fmtScore(s.up.gap), r: s.up.rank }) : t("ls.top")}</p>
      </div>
    </section>
  );
}

const MEDAL: Record<number, string> = { 1: "bg-[#f5b800] text-ink", 2: "bg-[#c3ccd9] text-ink", 3: "bg-[#e0a070] text-ink" };

function Board({ title, hint, rows }: { title: string; hint: string; rows: ScoreRow[] }) {
  const { t } = useI18n();
  const max = Math.max(rows[0]?.score ?? 0, 1); // คะแนนติดลบได้
  return (
    <div className="min-w-0 space-y-4">
    {rows.length > 0 && <TopThree title={`TOP 3 ${title}`} empty={t("ls.none")} items={rows.slice(0, 3).map((r, i) => ({ id: String(i), rank: r.rank, name: r.name, value: fmtScore(r.score), unit: t("rt.pts"), pill: t("ls.units", { n: fmtScore(r.units) }) }))} />}
    <DashPanel icon="users" title={title} note={t("common.people", { n: rows.length })}>
      <p className="mb-2 px-1 text-[13px] text-muted">{hint}</p>
      {rows.length === 0 ? (
        <p className="rounded-2xl bg-white px-4 py-3 text-[15px] text-muted ring-1 ring-line">{t("ls.none")}</p>
      ) : (
        <ol className="overflow-hidden rounded-[18px] bg-white ring-1 ring-line">
          {rows.map((r, i) => (
            <li key={i} aria-current={r.me || undefined} className={`flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0 ${r.me ? "bg-[#fff6d6]" : ""}`}>
              <span className={`num flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[16px] font-bold ${MEDAL[r.rank] ?? "bg-sky text-brand"}`}>{r.rank}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 text-[15px] leading-snug font-semibold">
                  <span className="min-w-0 break-words">{r.name}</span>
                  {r.me && <Badge tone="blue">{t("ls.me")}</Badge>}
                </p>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-paper" aria-hidden="true">
                  <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(2, (r.score / max) * 100)}%` }} />
                </span>
                {r.cut ? <p className="num mt-1 text-[13px] leading-snug text-bad">{t("ls.cut", { n: fmtScore(r.cut), u: r.cut_units ?? 0 })}</p> : null}
              </div>
              <div className="w-[4.25rem] shrink-0 text-right leading-tight">
                <p className="num text-[18px] font-bold text-brand">{fmtScore(r.score)}</p>
                <p className="num text-[13px] text-muted">{t("ls.units", { n: fmtScore(r.units) })}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </DashPanel>
    </div>
  );
}
