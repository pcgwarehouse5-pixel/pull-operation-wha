"use client";

// Dashboard ผลงานหน้าเดียว (รถยก RT / พนักงานจัดงาน OP): อันดับของฉัน (สัปดาห์ + เดือน) · 3 อันดับแรก · ภาพรวมทีม 2 มุม · ความผิดพลาดที่ถูกหัก
import { useState } from "react";
import { FramedPhoto } from "@/components/FramedPhoto";
import { Icon, type IconName } from "@/components/Icon";
import { Puinun } from "@/components/Puinun";
import { Alert, Badge, Button, Empty } from "@/components/ui";
import { useI18n } from "@/i18n";
import type { MsgKey } from "@/i18n/th";
import { moveAnchor, n0, n1, type RtBoard, type RtGroup, type RtPerson, type RtTop, type RtView } from "@/lib/rt-performance";

type Span = "week" | "month";
const MEDAL: Record<number, string> = { 1: "bg-[#f5b800] text-ink", 2: "bg-[#c3ccd9] text-ink", 3: "bg-[#e0a070] text-ink" };
const GROUP_TONE: Record<RtGroup, "green" | "blue" | "amber"> = { star: "green", fast: "blue", busy: "blue", coach: "amber" };
const APPROVE_URL = "https://warehouse-ops-ashy.vercel.app/performance/approve";

export function RtDashboard({ data, busy, onAnchor }: { data: RtView; busy: boolean; onAnchor: (d: string) => void }) {
  const { t, fmt } = useI18n();
  const [span, setSpan] = useState<Span>("week");
  const b = data[span];
  const label = (s: Span) => (s === "week" ? `${fmt.day(data.week.from)} – ${fmt.day(data.week.to)}` : fmt.month(data.month.from.slice(0, 7)));

  return (
    <div className={`space-y-4 transition-opacity ${busy ? "opacity-60" : ""}`} aria-busy={busy}>
      {data.isRt && <MyRanks data={data} span={span} onSpan={setSpan} label={label} />}

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2.5">
        <div className="flex rounded-full bg-white p-1 ring-1 ring-line" role="group" aria-label={t("ls.span")}>
          {(["week", "month"] as Span[]).map((s) => (
            <button key={s} type="button" aria-pressed={span === s} onClick={() => setSpan(s)} className={`min-h-11 rounded-full px-5 text-[15px] font-semibold ${span === s ? "bg-brand text-white" : "text-muted"}`}>
              {t(s === "week" ? "rt.week" : "rt.month")}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" aria-label={t("rt.prev")} disabled={busy} onClick={() => onAnchor(moveAnchor(b, -1, data.today))}><Icon name="back" size={18} /></Button>
          <span className="min-w-44 text-center text-[17px] font-bold text-brand">{label(span)}</span>
          <Button variant="secondary" size="sm" aria-label={t("rt.next")} disabled={busy || b.to >= data.today} onClick={() => onAnchor(moveAnchor(b, 1, data.today))}><Icon name="next" size={18} /></Button>
        </div>
      </div>

      {data.boss && data.pendingOff > 0 && (
        <Alert tone="warning">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{t("rt.pendingBoss", { n: data.pendingOff })}</span>
            <a href={APPROVE_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-bold underline">{t("rt.openApprove")}</a>
          </span>
        </Alert>
      )}

      {!b.hasData ? (
        <Empty pose="docs">{t("rt.noData")}</Empty>
      ) : (
        <>
          <Podium top={b.top} />
          <Team b={b} data={data} />
          {data.isRt && b.me && <Mine p={b.me} data={data} />}
          {b.people && <Everyone people={b.people} />}
        </>
      )}

      <details className="rounded-[18px] bg-white px-4 py-3 text-[14px] leading-relaxed text-ink/85 ring-1 ring-line">
        <summary className="min-h-8 cursor-pointer text-[15px] font-bold text-brand">{t("rt.how")}</summary>
        <ul className="mt-2 list-disc space-y-1.5 pl-5">
          <li>{t("rt.howPoints", { jobs: t(data.team === "op" ? "rt.jobs.op" : "rt.jobs.rt"), off: n0(data.offPerHour) })}</li>
          <li>{t("rt.howSpeed")}</li>
          <li>{t("rt.howRank")}</li>
          <li>{t("rt.howTarget", { s: n1(data.speedTarget), m: n0(data.monthTarget) })}</li>
        </ul>
      </details>
      {data.dataUntil && <p className="px-1 text-[13px] text-muted">{t("rt.until", { t: fmt.dateTime(data.dataUntil) })}</p>}
    </div>
  );
}

/** อันดับของฉัน: เห็นสัปดาห์และเดือนพร้อมกันเสมอ */
function MyRanks({ data, span, onSpan, label }: { data: RtView; span: Span; onSpan: (s: Span) => void; label: (s: Span) => string }) {
  const { t } = useI18n();
  const best = Math.min(data.week.me?.rank ?? 99, data.month.me?.rank ?? 99);
  const up = data[span].me?.up;
  return (
    <section className="overflow-hidden rounded-[22px] bg-[#fff6d6]" aria-label={t("rt.myRank")}>
      <div className="flex items-end gap-2 pr-3 pl-2 sm:pr-5">
        <Puinun pose={best <= 3 ? "happy" : best < 99 ? "run" : "fight"} height={128} className="-mb-1 hidden sm:block" />
        <div className="min-w-0 flex-1 py-3.5 pl-1.5 sm:pl-0">
          <h2 className="mb-2 text-[17px] font-bold text-brand">{t("rt.myRank")}</h2>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {(["week", "month"] as Span[]).map((s) => {
              const me = data[s].me;
              return (
                <button key={s} type="button" aria-pressed={span === s} onClick={() => onSpan(s)} className={`min-w-0 rounded-2xl bg-white p-3 text-left ring-2 ${span === s ? "ring-brand" : "ring-transparent"}`}>
                  <span className="block text-[14px] font-bold text-ink">{t(s === "week" ? "rt.week" : "rt.month")}</span>
                  <span className="block truncate text-[12px] text-muted">{label(s)}</span>
                  {me ? (
                    <>
                      <span className="num mt-1 flex items-baseline gap-1.5">
                        <span className="text-[44px] leading-none font-bold text-brand">{me.rank}</span>
                        <span className="text-[14px] text-muted">{t("rt.ofPeople", { n: me.total })}</span>
                      </span>
                      <span className="num mt-1.5 block text-[16px] font-bold">{t("ls.points", { n: n0(me.points) })}</span>
                      <span className="num block text-[13px] text-ink/80">{me.speedRank ? t("rt.speedRank", { r: me.speedRank, n: data[s].speedRanked }) : t("rt.noSpeedRank")}</span>
                    </>
                  ) : (
                    <span className="mt-2 block text-[14px] leading-snug text-muted">{t("rt.noMine")}</span>
                  )}
                </button>
              );
            })}
          </div>
          {data[span].me && <p className="num mt-2.5 text-[15px] font-semibold">{up ? t("ls.gap", { n: n0(up.gap), r: up.rank }) : t("rt.first")}</p>}
        </div>
      </div>
    </section>
  );
}

function Face({ p, size }: { p: RtTop; size: string }) {
  return (
    <span className={`relative block shrink-0 ${size}`}>
      <span className="grid h-full w-full place-items-center overflow-hidden rounded-full bg-sky text-[24px] font-bold text-brand ring-3 ring-white">
        {p.photo ? <FramedPhoto src={p.photo} /> : [...p.name.replace(/^(นาย|นางสาว|นาง)\s*/, "").replace(/^[เแโใไ]/, "")][0]}
      </span>
      <span className={`num absolute -right-2 -bottom-1.5 grid h-7 w-7 place-items-center rounded-full text-[15px] font-bold ring-2 ring-white ${MEDAL[p.rank] ?? "bg-sky text-brand"}`}>{p.rank}</span>
    </span>
  );
}

function Podium({ top }: { top: RtTop[] }) {
  const { t } = useI18n();
  const max = Math.max(...top.map((p) => p.points), 1);
  return (
    <section className="rounded-[22px] bg-brand p-4 text-white sm:p-5">
      <h2 className="text-[19px] font-bold">{t("rt.top3")}</h2>
      <p className="text-[14px] text-white/80">{t("rt.top3Hint")}</p>
      {top.length === 0 ? (
        <p className="mt-3 text-[15px]">{t("rt.noTop")}</p>
      ) : (
        <ol className="mt-3.5 grid gap-2.5 sm:grid-cols-3 sm:items-end sm:gap-3">
          {top.map((p, i) => (
            <li key={i} className={`flex items-center gap-3.5 rounded-2xl p-3 sm:flex-col sm:px-3 sm:text-center ${i === 0 ? "bg-white text-ink sm:order-2 sm:py-6" : `bg-white/10 sm:py-4 ${i === 1 ? "sm:order-1" : "sm:order-3"}`}`}>
              <Face p={p} size={i === 0 ? "h-[72px] w-[72px] sm:h-24 sm:w-24" : "h-14 w-14 sm:h-[72px] sm:w-[72px]"} />
              <div className="min-w-0 flex-1 sm:w-full">
                <p className="text-[16px] leading-snug font-bold break-words">{p.name}</p>
                <p className={`num leading-tight font-bold ${i === 0 ? "text-[28px] text-brand" : "text-[23px]"}`}>
                  {n0(p.points)} <span className="text-[14px] font-semibold">{t("rt.pts")}</span>
                </p>
                <p className={`num text-[14px] ${i === 0 ? "text-ink/80" : "text-white/90"}`}>{p.speed === null ? t("rt.noSpeed") : t("rt.speedOf", { n: n1(p.speed) })}</p>
                <span className={`mt-1.5 block h-1.5 overflow-hidden rounded-full ${i === 0 ? "bg-paper" : "bg-white/20"}`} aria-hidden="true">
                  <span className="block h-full rounded-full bg-[#f5b800]" style={{ width: `${Math.max(3, (p.points / max) * 100)}%` }} />
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const tone = (pct: number) => (Math.round(pct) >= 100 ? "bg-ok" : pct >= 85 ? "bg-warn" : "bg-bad");

/** แถบเทียบเป้า: เส้นดำ = เป้า (100%) · บอกเป็นตัวเลขด้วยเสมอ ไม่พึ่งสีอย่างเดียว */
function Meter({ icon, title, value, unit, pct, target }: { icon: IconName; title: string; value: string; unit: string; pct: number | null; target: string }) {
  const { t } = useI18n();
  return (
    <div className="rounded-[20px] bg-white p-4 ring-1 ring-line">
      <p className="flex items-center gap-2 text-[15px] font-bold text-brand"><Icon name={icon} size={20} />{title}</p>
      <p className="num mt-1.5 text-[34px] leading-none font-bold">{value} <span className="text-[14px] font-semibold text-muted">{unit}</span></p>
      <div className="relative mt-3 h-3.5 rounded-full bg-paper ring-1 ring-line" aria-hidden="true">
        <span className={`block h-full rounded-full ${tone(pct ?? 0)}`} style={{ width: `${Math.min(100, Math.max(0, ((pct ?? 0) / 125) * 100))}%` }} />
        <span className="absolute -inset-y-1 left-[80%] w-0.5 bg-ink" />
      </div>
      <p className="num mt-2 flex flex-wrap justify-between gap-x-3 text-[14px]">
        <span className="font-bold">{pct === null ? t("common.dash") : t("rt.pct", { n: Math.round(pct) })}</span>
        <span className="text-muted">{target}</span>
      </p>
    </div>
  );
}

function Team({ b, data }: { b: RtBoard; data: RtView }) {
  const { t } = useI18n();
  const { team } = b;
  const jobs: (readonly [MsgKey, number])[] =
    data.team === "op"
      ? [["rt.case", team.pallets.case ?? 0], ["rt.drag", team.pallets.drag ?? 0]]
      : [["rt.receive", team.pallets.receive], ["rt.replen", team.pallets.replen], ["rt.pick", team.pallets.pick]];
  return (
    <section>
      <h2 className="mb-2 px-1 text-[17px] font-bold">{t("rt.team", { team: data.team === "op" ? "OP" : "RT", n: team.people })}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Meter icon="clock" title={t("rt.speed")} value={team.speed === null ? "–" : n1(team.speed)} unit={t("rt.perHour")} pct={team.speed === null ? null : (team.speed / data.speedTarget) * 100} target={t("rt.target", { n: n1(data.speedTarget) })} />
        <Meter icon="box" title={t("rt.volume")} value={n0(team.avgVolume)} unit={t("rt.perPerson")} pct={b.pointsTarget ? (team.avgVolume / b.pointsTarget) * 100 : null} target={t("rt.target", { n: n0(b.pointsTarget) })} />
        <div className={`rounded-[20px] p-4 ring-1 sm:col-span-2 lg:col-span-1 ${team.mistakes ? "bg-[#fdecee] ring-[#f2bcc2]" : "bg-[#e5f5ec] ring-[#b4dfc6]"}`}>
          <p className="flex items-center gap-2 text-[15px] font-bold"><Icon name={team.mistakes ? "alert" : "check"} size={20} />{t("rt.mistakes")}</p>
          <p className="num mt-1.5 text-[34px] leading-none font-bold">{n0(team.mistakes)} <span className="text-[14px] font-semibold">{t("rt.timesUnit")}</span></p>
          <p className="num mt-3 text-[15px] font-bold">{team.mistakes ? t("rt.teamCut", { n: n0(team.penalty) }) : t("rt.noMistakes")}</p>
          <p className="mt-1 text-[14px]">{t("rt.cutRule")}</p>
        </div>
      </div>
      <dl className={`mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[18px] bg-line ring-1 ring-line ${data.team === "op" ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
        {([...jobs, ["rt.offHours", team.offHours]] as const).map(([k, v], i) => (
          <div key={k} className={`bg-white px-4 py-3 ${data.team === "op" && i === 2 ? "col-span-2 sm:col-span-1" : ""}`}>
            <dt className="text-[13px] text-muted">{t(k)}</dt>
            <dd className="num text-[21px] leading-tight font-bold">{k === "rt.offHours" ? n1(v) : n0(v)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** คะแนนของฉันมาจากไหน + ความผิดพลาดที่ถูกหัก + กราฟรายวัน */
function Mine({ p, data }: { p: RtPerson; data: RtView }) {
  const { t, fmt } = useI18n();
  return (
    <section>
      <h2 className="mb-2 px-1 text-[17px] font-bold">{t("rt.mine")}</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-[20px] bg-white p-4 ring-1 ring-line">
          <dl className="num text-[16px]">
            {([["rt.sys", n0(p.systemPoints), ""], ["rt.off", `+${n0(p.offPoints)}`, ""], ["rt.cut", p.penalty ? `−${n0(p.penalty)}` : "0", p.penalty ? "text-bad" : ""]] as const).map(([k, v, c]) => (
              <div key={k} className="flex justify-between gap-3 py-1.5"><dt>{t(k)}</dt><dd className={`font-bold ${c}`}>{v}</dd></div>
            ))}
            <div className="mt-1 flex items-baseline justify-between gap-3 border-t-2 border-ink pt-2">
              <dt className="font-bold">{t("rt.net")}</dt>
              <dd className="text-[28px] leading-none font-bold text-brand">{n0(p.points)}</dd>
            </div>
          </dl>
          {data.team === "op" && <p className="num mt-3 text-[15px] font-semibold">{t("rt.myJobs", { a: n0(p.pallets.case ?? 0), b: n0(p.pallets.drag ?? 0) })}</p>}
          <p className="num mt-3 text-[15px]">{p.speed === null ? t("rt.noSpeed") : t("rt.mySpeed", { n: n1(p.speed), t: n1(data.speedTarget), h: n1(p.hours) })}</p>
          {p.group && <p className="mt-2 rounded-xl bg-sky px-3 py-2 text-[14px] leading-snug">{t(`rt.me.${p.group}`)}</p>}
          {p.mistakes.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {p.mistakes.map((m, i) => (
                <li key={i} className="flex items-start justify-between gap-3 rounded-xl bg-[#fdecee] px-3 py-2 text-[14px] text-[#8f1420]">
                  <span className="min-w-0 break-words">{fmt.day(m.date)} · {m.cause}</span>
                  <span className="num shrink-0 font-bold">−{n0(m.points ?? data.mistakePenalty)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Daily daily={p.daily} />
      </div>
    </section>
  );
}

function Daily({ daily }: { daily: RtPerson["daily"] }) {
  const { t, fmt } = useI18n();
  const [pick, setPick] = useState<string | null>(null);
  const max = Math.max(...daily.map((d) => d.points), 1);
  const cur = daily.find((d) => d.date === pick) ?? daily.at(-1);
  return (
    <div className="flex flex-col rounded-[20px] bg-white p-4 ring-1 ring-line">
      <h3 className="text-[15px] font-bold text-brand">{t("rt.daily")}</h3>
      {!cur ? (
        <p className="mt-2 text-[15px] text-muted">{t("rt.noMine")}</p>
      ) : (
        <>
          <p className="num mt-1 text-[15px]" aria-live="polite">
            <b>{fmt.day(cur.date)}</b> · {t("ls.points", { n: n0(cur.points) })}{cur.speed !== null && <> · {t("rt.speedOf", { n: n1(cur.speed) })}</>}
          </p>
          <div className="mt-3 flex h-40 items-stretch gap-0.5 border-b border-line">
            {daily.map((d) => (
              <button key={d.date} type="button" aria-label={`${fmt.day(d.date)} ${t("ls.points", { n: n0(d.points) })}`} onClick={() => setPick(d.date)} onMouseEnter={() => setPick(d.date)} className="flex min-w-0 flex-1 items-end justify-center">
                <span className={`block w-full max-w-9 rounded-t-[4px] ${d.date === cur.date ? "bg-brand" : "bg-[#8fa3d1]"}`} style={{ height: `${Math.max(2, (d.points / max) * 100)}%` }} />
              </button>
            ))}
          </div>
          <p className="mt-1 flex justify-between text-[12px] text-muted"><span>{fmt.day(daily[0].date)}</span>{daily.length > 1 && <span>{fmt.day(daily.at(-1)!.date)}</span>}</p>
        </>
      )}
    </div>
  );
}

/** ทุกคน (หัวหน้าคลังขึ้นไป) */
function Everyone({ people }: { people: RtPerson[] }) {
  const { t } = useI18n();
  const [sort, setSort] = useState<"points" | "speed">("points");
  const rows = sort === "points" ? people : [...people].sort((a, b) => (a.speedRank ?? 999) - (b.speedRank ?? 999) || a.rank - b.rank);
  const max = Math.max(...people.map((p) => (sort === "points" ? p.points : (p.speed ?? 0))), 1);
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="text-[17px] font-bold">{t("rt.everyone", { n: people.length })}</h2>
        <div className="flex rounded-full bg-white p-1 ring-1 ring-line" role="group" aria-label={t("rt.sort")}>
          {(["points", "speed"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)} className={`min-h-10 rounded-full px-4 text-[14px] font-semibold ${sort === k ? "bg-brand text-white" : "text-muted"}`}>{t(k === "points" ? "rt.byPoints" : "rt.bySpeed")}</button>
          ))}
        </div>
      </div>
      {people.length === 0 ? (
        <p className="rounded-2xl bg-white px-4 py-3 text-[15px] text-muted ring-1 ring-line">{t("rt.noTop")}</p>
      ) : (
        <ol className="overflow-hidden rounded-[18px] bg-white ring-1 ring-line lg:columns-2 lg:gap-0">
          {rows.map((p, i) => {
            const rank = sort === "points" ? p.rank : p.speedRank;
            const v = sort === "points" ? p.points : (p.speed ?? 0);
            return (
              <li key={i} className="flex break-inside-avoid items-center gap-3 border-b border-line px-3 py-2.5">
                <span className={`num grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[16px] font-bold ${(rank && MEDAL[rank]) || "bg-sky text-brand"}`}>{rank ?? "–"}</span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-snug font-semibold">
                    <span className="min-w-0 break-words">{p.name}</span>
                    {p.group && <Badge tone={GROUP_TONE[p.group]}>{t(`rt.g.${p.group}`)}</Badge>}
                  </p>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-paper" aria-hidden="true"><span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Math.max(0, (v / max) * 100))}%` }} /></span>
                  {p.penalty > 0 && <p className="num mt-1 text-[13px] font-semibold text-bad">{t("rt.rowCut", { n: p.mistakes.length, p: n0(p.penalty) })}</p>}
                </div>
                <div className="num w-[5.5rem] shrink-0 text-right leading-tight">
                  <p className="text-[18px] font-bold text-brand">{sort === "points" ? n0(p.points) : p.speed === null ? "–" : n1(p.speed)}</p>
                  <p className="text-[13px] text-muted">{sort === "points" ? (p.speed === null ? "–" : t("rt.speedShort", { n: n1(p.speed) })) : t("ls.points", { n: n0(p.points) })}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
