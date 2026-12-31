"use client";

// "ผลงานของฉัน" ของพนักงาน RT / OP (หน้าตาตามภาพที่ผู้ใช้ส่ง 31/12/2026): คะแนน · สิ่งที่ต้องปรับ · ความผิดพลาด · ใบเตือน · กราฟ · TOP 3
// หน่วยขนาด: --u = 1 หน่วยของแบบ (กว้าง 913) ย่อขยายตามจอ · --spacing ถูกตั้งเป็น --u ดังนั้น p-20 = 20 หน่วยของแบบ
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useApp } from "@/components/AuthProvider";
import { FramedPhoto } from "@/components/FramedPhoto";
import { NOTES_NEW } from "@/components/NotificationBell";
import { WarningDialog } from "@/components/warnings/WarningDialog";
import { localizeError, useI18n, type Locale } from "@/i18n";
import type { MsgKey } from "@/i18n/th";
import { ackMistakes, loadMyMistakes, MISTAKES_CHANGED, unacked, type Mistake } from "@/lib/my-mistakes";
import { loadMyWarnings, setWarningLater, unsigned, warningLater, warningsOpen, WARNINGS_CHANGED, type WarningLetter } from "@/lib/my-warnings";
import { usePhotoUrls } from "@/lib/photos";
import { adviceOf, moveAnchor, n0, n1, netDaily, periodList, type RtBoard, type RtPerson, type RtTop, type RtView } from "@/lib/rt-performance";
import { errText } from "@/lib/supabase";
import { fullName } from "@/lib/types";
import { useOptions } from "@/lib/useOptions";
import { DailyChart } from "./DailyChart";
import { BarsArt, DartArt, ForkliftArt, Line, MedalArt, RaysArt, type LineName } from "./my-art";

type Span = "week" | "month";
const SHEET =
  "text-[#0d2352] [font-family:var(--font-board),var(--font-my),sans-serif] [--u:calc(100cqw/913)] [--spacing:var(--u)] [--fa:6.5px] [--fb:0.27px] @min-[600px]:[--fa:0px] @min-[600px]:[--fb:var(--u)]";
const R = "rounded-[calc(5px+var(--u)*15)]";
const NAVY = "bg-linear-to-b from-[#0d5ccc] to-[#05409f]";
const PILL = "border-[1.5px] border-[#1d56b8] bg-white shadow-[0_2px_4px_#0b3f9a22]";
/** สีป้ายตามเกณฑ์เดียวกันทั้งแอป: ถึงเป้า · ใกล้เป้า (85 ขึ้นไป) · ยังห่าง */
const chip = (pct: number) => (Math.round(pct) >= 100 ? "bg-[#c9f7c4] text-[#0a6b1f]" : pct >= 85 ? "bg-[#fdeb9a] text-[#5c4300]" : "bg-[#ffd9dc] text-[#a3101f]");

export function MyResults({ data, busy, onAnchor, onOff }: { data: RtView; busy: boolean; onAnchor: (d: string) => void; onOff: () => void }) {
  const { profile } = useApp();
  const { t } = useI18n();
  const [span, setSpan] = useState<Span>("week");
  const letters = useLetters(profile.id);
  const [open, setOpen] = useState<string | null>(null);
  const b = data[span];
  const p = b.hasData ? b.me : null;
  const letter = letters.rows?.find((l) => l.id === open);

  return (
    <div className="@container mx-auto max-w-[820px]">
      <div className={`${SHEET} overflow-hidden rounded-[calc(var(--u)*34)] bg-linear-to-b from-[#dcebfe] via-[#f3f8ff] to-[#eaf3ff] pb-20 transition-opacity max-lg:rounded-t-none ${busy ? "opacity-60" : ""}`} aria-busy={busy}>
        <TopBar />
        <Profile data={data} b={b} p={p} span={span} onSpan={setSpan} busy={busy} onAnchor={onAnchor} />
        <div className="space-y-12 px-15">
          <Hero p={p} b={b} />
          <div className="grid grid-cols-2 gap-20">
            <Speed p={p} goal={data.speedTarget} ranked={b.speedRanked} />
            <Fix p={p} data={data} b={b} />
          </div>
          <button type="button" onClick={onOff} className={`relative flex min-h-[max(46px,var(--u)*60)] w-full items-center justify-center gap-24 px-50 text-white shadow-[0_3px_6px_#0b3f9a55] active:translate-y-px ${NAVY} ${R}`}>
            <Line name="clockPlus" className="size-54" />
            <span className="fs-34 font-extrabold">{t("rt.tabOff")}</span>
            {data.logs.some((l) => !l.ended_at) && <span className="size-[10px] rounded-full bg-[#ffc20e]" role="img" aria-label={t("rt.running")} />}
            <Line name="next" weight={3} className="absolute right-20 size-44" />
          </button>
          <div className="grid grid-cols-2 gap-16">
            <Mistakes b={b} p={p} fallback={data.mistakePenalty} uid={profile.id} />
            <Letters {...letters} uid={profile.id} onOpen={setOpen} />
          </div>
          {p && <Formula p={p} op={data.team === "op"} />}
          {p && p.daily.length > 0 && <Daily p={p} data={data} />}
          <Top b={b} />
        </div>
      </div>
      {letter && <WarningDialog letter={letter} onClose={() => setOpen(null)} />}
    </div>
  );
}

function TopBar() {
  const { profile, warehouses } = useApp();
  const { t, locale, setLocale } = useI18n();
  const code = warehouses.find((w) => w.id === profile.warehouse_id)?.code ?? "WH5";
  return (
    <div className={`flex min-h-[max(48px,var(--u)*68)] items-center gap-16 px-28 text-white ${NAVY}`}>
      <span className="fs-26 rounded-[calc(var(--u)*14)] border-[1.5px] border-white px-11 font-extrabold" lang="en">PCG</span>
      <span className="fs-18 border-r border-white/70 pr-20 leading-tight whitespace-nowrap" lang="en">{code.replace(/^WH\s*/, "Warehouse ")}</span>
      <BarsArt className="ml-4 w-46 @max-[599px]:hidden" />
      <h1 className="fs-36 min-w-0 flex-1 pl-8 leading-tight font-extrabold">{t("rt.mb.title")}</h1>
      <span role="radiogroup" aria-label={t("lang.label")} className="flex shrink-0 rounded-full bg-white p-[2px]">
        {(["th", "my"] as Locale[]).map((l) => (
          <button key={l} type="button" role="radio" aria-checked={locale === l} aria-label={t(l === "th" ? "lang.th" : "lang.my")} onClick={() => setLocale(l)} className={`fs-22 min-h-[max(34px,var(--u)*38)] min-w-[max(36px,var(--u)*68)] rounded-full font-semibold uppercase ${locale === l ? `text-white ${NAVY}` : "text-[#0d2352]"}`}>
            {l}
          </button>
        ))}
      </span>
    </div>
  );
}

const plain = (name: string) => name.replace(/^(นาย|นางสาว|นาง)\s*/, "");
function Face({ src, name, className }: { src?: string | null; name: string; className: string }) {
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#d6e6fd] font-extrabold text-[#0b4fb8] ${className}`}>
      {src ? <FramedPhoto src={src} /> : [...plain(name).replace(/^[เแโใไ]/, "")][0]}
    </span>
  );
}

function Profile({ data, b, p, span, onSpan, busy, onAnchor }: { data: RtView; b: RtBoard; p: RtPerson | null; span: Span; onSpan: (s: Span) => void; busy: boolean; onAnchor: (d: string) => void }) {
  const { profile } = useApp();
  const { t, fmt } = useI18n();
  const photo = usePhotoUrls([profile.id]).get(profile.id);
  const name = plain(fullName(profile));
  const range = (r: { from: string; to: string }) => {
    if (span === "month") return fmt.month(r.from.slice(0, 7));
    const [, d1, m1] = fmt.day(r.from).split(" ");
    const [, d2, m2] = fmt.day(r.to).split(" ");
    return `${d1}${m1 === m2 ? "" : ` ${m1}`} – ${d2} ${m2}`;
  };
  const label = (r: { from: string; to: string }) => (r.from <= data.today && r.to >= data.today ? `${t(span === "week" ? "rt.mb.thisWeek" : "rt.mb.thisMonth")} ${range(r)}` : range(r));
  const list = periodList(span, data.today);
  const options = list.some((r) => r.from === b.from) ? list : [...list, { from: b.from, to: b.to }];
  const arrow = `grid size-[max(38px,var(--u)*48)] shrink-0 place-items-center rounded-full text-[#0b4fb8] disabled:opacity-40 ${PILL}`;
  return (
    <div className="relative grid grid-cols-[minmax(0,1fr)_32cqw_20cqw] items-end gap-x-10 px-15 pb-10 @min-[600px]:grid-cols-[minmax(0,1fr)_calc(var(--u)*244)_calc(var(--u)*186)]">
      <div className="flex min-w-0 items-center gap-16 self-center py-10">
        <Face src={photo} name={name} className="fs-54 size-[max(52px,var(--u)*118)] border-[3px] border-white shadow-[0_2px_6px_#0b3f9a44]" />
        <div className="min-w-0">
          <p className="fs-34 leading-tight font-extrabold break-words">{name}</p>
          <span className={`fs-26 mt-8 inline-flex items-center gap-14 rounded-full px-22 py-2 font-extrabold text-white ${NAVY}`} lang="en">
            {data.team === "op" ? <Line name="box" className="size-34" /> : <ForkliftArt className="w-42" />}
            {data.team === "op" ? "OP" : "RT"}
          </span>
        </div>
      </div>
      <div className="relative z-10 mt-8 mb-14 @min-[600px]:-mt-10 @min-[600px]:mb-4">
        <RaysArt className="absolute top-6 -left-40 w-34 @max-[599px]:-left-24 @max-[599px]:w-24" />
        <p className="fs-20 relative rounded-[calc(12px+var(--u)*30)] border-2 border-[#0b4fb8] bg-white px-14 py-10 text-center leading-snug font-semibold">
          {t(`rt.mb.say.${p?.group ?? "none"}`)
            .split("|")
            .map((s, i) => <span key={i} className="@min-[600px]:block">{i > 0 && " "}{s}</span>)}
          <svg viewBox="0 0 30 22" className="absolute right-[12%] -bottom-[13px] w-[20px]" aria-hidden="true"><path d="M2 0c6 8 14 15 26 20C24 14 22 7 22 0z" fill="#fff" stroke="#0b4fb8" strokeWidth="3" /><path d="M0 0h26" stroke="#fff" strokeWidth="5" /></svg>
        </p>
      </div>
      <Image src="/mascot/thumbs.webp" alt="" width={606} height={636} priority className="pointer-events-none -mb-10 w-full self-end select-none @min-[600px]:absolute @min-[600px]:right-4 @min-[600px]:bottom-0 @min-[600px]:mb-0 @min-[600px]:w-204" aria-hidden="true" />
      <div className="col-span-3 flex items-center gap-8 pt-6 @min-[600px]:col-span-2">
        <button type="button" className={arrow} disabled={busy || b.from <= list.at(-1)!.from} aria-label={t("rt.prev")} onClick={() => onAnchor(moveAnchor(b, -1, data.today))}><Line name="back" weight={3} className="size-30" /></button>
        <span className={`fs-22 relative flex min-h-[max(38px,var(--u)*42)] min-w-0 flex-1 items-center justify-center gap-12 rounded-full px-14 font-semibold ${PILL}`}>
          <Line name="calendar" className="size-30 text-[#0b4fb8]" />
          <span className="min-w-0 text-center leading-tight">{label(b)}</span>
          <Line name="down" weight={3} className="size-22 text-[#0b4fb8]" />
          <select value={b.from} disabled={busy} onChange={(e) => onAnchor(options.find((r) => r.from === e.target.value)!.to > data.today ? data.today : e.target.value)} aria-label={t("rt.mb.pickPeriod")} className="absolute inset-0 cursor-pointer rounded-full text-[16px] opacity-0">
            {options.map((r) => <option key={r.from} value={r.from}>{label(r)}</option>)}
          </select>
        </span>
        <button type="button" className={arrow} disabled={busy || b.to >= data.today} aria-label={t("rt.next")} onClick={() => onAnchor(moveAnchor(b, 1, data.today))}><Line name="next" weight={3} className="size-30" /></button>
        <span className={`flex shrink-0 rounded-full p-[2px] @min-[600px]:ml-8 ${PILL}`} role="group" aria-label={t("ls.span")}>
          {(["week", "month"] as Span[]).map((s) => (
            <button key={s} type="button" aria-pressed={span === s} onClick={() => onSpan(s)} className={`fs-20 min-h-[max(34px,var(--u)*36)] min-w-[max(46px,var(--u)*118)] rounded-full px-8 font-semibold ${span === s ? `text-white ${NAVY}` : ""}`}>
              {t(s === "week" ? "rt.week" : "rt.month")}
            </button>
          ))}
        </span>
      </div>
      <p className="fs-20 col-span-3 flex items-center gap-8 pt-8 pl-8 @min-[600px]:col-span-2">
        {data.dataUntil && <><Line name="clock" className="size-26 text-[#0b4fb8]" />{t("rt.until", { t: fmt.dateTime(data.dataUntil) })}</>}
      </p>
    </div>
  );
}

function Bar({ pct, className = "" }: { pct: number; className?: string }) {
  return (
    <span className={`block h-[max(9px,var(--u)*20)] overflow-hidden rounded-full border-2 border-white bg-[#cfdcec] ${className}`} aria-hidden="true">
      <span className={`block h-full rounded-full bg-linear-to-b ${pct >= 85 ? "from-[#1fbf3a] to-[#0a9a22]" : "from-[#f2545f] to-[#cf1f30]"}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </span>
  );
}

function Hero({ p, b }: { p: RtPerson | null; b: RtBoard }) {
  const { t } = useI18n();
  const [l1, l2] = t(`rt.mb.g.${p?.group ?? "none"}`).split("|");
  return (
    <section className={`grid grid-cols-[minmax(0,1fr)_auto] gap-18 bg-linear-to-br from-[#0b55c4] to-[#04307f] px-16 py-12 text-white shadow-[0_3px_8px_#0b3f9a55] ${R}`}>
      {!p ? (
        <p className="fs-26 col-span-2 px-10 py-20 text-center font-semibold">{t(b.hasData ? "rt.noMine" : "rt.noData")}</p>
      ) : (
        <>
          <div className="min-w-0">
            <div className="grid grid-cols-2 items-center @min-[600px]:grid-cols-[auto_minmax(0,1fr)]">
              <div className="border-r border-white/60 py-4 pr-12 @min-[600px]:pr-20">
                <h2 className="fs-26 flex items-center gap-14 leading-tight font-semibold @max-[599px]:justify-center @max-[599px]:text-center"><Line name="clipboard" className="size-46 @max-[599px]:hidden" />{t("rt.mb.net")}</h2>
                <p className="flex items-baseline justify-center gap-8 whitespace-nowrap">
                  <span className="num fs-82 leading-none! font-extrabold text-[#ffd52e]">{n0(p.points)}</span>
                  <span className="fs-26 font-semibold">{t("rt.pts")}</span>
                </p>
              </div>
              <div className="num fs-22 min-w-0 space-y-6 pl-12 leading-tight font-semibold @min-[600px]:pl-18">
                <p className={`fs-24 inline-block rounded-full px-18 py-3 @max-[599px]:text-[12px] ${chip(p.pointsPct)}`}><b>{Math.round(p.pointsPct)}%</b> <span className="text-[#0d2352]">{t("rt.mb.goal", { n: n0(b.pointsTarget) })}</span></p>
                <p className="flex items-center gap-8"><Line name="trophy" className="size-28" />{t("rt.mb.rank", { r: p.rank, n: p.total })}</p>
                <p className="flex items-center gap-8"><Line name="target" className="size-28" /><span>{p.up ? t("ls.gap", { n: n0(p.up.gap), r: p.up.rank }) : t("rt.first")}</span></p>
              </div>
            </div>
            <Bar pct={p.pointsPct} className="mt-10" />
          </div>
          <div className={`flex w-[max(80px,var(--u)*188)] flex-col items-center justify-center border-2 border-white bg-linear-to-b from-[#ffe566] to-[#ffd02c] px-4 py-8 text-center text-[#0d2352] ${R}`}>
            <Line name="gauge" className="size-62 text-[#0b4fb8]" />
            <p className="fs-31 leading-tight font-extrabold">{l1}<br />{l2}</p>
          </div>
        </>
      )}
    </section>
  );
}

/** กล่องที่หัวข้อเป็นแถบสี มีไอคอนมุมซ้าย */
function Box({ head, icon, title, body, children }: { head: string; icon: ReactNode; title: string; body: string; children: ReactNode }) {
  return (
    <section className={`flex min-w-0 flex-col overflow-hidden border-2 border-white shadow-[0_2px_6px_#0b3f9a33] ${head} ${R}`}>
      <h2 className="fs-26 flex items-center gap-14 leading-tight font-extrabold">{icon}<span className="min-w-0 py-4">{title}</span></h2>
      <div className={`flex-1 ${R} ${body}`}>{children}</div>
    </section>
  );
}
const Corner = ({ name, className }: { name: LineName; className: string }) => (
  <span className={`grid shrink-0 place-items-center rounded-tl-none rounded-r-[calc(5px+var(--u)*18)] px-18 py-4 text-white ${className}`}><Line name={name} className="size-38" /></span>
);

function Speed({ p, goal, ranked }: { p: RtPerson | null; goal: number; ranked: number }) {
  const { t } = useI18n();
  return (
    <Box head={`text-white ${NAVY}`} icon={<Line name="gauge" className="ml-20 size-46" />} title={t("rt.mb.speed")} body="flex flex-col justify-center bg-linear-to-b from-white to-[#eef5ff] px-18 py-8 text-[#0d2352]">
      {!p || p.speed === null ? (
        <p className="fs-22 py-20 text-center">{t("rt.noSpeed")}</p>
      ) : (
        <>
          <div className="num grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-center">
            <p className="border-r border-[#0b4fb8]/60 pr-8 text-center">
              <span className="fs-60 block leading-none! font-extrabold">{n1(p.speed)}</span>
              <span className="fs-20 block leading-tight font-semibold">{t("rt.perHour")}</span>
            </p>
            <p className="pl-8 text-center">
              <span className={`fs-31 block rounded-full leading-tight font-extrabold ${chip(p.speedPct ?? 0)}`}>{Math.round(p.speedPct ?? 0)}%</span>
              <span className="fs-23 mt-4 block leading-tight font-medium">{t("rt.mb.goal", { n: n1(goal).replace(/\.0$/, "") })}</span>
            </p>
          </div>
          <Bar pct={p.speedPct ?? 0} className="mt-10" />
          <p className="num fs-20 mt-10 text-center font-medium @min-[600px]:hidden">{p.speedRank ? t("rt.speedRank", { r: p.speedRank, n: ranked }) : t("rt.noSpeedRank")}</p>
        </>
      )}
    </Box>
  );
}

/** ป้ายสาเหตุความผิดพลาด: ภาษาพม่ามาจากหน้าตั้งค่า ไม่มีคำแปล = แสดงภาษาไทย */
function useCause() {
  const { locale } = useI18n();
  const list = useOptions(["mistake_cause"]).mistake_cause;
  return (cause: string) => String((locale === "my" && list?.find((o) => o.value === cause)?.extra.my) || cause);
}

function Fix({ p, data, b }: { p: RtPerson | null; data: RtView; b: RtBoard }) {
  const { t } = useI18n();
  const cause = useCause();
  const tips = p ? adviceOf(p, data, b.pointsTarget) : [];
  return (
    <Box head="bg-linear-to-b from-[#ffe27a] to-[#ffd95c] border-[#f3cf62]!" icon={<DartArt className="ml-14 w-48" />} title={t("rt.mb.fix")} body="bg-linear-to-b from-[#fffdf3] to-[#fff6d8] px-16 py-6">
      {tips.length === 0 ? (
        <p className="fs-22 py-20 text-center">{t("rt.noMine")}</p>
      ) : (
        <ul className="divide-y divide-[#f0cf6a]">
          {tips.map((a) => (
            <li key={a.key} className="fs-22 flex items-start gap-14 py-8 leading-snug font-medium">
              <span className="mt-2 grid size-[max(17px,var(--u)*30)] shrink-0 place-items-center rounded-full bg-[#12a02c] text-white"><Line name="check" weight={3.6} className="size-[70%]" /></span>
              <span className="num min-w-0 break-words">{t(`rt.mb.ad.${a.key}`, a.key === "repeat" ? { ...a.vars, c: cause(String(a.vars.c)) } : a.vars)}</span>
            </li>
          ))}
        </ul>
      )}
    </Box>
  );
}

const BTN = "fs-22 flex w-full min-h-[max(42px,var(--u)*44)] items-center justify-center gap-12 rounded-full px-10 leading-tight font-semibold disabled:opacity-70";
const GHOST = `${BTN} border-[1.5px] border-[#1d56b8] bg-linear-to-b from-white to-[#e3eefd]`;

function Mistakes({ b, p, fallback, uid }: { b: RtBoard; p: RtPerson | null; fallback: number; uid: string }) {
  const { demo } = useApp();
  const { t, fmt } = useI18n();
  const cause = useCause();
  const [rows, setRows] = useState<Mistake[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    const load = () => void loadMyMistakes(uid, demo).then((r) => live && setRows(r)).catch(() => {});
    load();
    window.addEventListener(MISTAKES_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(MISTAKES_CHANGED, load);
    };
  }, [uid, demo]);
  const list = p?.mistakes ?? [];
  const mine = unacked(rows).filter((m) => m.incident_date >= b.from && m.incident_date <= b.to);
  async function ack() {
    setBusy(true);
    setErr("");
    try {
      await ackMistakes(uid, mine.map((m) => m.id), demo);
    } catch (e) {
      setErr(localizeError(errText(e), t));
    }
    setBusy(false);
  }
  return (
    <Box head="bg-[#fbd0d4]" icon={<Corner name="alert" className="bg-linear-to-b from-[#ee2b45] to-[#c80f2a]" />} title={t("rt.mb.mistakes")} body="flex flex-col bg-linear-to-b from-[#fff1f2] to-[#ffdfe2] px-16 py-8">
      {list.length === 0 ? (
        <p className="fs-23 my-auto flex flex-col items-center gap-10 py-16 text-center font-semibold text-[#0a6b1f]">
          <span className="grid size-56 place-items-center rounded-full bg-[#12a02c] text-white"><Line name="check" weight={3.4} className="size-38" /></span>
          {t("rt.mb.noMistake")}
        </p>
      ) : (
        <>
          <p className="num flex flex-wrap items-center justify-center gap-x-18 leading-tight">
            <span className="whitespace-nowrap"><b className="fs-46 leading-tight">{list.length}</b> <span className="fs-24 font-semibold">{t("rt.timesUnit")}</span></span>
            <span className="fs-26 font-extrabold text-[#cf1024] @min-[600px]:border-l @min-[600px]:border-[#0b4fb8]/60 @min-[600px]:pl-18">{t("rt.mb.cut", { n: n0(p!.penalty) })}</span>
          </p>
          <ul className="mt-6 space-y-6">
            {list.slice(0, 3).map((m, i) => (
              <li key={i} className="fs-20 flex items-center gap-10 rounded-[calc(6px+var(--u)*12)] bg-white px-14 py-4 leading-tight font-medium">
                <Line name="calendar" className="size-26 text-[#0b4fb8] @max-[599px]:hidden" />
                <span className="flex min-w-0 flex-1 flex-wrap gap-x-10">
                  <span className="whitespace-nowrap">{fmt.day(m.date).split(" ").slice(1).join(" ")}</span>
                  <span className="min-w-0 break-words">{cause(m.cause)}</span>
                </span>
                <b className="num fs-24 text-[#cf1024]">−{n0(m.points ?? fallback)}</b>
              </li>
            ))}
          </ul>
          {list.length > 3 && <Link href="/mistakes" className="fs-20 flex min-h-[36px] items-center justify-center font-semibold text-[#0b4fb8] underline">+{list.length - 3} · {t("nav.mistakes")}</Link>}
          <div className="mt-auto pt-10">
            {mine.length > 0 ? (
              <button type="button" onClick={ack} disabled={busy} className={GHOST}><Line name="book" className="size-32 text-[#0b4fb8]" />{t("rt.mb.ack")}</button>
            ) : (
              <p className={`${BTN} text-[#0a6b1f]`}><Line name="check" weight={3} className="size-28" />{t("mk.acked")}</p>
            )}
            {err && <p role="alert" className="fs-20 mt-4 text-center text-[#a3101f]">{err}</p>}
          </div>
        </>
      )}
    </Box>
  );
}

/** ใบเตือนของฉัน · rows = null กำลังโหลด · open = Warehouse Ops เปิดให้พนักงานใช้แล้วหรือยัง (ถามเฉพาะเมื่อไม่มีใบเตือน) */
function useLetters(uid: string) {
  const { demo } = useApp();
  const { t } = useI18n();
  const [s, setS] = useState<{ rows: WarningLetter[] | null; open: boolean | null; err: string }>({ rows: null, open: null, err: "" });
  const load = useCallback(
    async (fresh: boolean) => {
      try {
        const rows = await loadMyWarnings(uid, demo, fresh);
        const open = rows.length > 0 || (await warningsOpen(demo));
        return { rows, open, err: "" };
      } catch (e) {
        return { rows: [], open: null, err: localizeError(errText(e), t) };
      }
    },
    [uid, demo, t],
  );
  useEffect(() => {
    let live = true;
    const run = (fresh: boolean) => void load(fresh).then((r) => live && setS(r));
    const reload = () => run(true);
    const same = () => run(false);
    same();
    window.addEventListener(NOTES_NEW, reload);
    window.addEventListener(WARNINGS_CHANGED, same);
    return () => {
      live = false;
      window.removeEventListener(NOTES_NEW, reload);
      window.removeEventListener(WARNINGS_CHANGED, same);
    };
  }, [load]);
  return s;
}

function Letters({ rows, open, err, uid, onOpen }: ReturnType<typeof useLetters> & { uid: string; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const [later, setLater] = useState(() => typeof window !== "undefined" && warningLater(uid));
  const wait = unsigned(rows ?? []);
  const first = wait[0] ?? rows?.[0];
  return (
    <Box head="bg-[#bcd7fa]" icon={<Corner name="doc" className={NAVY} />} title={t("rt.mb.letters")} body="flex flex-col bg-linear-to-b from-[#eaf3ff] to-[#d3e5fc] px-16 py-8">
      {!first ? (
        <p role="status" className="fs-23 my-auto py-24 text-center font-semibold">{rows === null ? t("common.loading") : err || t(open ? "wn.none" : "wn.soon")}</p>
      ) : (
        <>
          <p className="num flex flex-wrap items-center justify-center gap-x-18 leading-tight">
            <span className="whitespace-nowrap"><b className="fs-46 leading-tight">{rows!.length}</b> <span className="fs-24 font-semibold">{t("rt.mb.sheets")}</span></span>
            <span className={`fs-26 font-extrabold @min-[600px]:border-l @min-[600px]:border-[#0b4fb8]/60 @min-[600px]:pl-18 ${wait.length ? "text-[#cf1024]" : "text-[#0a6b1f]"}`}>{wait.length ? t("rt.mb.waitSign", { n: wait.length }) : t("rt.mb.allSigned")}</span>
          </p>
          <p className="fs-22 mt-6 flex items-center justify-center gap-12 rounded-[calc(6px+var(--u)*12)] bg-white px-12 py-4 leading-tight font-medium"><Line name="chat" className="size-30 text-[#0b4fb8] @max-[599px]:hidden" /><span lang="th">{first.levelText}</span></p>
          <div className="mt-auto space-y-6 pt-10">
            {wait.length ? (
              <>
                <button type="button" onClick={() => onOpen(first.id)} className={`${BTN} bg-linear-to-b from-[#17ab31] to-[#078a1f] text-white shadow-[0_2px_4px_#0a6b1f55]`}><Line name="pen" className="size-34" />{t("wn.accept")}</button>
                <button type="button" onClick={() => (setWarningLater(uid), setLater(true))} disabled={later} className={GHOST}><Line name={later ? "check" : "clock"} className="size-30 text-[#0b4fb8]" />{t("wn.later")}</button>
              </>
            ) : (
              <button type="button" onClick={() => onOpen(first.id)} className={GHOST}><Line name="doc" className="size-30 text-[#0b4fb8]" />{t("rt.mb.read")}</button>
            )}
          </div>
        </>
      )}
    </Box>
  );
}

/** แถบหัวข้อเม็ดยาสีกรมท่า มุมบนซ้ายของกล่องยาว */
function Strip({ icon, title, sub, side, children }: { icon?: LineName; title: string; sub?: string; side?: ReactNode; children: ReactNode }) {
  return (
    <section className={`overflow-hidden border-2 border-white bg-linear-to-b from-[#dbe9fd] to-[#f1f7ff] shadow-[0_2px_6px_#0b3f9a2b] ${R}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-14">
        <h2 className={`fs-25 flex items-center gap-16 rounded-r-[calc(5px+var(--u)*18)] py-2 pr-24 pl-22 leading-tight font-extrabold text-white ${NAVY}`}>
          {icon && <Line name={icon} className="size-38" />}
          <span className="py-3">{title} {sub && <span className="fs-20 font-semibold">{sub}</span>}</span>
        </h2>
        {side}
      </div>
      {children}
    </section>
  );
}

function Formula({ p, op }: { p: RtPerson; op: boolean }) {
  const { t } = useI18n();
  const jobs = (op ? (["case", "drag"] as const) : (["receive", "pick", "replen"] as const)).map((k) => ({ k, n: p.pallets[k] ?? 0, pts: p.jobPoints?.[k] }));
  const known = jobs.reduce((s, j) => s + (j.pts ?? 0), 0);
  // งานเก่าที่ไม่เข้ากลุ่มไหน (ปรับเกณฑ์ย้อนหลัง) ไม่ให้เครื่องหมาย = ผิด
  const rest = p.jobPoints ? p.systemPoints - known : 0;
  const ICON: Record<string, LineName> = { receive: "layers", pick: "box", replen: "stack", case: "box", drag: "layers" };
  const tile = "num flex min-w-[62px] flex-1 flex-col items-center justify-center rounded-[calc(5px+var(--u)*8)] px-6 py-5 text-center leading-tight @min-[600px]:min-w-0 @min-[600px]:flex-auto @min-[600px]:whitespace-nowrap";
  const sign = (s: string, c = "text-[#0b4fb8]") => <span className={`fs-28 shrink-0 self-center font-extrabold ${c}`} aria-hidden="true">{s}</span>;
  return (
    <Strip icon="layers" title={t("rt.mine")}>
      <div className="flex flex-wrap items-stretch gap-6 px-12 py-8 @min-[600px]:flex-nowrap @min-[600px]:gap-5">
        {jobs.map((j, i) => (
          <span key={j.k} className="contents">
            {i > 0 && sign("+")}
            <span className={`${tile} bg-[#d3e6fd]`}>
              <span className="fs-20 flex items-center gap-8 font-medium">{j.k === "receive" ? <ForkliftArt className="w-28 text-[#0b4fb8]" /> : <Line name={ICON[j.k]} className="size-26 text-[#0b4fb8]" />}{t(`rt.mb.${j.k}` as MsgKey)}</span>
              <b className="fs-28 leading-tight">{n0(j.n)}</b>
              {j.pts !== undefined && Math.round(j.pts) !== j.n && <span className="fs-16 leading-tight font-medium">{t("rt.mb.ptsOf", { n: n0(j.pts) })}</span>}
            </span>
          </span>
        ))}
        {Math.round(rest) > 0 && <>{sign("+")}<span className={`${tile} bg-[#d3e6fd]`}><b className="fs-28">{n0(rest)}</b></span></>}
        <span className="basis-full @min-[600px]:hidden" />
        {sign("=")}
        <span className={`${tile} bg-[#dcebfe]`}><span className="fs-18 font-medium">{t("rt.sys")}</span><b className="fs-28 leading-tight">{n0(p.systemPoints)}</b></span>
        {sign("+", "text-[#0a7a24]")}
        <span className={`${tile} bg-[#cdf5cd] text-[#0b5a1d]`}><span className="fs-18 font-medium">{t("rt.mb.offJob")}</span><b className="fs-20 leading-tight">{t("rt.mb.h", { n: n1(p.offHours).replace(/\.0$/, "") })}</b><span className="fs-20 leading-tight font-semibold">(+{n0(p.offPoints)})</span></span>
        {sign("−")}
        <span className={`${tile} bg-[#fdd3d6] text-[#8f0e1c]`}><span className="fs-20 font-semibold">{t("rt.mb.minus")}</span><b className="fs-28 leading-tight">{n0(p.penalty)}</b></span>
        {sign("=")}
        <span className={`${tile} text-white ${NAVY}`}><span className="fs-20 font-semibold">{t("rt.mb.netShort")}</span><b className="fs-36 leading-tight text-[#ffd52e]">{n0(p.points)}</b></span>
      </div>
    </Strip>
  );
}

function Daily({ p, data }: { p: RtPerson; data: RtView }) {
  const { t } = useI18n();
  const legend = (
    <p className="fs-15 flex flex-wrap items-center gap-x-12 gap-y-2 px-10 py-3 font-medium @min-[600px]:flex-nowrap @min-[600px]:whitespace-nowrap">
      <span className="flex items-center gap-6"><span className="size-[max(9px,var(--u)*16)] rounded-[2px] bg-[#0f63db]" />{t("rt.mb.lgPts")}</span>
      <span className="flex items-center gap-6"><svg viewBox="0 0 26 10" className="w-[max(20px,var(--u)*26)]" aria-hidden="true"><path d="M0 5h26" stroke="#f59e0b" strokeWidth="2.5" /><circle cx="13" cy="5" r="3.6" fill="#fff" stroke="#f59e0b" strokeWidth="2.2" /></svg>{t("rt.mb.lgSpeed")}</span>
      <span className="flex items-center gap-6"><svg viewBox="0 0 26 10" className="w-[max(20px,var(--u)*26)]" aria-hidden="true"><path d="M0 5h26" stroke="#159a33" strokeWidth="2.5" strokeDasharray="7 3" /></svg>{t("rt.mb.lgGoal")}</span>
    </p>
  );
  return (
    <Strip title={t("rt.mb.chart")} side={legend}>
      <div className="px-8 pt-6 pb-4"><DailyChart days={netDaily(p, data.mistakePenalty)} goal={data.speedTarget} /></div>
    </Strip>
  );
}

function Top({ b }: { b: RtBoard }) {
  const { t } = useI18n();
  const card = (p: RtTop) => (
    <li key={p.rank} className="flex min-w-0 flex-col items-center gap-10 rounded-[calc(5px+var(--u)*12)] bg-white p-8 text-center shadow-[0_1px_4px_#0b3f9a2b] @min-[600px]:flex-row @min-[600px]:text-left">
      <span className="flex shrink-0 items-center gap-6">
        <MedalArt rank={p.rank} className="w-[max(24px,var(--u)*40)]" />
        <Face src={p.photo} name={p.name} className="fs-31 size-[max(38px,var(--u)*62)] border-[1.5px] border-[#6aa5f2]" />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="fs-19 line-clamp-2 leading-tight font-semibold break-words">{plain(p.name)}</span>
        <b className="num fs-27 block leading-tight">{n0(p.points)}</b>
      </span>
    </li>
  );
  return (
    <Strip icon="trophy" title={t("rt.mb.top")} sub={t("rt.mb.topBy")}>
      <div className="grid gap-8 p-10 @min-[600px]:grid-cols-[minmax(0,1fr)_calc(var(--u)*212)]">
        {b.top.length ? <ol className="grid grid-cols-3 gap-10">{b.top.slice(0, 3).map(card)}</ol> : <p className="fs-22 py-12 text-center">{t("rt.noTop")}</p>}
        <p className="flex items-center justify-center gap-14 border-[#0b4fb8]/50 text-center leading-tight @min-[600px]:flex-col @min-[600px]:gap-2 @min-[600px]:border-l">
          <span className="fs-23 flex items-center gap-10 font-semibold"><Line name="people" className="size-48 text-[#0b4fb8]" />{t("rt.mb.avg")}</span>
          <span className="num whitespace-nowrap"><b className="fs-36">{n0(b.team.avgVolume)}</b> <span className="fs-24 font-semibold">{t("rt.pts")}</span></span>
        </p>
      </div>
    </Strip>
  );
}
