"use client";

// Dashboard 7 · บริหารจัดการ OT (หน้าภาพรวม) ตามภาพออกแบบของผู้ใช้ · กดตำแหน่งเพื่อเปิดหน้ารายตำแหน่ง
import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { DashTabs, useDashCards } from "@/components/dash/DashKit";
import { Icon, type IconName } from "@/components/Icon";
import { MonthChart } from "@/components/ot/OtCharts";
import { Crowd, IconTile, InfoTip, Kpi, OtHeader, OtPanel, PeriodPills, PickBox, PositionPic, Rank, Ring, positionLabel } from "@/components/ot/OtKit";
import { Alert, Empty, Loading } from "@/components/ui";
import { useI18n } from "@/i18n";
import { byPosition, byWarehouse, DEFAULT_LIMITS, filterPeople, filterRows, fmtOt, fmtPer, fullWeeks, monthTrend, otPeriod, positionOf, rangeText, riskCount, summarize, topPositions, trendMonths, warehouseTone, type OtGroup } from "@/lib/ot-dashboard";
import { setOtView, useOtBase, useOtRefresh, useOtRows, useOtView, useOtWarehouses } from "@/lib/ot-dashboard-data";
import { todayIso } from "@/lib/shifts";
import type { Warehouse } from "@/lib/types";

const DETAIL = "/dashboard/ot/position";
const BAR = { high: "bg-[#ff3b45]", mid: "bg-[#ffb800]", low: "bg-[#3cbf6c]" };

export default function OtDashboardPage() {
  const { t } = useI18n();
  const cards = useDashCards();
  const view = useOtView();
  const whs = useOtWarehouses();
  const [today] = useState(todayIso);
  const { stamp, refresh } = useOtRefresh();
  const { base, err: baseErr } = useOtBase(whs, today, stamp);
  const p = otPeriod(view.period, today, view.custom ?? undefined);
  const need = fullWeeks(p.from, p.to, today);
  const main = useOtRows(whs, need.from, need.to, today, stamp);
  // กราฟรายเดือนโหลดต่อหลังตัวเลขหลัก (ย้อนหลังไม่เกิน 6 เดือน)
  const months = base ? trendMonths(today, base.goLive) : [];
  const history = useOtRows(base ? whs : [], `${months[0] ?? today.slice(0, 7)}-01`, today, today, stamp);

  const err = baseErr || main.err || history.err;
  const wh = whs.some((w) => w.id === view.wh) ? view.wh : "";
  const limits = base?.limits(p.to) ?? DEFAULT_LIMITS;
  const ready = base && main.rows ? { people: base.people, rows: main.rows } : null;
  const f = { wh, position: view.position };
  const sum = ready && summarize(filterRows(ready.rows, f), filterPeople(ready.people, f), p.from, p.to);
  const risk = ready && riskCount(filterRows(ready.rows, f), p.from, p.to, limits);
  // เทียบคลังไม่ใช้ตัวกรองคลัง · อันดับตำแหน่งไม่ใช้ตัวกรองตำแหน่ง
  const samePos = { position: view.position };
  const whList = ready && byWarehouse(filterRows(ready.rows, samePos), filterPeople(ready.people, samePos), p.from, p.to);
  const whAvg = ready && summarize(filterRows(ready.rows, samePos), filterPeople(ready.people, samePos), p.from, p.to).perPerson;
  const positions = ready && byPosition(filterRows(ready.rows, { wh }), filterPeople(ready.people, { wh }), p.from, p.to);
  const top = positions && topPositions(positions);
  const trend = base && history.rows ? monthTrend(filterRows(history.rows, f), filterPeople(base.people, f), months, today, base.goLive) : null;

  const posNames = [...new Set((base?.people ?? []).map(positionOf))].sort((a, b) => a.localeCompare(b, "th"));
  const v = (x: ReactNode) => (sum ? x : "–");
  const whName = wh ? (whs.find((w) => w.id === wh)?.code ?? "") : "ทุกคลัง";
  const overTitle = `เกินเกณฑ์ ${limits.limit} ชม./สัปดาห์`;
  const summary: { icon: IconName; tone: "blue" | "teal" | "red" | "orange" | "purple"; label: string; value: ReactNode; unit: string }[] = [
    { icon: "chart", tone: "blue", label: "ชั่วโมง OT", value: v(fmtOt(sum?.hours ?? 0)), unit: "ชม." },
    { icon: "users", tone: "teal", label: "เฉลี่ยต่อคน", value: v(fmtPer(sum?.perPerson ?? null)), unit: "ชม." },
    { icon: "alert", tone: "red", label: `เกิน ${limits.limit} ชม./สัปดาห์`, value: risk ? risk.over : "–", unit: "คน" },
    { icon: "clipboard", tone: "orange", label: "รออนุมัติ", value: v(fmtOt(sum?.pending ?? 0)), unit: "รายการ" },
    { icon: "coins", tone: "purple", label: "OT อัตรา 2 – 3 เท่า", value: v(Math.round(sum?.highShare ?? 0)), unit: "%" },
  ];

  return (
    <AppShell title={t("nav.ot-dashboard")} minRole="supervisor" wide="full">
      {cards.length > 1 && <DashTabs cards={cards} />}
      <div className="@container">
        <OtHeader
          title="Dashboard บริหารจัดการ OT คลังสินค้า"
          sub="ภาพรวมการใช้กำลังคนล่วงเวลา (Overtime)"
          at={main.at}
          busy={!err && !main.rows}
          onRefresh={refresh}
          tools={
            <div className="flex w-full flex-wrap gap-3 @2xl:w-auto @2xl:flex-1 @min-[60rem]:flex-none">
              <PickBox icon="warehouse" label="คลังสินค้า" value={wh} onChange={(x) => setOtView({ wh: x })} options={[{ value: "", label: "ทุกคลัง" }, ...whs.map((w) => ({ value: w.id, label: w.name }))]} />
              <PickBox icon="users" label="ตำแหน่ง" value={view.position} onChange={(x) => setOtView({ position: x })} options={[{ value: "", label: "ทั้งหมด" }, ...posNames.map((x) => ({ value: x, label: positionLabel(x) }))]} />
            </div>
          }
        >
          <PeriodPills view={view} today={today} />
        </OtHeader>

        {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
        {!whs.length ? <Empty>ไม่มีคลังที่ดูแล</Empty> : (
          <>
            <div className="mb-3.5 grid grid-cols-2 gap-2.5 @2xl:grid-cols-3 @min-[60rem]:grid-cols-[1.13fr_1fr_1.1fr_1fr_1.16fr] @min-[60rem]:gap-3">
              <div className="col-span-2 grid @2xl:col-span-1">
                <Kpi icon="clock" tone="blue" title="ชั่วโมง OT" sub="(อนุมัติแล้ว)" value={v(fmtOt(sum?.hours ?? 0))} unit="ชม." note={<><Icon name="users" size={20} className="shrink-0 text-[#4b8df5]" /> พนักงานทั้งหมด {v(fmtOt(sum?.people ?? 0))} คน ({wh ? whName : `${whs.length} คลัง`})</>} />
              </div>
              <Kpi icon="users" tone="teal" title="OT เฉลี่ยต่อคน" value={v(fmtPer(sum?.perPerson ?? null))} unit="ชม." />
              <Kpi icon="alert" tone="red" title={overTitle} value={risk ? risk.over : "–"} unit="คน" extra={<Crowd />} href={DETAIL} onClick={() => setOtView({ detail: view.position, focus: "over" })} hint="ดูรายชื่อคนที่เกินเกณฑ์" />
              <Kpi icon="clipboard" tone="orange" title="รายการรออนุมัติ" value={v(fmtOt(sum?.pending ?? 0))} unit="รายการ" href="/ot" hint="ไปหน้าอนุมัติ OT" />
              <Kpi icon="coins" tone="purple" title="สัดส่วน OT อัตรา 2 – 3 เท่า" value={v(Math.round(sum?.highShare ?? 0))} unit="%" extra={<Ring pct={sum?.highShare ?? null} className="h-12 w-12 @min-[60rem]:h-[clamp(40px,4cqi,72px)] @min-[60rem]:w-[clamp(40px,4cqi,72px)]" />} />
            </div>

            <div className="mb-4 grid grid-cols-[minmax(0,1fr)] gap-3 @min-[52rem]:grid-cols-2 @min-[72rem]:grid-cols-[minmax(0,1.06fr)_minmax(0,1.6fr)_minmax(0,1.32fr)]">
              <OtPanel icon="warehouse" title="เปรียบเทียบ OT รายคลัง" suffix={p.label} sub="OT เฉลี่ยต่อคน (ชม./คน)" className="@min-[52rem]:order-2 @min-[72rem]:order-1">
                {!whList ? !err && <Loading /> : (
                  <ul className="space-y-2.5">
                    {whs.map((w) => <WarehouseCard key={w.id} w={w} g={whList.find((x) => x.key === w.id)} max={Math.max(...whList.map((x) => x.perPerson), 0.01)} avg={whAvg} on={wh === w.id} />)}
                  </ul>
                )}
                <p className="flex flex-wrap gap-x-3 pt-2.5 text-[12.5px] text-muted">
                  <span>เทียบค่าเฉลี่ยทุกคลัง:</span>
                  {([["high", "สูงกว่า"], ["mid", "ใกล้เคียง"], ["low", "ต่ำกว่า"]] as const).map(([k, x]) => <span key={k} className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-full ${BAR[k]}`} />{x}</span>)}
                </p>
              </OtPanel>

              <OtPanel icon="chart" title="แนวโน้มการใช้ OT รายเดือน" suffix={view.position ? `${whName} · ${positionLabel(view.position)}` : whName} className="@min-[52rem]:order-1 @min-[52rem]:col-span-2 @min-[72rem]:order-2 @min-[72rem]:col-span-1">
                {!trend ? !err && <Loading /> : <MonthChart months={trend} />}
              </OtPanel>

              <OtPanel
                icon="users"
                title="OT สูงสุด ตามตำแหน่ง"
                suffix={p.label}
                sub="เรียงลำดับจาก ชั่วโมง OT ต่อคน (ชม./คน)"
                className="@min-[52rem]:order-3"
                extra={
                  <InfoTip label="วิธีนับตัวเลขในหน้านี้">
                    ช่วง {rangeText(p.from, p.to)} · ชั่วโมง OT นับเฉพาะที่อนุมัติแล้ว รวมชั่วโมงที่มาทำงานวันหยุด · ตัวหารคือคนที่ทำงานอยู่ รวมคนที่ลาออกแล้วแต่มี OT ในช่วงนี้ · คนเกินเกณฑ์คิดจากสัปดาห์ที่ทำมากที่สุด (จันทร์-อาทิตย์) และนับรายการที่ยังรออนุมัติด้วย เพราะทำงานไปแล้ว
                  </InfoTip>
                }
              >
                {!top ? !err && <Loading /> : !top.rows.length ? <Empty>ไม่มีข้อมูลในช่วงนี้</Empty> : (
                  <table className="w-full border-collapse text-[clamp(13px,1.03cqi,17px)]">
                    <thead>
                      <tr className="text-[0.92em] leading-tight">
                        <th className="rounded-l-lg bg-[#dce8fb] px-1 py-2">ลำดับ</th>
                        <th className="bg-[#dce8fb] px-1 py-2">ตำแหน่ง</th>
                        <th className="bg-[#dce8fb] px-1 py-2">ชั่วโมง OT รวม (ชม.)</th>
                        <th className="bg-[#dce8fb] px-1 py-2">พนักงาน (คน)</th>
                        <th className="rounded-t-lg bg-[#0b63f0] px-1 py-2 font-semibold text-white">ชั่วโมง OT ต่อคน (ชม./คน)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {top.rows.map((g, i) => <PositionRow key={g.key} no={i + 1} g={g} />)}
                      {top.other && <PositionRow no={top.rows.length + 1} g={top.other} />}
                    </tbody>
                  </table>
                )}
                <Link href={DETAIL} onClick={() => setOtView({ detail: "", focus: "" })} className="mt-auto ml-auto flex min-h-11 items-center gap-4 self-end rounded-full border-2 border-[#0b63f0] bg-white px-5 text-[clamp(14px,1.1cqi,18px)] font-bold text-[#0b4fc4] hover:bg-[#eaf2ff]">
                  ดูรายละเอียดรายตำแหน่งทั้งหมด <Icon name="arrow" size={22} />
                </Link>
              </OtPanel>
            </div>

            {/* แถบสรุปด้านล่าง: ปุยนุ่นถือแท็บเล็ต */}
            <section aria-label="สรุปภาพรวม" className="relative mt-9 flex flex-wrap items-center gap-x-3 gap-y-3 rounded-[22px] border border-[#cfe0fb] bg-linear-to-b from-[#edf4ff] to-white p-3 shadow-[0_8px_20px_-16px_rgb(4_25_74/0.8)] @min-[60rem]:flex-nowrap">
              <div className="relative flex w-full items-center @min-[60rem]:w-[26%]">
                <Image src="/mascot/dog-tablet.webp" alt="" width={520} height={487} className="pointer-events-none absolute bottom-[-14px] left-[-6px] z-10 w-[132px] @min-[60rem]:w-[clamp(118px,11.2cqi,188px)]" />
                <h2 className="flex min-h-[4.2rem] w-full items-center rounded-full bg-linear-to-r from-[#0a3a9e] to-[#032372] pr-3 pl-[128px] text-[clamp(15px,1.4cqi,25px)] leading-tight font-bold text-white @min-[60rem]:min-h-[clamp(56px,4.9cqi,82px)] @min-[60rem]:pl-[clamp(112px,10.8cqi,182px)]">สรุปภาพรวม ({p.label})</h2>
              </div>
              <dl className="grid flex-1 grid-cols-2 gap-x-2 gap-y-3 @2xl:grid-cols-3 @min-[60rem]:grid-cols-5 @min-[60rem]:gap-x-0 @min-[60rem]:divide-x @min-[60rem]:divide-[#b9cdee]">
                {summary.map((x, i) => (
                  <div key={x.label} className="flex min-w-0 items-center gap-2.5 px-1.5 @min-[60rem]:justify-center">
                    {i === 0
                      ? <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-4 border-[#0b9a45] text-[#0b9a45] @min-[60rem]:h-[clamp(38px,3.6cqi,60px)] @min-[60rem]:w-[clamp(38px,3.6cqi,60px)]"><svg viewBox="0 0 24 24" className="h-[70%] w-[70%]" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-9M15 6h6v6" /></svg></span>
                      : <IconTile icon={x.icon} tone={x.tone} className="h-10 w-10 @min-[60rem]:h-[clamp(38px,3.6cqi,60px)] @min-[60rem]:w-[clamp(38px,3.6cqi,60px)]" />}
                    <div className="min-w-0">
                      <dt className={`text-[clamp(12.5px,1.05cqi,18px)] leading-tight font-semibold ${x.tone === "red" ? "text-[#c40e23]" : ""}`}>{x.label}</dt>
                      <dd className={`num leading-tight font-bold whitespace-nowrap ${{ blue: "text-[#0b63f0]", teal: "text-[#0b63f0]", red: "text-[#e00f28]", orange: "text-[#d15f00]", purple: "text-[#5b22cf]" }[x.tone]}`}>
                        <span className="text-[clamp(20px,1.9cqi,32px)]">{x.value}</span><span className="text-[clamp(13px,1.25cqi,21px)]">{x.unit === "%" ? "%" : ` ${x.unit}`}</span>
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

function WarehouseCard({ w, g, max, avg, on }: { w: Warehouse; g?: OtGroup; max: number; avg: number | null; on: boolean }) {
  const per = g?.perPerson ?? 0;
  const tag = w.code.replace(/^WH0?/i, "");
  return (
    <li>
      <button type="button" aria-pressed={on} title={on ? "กดอีกครั้งเพื่อดูทุกคลัง" : `ดูเฉพาะ ${w.name}`} onClick={() => setOtView({ wh: on ? "" : w.id })} className={`flex w-full items-center gap-2.5 rounded-2xl border bg-white p-2 text-left shadow-[0_5px_12px_-10px_rgb(4_25_74/0.8)] hover:bg-[#f5f9ff] ${on ? "border-[#0b63f0] ring-2 ring-[#0b63f0]" : "border-[#d8e5fa]"}`}>
        <span className="relative block w-[32%] max-w-[122px] min-w-[76px] shrink-0 overflow-hidden rounded-[10px]" aria-hidden="true">
          <Image src="/mascot/wh-building.webp" alt="" width={560} height={341} className="block w-full" />
          <span className="absolute top-[17%] right-[24%] -skew-y-[8deg] text-[clamp(10px,0.95cqi,16px)] leading-none font-extrabold text-[#1d12f0]">{tag}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="text-[clamp(17px,1.65cqi,27px)] leading-tight font-bold">{w.code}</span>
            <span className="num leading-tight font-bold whitespace-nowrap"><span className="text-[clamp(18px,1.75cqi,29px)]">{fmtPer(per)}</span> <span className="text-[clamp(12.5px,1.05cqi,17px)]">ชม./คน</span></span>
          </span>
          <span className="num block text-[clamp(12.5px,0.9cqi,16px)] leading-snug">พนักงาน {fmtOt(g?.people ?? 0)} คน | OT รวม {fmtOt(g?.hours ?? 0)} ชม.</span>
          <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-[#cdd5e4]"><span className={`block h-full rounded-full ${BAR[warehouseTone(per, avg)]}`} style={{ width: `${per > 0 ? Math.max(3, (per / max) * 86) : 0}%` }} /></span>
        </span>
      </button>
    </li>
  );
}

function PositionRow({ no, g }: { no: number; g: OtGroup & { count?: number } }) {
  const cell = "border-b border-[#dbe5f5] px-1 py-1";
  return (
    <tr className="hover:bg-[#f2f7ff]">
      <td className={`${cell} text-center`}><Rank no={no} /></td>
      <td className={cell}>
        <Link href={DETAIL} onClick={() => setOtView({ detail: g.key, focus: "" })} className="flex min-h-9 items-center gap-2 font-semibold underline-offset-4 hover:underline">
          <PositionPic position={g.key} className="hidden h-6 w-7 @sm:block" /> <span className="min-w-0">{g.count ? `อื่น ๆ (${g.count} ตำแหน่ง)` : positionLabel(g.key)}</span>
        </Link>
      </td>
      <td className={`num ${cell} text-center font-semibold whitespace-nowrap text-[#e00f28]`}>{fmtOt(g.hours)} ชม.</td>
      <td className={`num ${cell} border-l border-l-[#dbe5f5] text-center font-semibold whitespace-nowrap`}>{fmtOt(g.people)} คน</td>
      <td className={`num ${cell} bg-[#ffeef0] text-center text-[1.25em] font-bold text-[#e00f28]`}>{fmtPer(g.perPerson)}</td>
    </tr>
  );
}
