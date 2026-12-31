"use client";

// Dashboard 7 (หน้าเจาะรายตำแหน่ง) เปิดจากหน้าภาพรวม OT ตามภาพออกแบบของผู้ใช้
// ตารางแสดงรหัสพนักงานอย่างเดียว (PDPA) กดที่แถวจึงจะเห็นชื่อและชั่วโมงรายสัปดาห์
import Image from "next/image";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Icon, type IconName } from "@/components/Icon";
import { RateDonut, SliceChart } from "@/components/ot/OtCharts";
import { Delta, InfoTip, Kpi, OtHeader, OtPanel, PeriodPills, PickBox, PositionPic, Rank, Ring, positionLabel } from "@/components/ot/OtKit";
import { Alert, Empty, Loading } from "@/components/ui";
import { useI18n } from "@/i18n";
import { change, comparable, daysBetween, DEFAULT_LIMITS, employees, filterPeople, filterRows, fmtOt, fmtPer, fullWeeks, otPeriod, positionOf, rangeText, riskCount, riskOf, SHIFT_KIND, slices, summarize, type OtEmployee, type OtLimits, type Risk, type ShiftKind } from "@/lib/ot-dashboard";
import { loadOtName, setOtView, useOtBase, useOtRefresh, useOtRows, useOtView, useOtWarehouses } from "@/lib/ot-dashboard-data";
import { todayIso } from "@/lib/shifts";
import { useOptions } from "@/lib/useOptions";

const FIRST = 10;

export default function OtPositionPage() {
  const { t } = useI18n();
  const view = useOtView();
  const whs = useOtWarehouses();
  const types = useOptions(["employment_type"]).employment_type ?? [];
  const [today] = useState(todayIso);
  const [type, setType] = useState("");
  const [shift, setShift] = useState<ShiftKind | "">("");
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const { stamp, refresh } = useOtRefresh();
  const { base, err: baseErr } = useOtBase(whs, today, stamp);
  const p = otPeriod(view.period, today, view.custom ?? undefined);
  const need = fullWeeks(p.from, p.to, today);
  const main = useOtRows(whs, p.prevFrom < need.from ? p.prevFrom : need.from, need.to, today, stamp);

  const err = baseErr || main.err;
  const wh = whs.some((w) => w.id === view.wh) ? view.wh : "";
  const pos = view.detail;
  const limits = base?.limits(p.to) ?? DEFAULT_LIMITS;
  const goLive = base?.goLive ?? null;
  const same = { wh, position: pos, type };
  const rows = main.rows && filterRows(main.rows, same); // ทุกกะ (ใช้คิดความเสี่ยงทั้งสัปดาห์)
  const shown = rows && filterRows(rows, { shift });
  const people = base && filterPeople(base.people, same);
  const sum = shown && people ? summarize(shown, people, p.from, p.to, !!shift) : null;
  const before = shown && people && comparable(p.prevFrom, goLive) ? summarize(shown, people, p.prevFrom, p.prevTo).hours : 0;
  const rising = sum ? change(sum.hours, before) : null;
  const staff = shown && rows && base ? employees(shown, rows, p, limits, goLive) : null;
  const risk = !staff || !rows ? null : shift ? { over: staff.filter((e) => e.risk === "over").length, near: staff.filter((e) => e.risk === "near").length } : riskCount(rows, p.from, p.to, limits);
  const code = q.trim().toLowerCase();
  const found = staff?.filter((e) => (!code || e.code.toLowerCase().includes(code)) && (!view.focus || (view.focus === "rising" ? (e.change ?? 0) > 0 : e.risk === view.focus))) ?? [];
  const sorted = view.focus === "rising" ? [...found].sort((a, b) => (b.change ?? 0) - (a.change ?? 0)) : found;
  const visible = all || code ? sorted : sorted.slice(0, FIRST);

  const posNames = [...new Set((base?.people ?? []).filter((x) => !wh || x.wh === wh).map(positionOf))].sort((a, b) => a.localeCompare(b, "th"));
  if (pos && !posNames.includes(pos)) posNames.push(pos);
  const typeName = (x: string | null) => types.find((o) => o.value === x)?.label.replace(/^(พนักงาน|คนงาน)/, "") || x || "–";
  const codeOf = (id: string) => whs.find((w) => w.id === id)?.code ?? "";
  const whName = wh ? codeOf(wh) : "ทุกคลัง";
  const short = pos || "ทุกตำแหน่ง";
  const v = (x: ReactNode) => (sum ? x : "–");
  const weekly = daysBetween(p.from, p.to) > 7;

  // มาจากการ์ด "เกินเกณฑ์" ของหน้าภาพรวม หรือกดการ์ดด้านล่าง: เลื่อนไปที่ตาราง
  const jump = (focus: typeof view.focus) => {
    setOtView({ focus: view.focus === focus ? "" : focus });
    setAll(false);
    setOpen("");
    list.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <AppShell title={t("nav.ot-dashboard")} back="/dashboard/ot" minRole="supervisor" wide="full">
      <div className="@container">
        <OtHeader
          title="Detail OT รายตำแหน่ง – รายพนักงาน"
          sub="วิเคราะห์สาเหตุและติดตามการใช้ OT เชิงลึก"
          at={main.at}
          busy={!err && !main.rows}
          onRefresh={refresh}
          tools={
            <Link href="/dashboard/ot" onClick={() => setOtView({ focus: "" })} className="flex min-h-11 items-center gap-3 rounded-full border-2 border-white/90 px-5 text-[clamp(14px,1.25cqi,21px)] font-bold hover:bg-white/12">
              <Icon name="arrow" size={24} className="rotate-180" /> กลับหน้าภาพรวม OT
            </Link>
          }
        />

        <section aria-label="ตัวกรอง" className="mb-3.5 flex flex-wrap items-end gap-x-4 gap-y-3 rounded-[18px] border border-[#cfe0fb] bg-white px-3.5 py-3 shadow-[0_8px_20px_-16px_rgb(4_25_74/0.8)]">
          <div className="flex max-w-full items-center gap-2.5 @min-[60rem]:w-full @min-[84rem]:w-auto">
            <span className="hidden items-center gap-2 text-[clamp(14px,1.05cqi,17.5px)] font-semibold whitespace-nowrap @2xl:flex"><Icon name="calendar" size={30} className="text-[#0b63f0]" /> ช่วงเวลา</span>
            <PeriodPills view={view} today={today} outlined />
          </div>
          <div className="flex min-w-0 flex-[1_1_34rem] flex-wrap items-end gap-3">
            <PickBox side icon="warehouse" label="คลังสินค้า" value={wh} onChange={(x) => setOtView({ wh: x })} options={[{ value: "", label: "ทุกคลัง" }, ...whs.map((w) => ({ value: w.id, label: w.name }))]} />
            <PickBox side icon="box" label="ตำแหน่ง" value={pos} onChange={(x) => setOtView({ detail: x })} options={[{ value: "", label: "ทุกตำแหน่ง" }, ...posNames.map((x) => ({ value: x, label: positionLabel(x) }))]} />
            <PickBox side icon="users" label="ประเภทพนักงาน" value={type} onChange={setType} options={[{ value: "", label: "ทั้งหมด" }, ...types.map((o) => ({ value: o.value, label: o.label }))]} />
            <PickBox side icon="clock" label="กะ (ตามเวลาเข้างาน)" value={shift} onChange={(x) => setShift(x as ShiftKind | "")} options={[{ value: "", label: "ทั้งหมด" }, ...Object.entries(SHIFT_KIND).map(([value, label]) => ({ value, label }))]} />
            <label className="relative flex min-w-0 flex-1 basis-[10.5rem] items-center">
              <Icon name="search" size={21} className="pointer-events-none absolute left-3 text-[#17376c]" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหารหัสพนักงาน" aria-label="ค้นหารหัสพนักงาน" className="min-h-11 w-full rounded-xl border border-[#a9c1ea] bg-white pr-2 pl-10 text-[15px] @min-[60rem]:min-h-9" />
            </label>
          </div>
        </section>

        {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}

        <div className="mb-3.5 grid grid-cols-2 gap-2.5 @2xl:grid-cols-3 @min-[68rem]:grid-cols-[1.55fr_0.88fr_1.16fr_1.1fr_1.12fr_1.3fr]">
          <section className="col-span-2 flex min-w-0 items-center gap-3 rounded-2xl border border-[#cfe0fb] bg-white p-3 shadow-[0_8px_18px_-14px_rgb(4_25_74/0.75)] @2xl:col-span-1">
            <span className="grid h-[clamp(58px,5.4cqi,90px)] w-[clamp(64px,6.2cqi,104px)] shrink-0 place-items-center rounded-2xl bg-linear-to-br from-[#ffc62e] to-[#f7a900]">
              {pos ? <PositionPic position={pos} className="h-[74%] w-[74%]" /> : <Icon name="users" size={44} className="text-[#17204a]" />}
            </span>
            <div className="min-w-0">
              <h2 className="text-[clamp(19px,1.9cqi,32px)] leading-tight font-bold">{pos ? positionLabel(pos) : "ทุกตำแหน่ง"}</h2>
              <p className="text-[clamp(13.5px,1.12cqi,20px)] leading-snug">ภาพรวม{p.key === "custom" ? " " : ""}{p.label} ({whName})</p>
            </div>
          </section>
          <Kpi compact icon="users" tone="teal" title="พนักงาน" value={v(fmtOt(sum?.people ?? 0))} unit="คน" />
          <Kpi compact icon="clock" tone="blue" title="ชั่วโมง OT รวม" value={v(fmtOt(sum?.hours ?? 0))} unit="ชม." />
          <Kpi compact icon="users" tone="teal" title="OT เฉลี่ยต่อคน" value={v(fmtPer(sum?.perPerson ?? null))} unit="ชม." />
          <Kpi compact icon="alert" tone="red" title={`เกิน ${limits.limit} ชม./สัปดาห์`} value={risk ? risk.over : "–"} unit="คน" />
          <div className="col-span-2 grid @2xl:col-span-1">
            <Kpi compact icon="coins" tone="purple" title="สัดส่วน OT อัตรา 2 – 3 เท่า" value={v(Math.round(sum?.highShare ?? 0))} unit="%" extra={<Ring pct={sum?.highShare ?? null} className="h-12 w-12 @min-[68rem]:h-[clamp(40px,3.8cqi,64px)] @min-[68rem]:w-[clamp(40px,3.8cqi,64px)]" />} />
          </div>
        </div>

        <div className="mb-3.5 grid grid-cols-[minmax(0,1fr)] gap-3 @min-[66rem]:grid-cols-[minmax(0,0.41fr)_minmax(0,1fr)]">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 @min-[44rem]:grid-cols-2 @min-[66rem]:grid-cols-[minmax(0,1fr)]">
            <OtPanel icon="coins" title="สัดส่วนชั่วโมง OT ตามอัตรา">
              {!sum ? !err && <Loading /> : sum.hours ? <RateDonut sum={sum} /> : <Empty>ยังไม่มี OT ที่อนุมัติในช่วงนี้</Empty>}
            </OtPanel>
            <OtPanel icon="chart" title={`แนวโน้ม OT ${pos ? `ตำแหน่ง ${pos}` : "ทุกตำแหน่ง"}`} suffix={weekly ? "รายสัปดาห์" : "รายวัน"}>
              {!shown ? !err && <Loading /> : <SliceChart list={slices(shown, p.from, p.to)} />}
            </OtPanel>
          </div>

          <div ref={list} className="grid min-w-0 scroll-mt-20">
            <OtPanel
              icon="users"
              title="รายชื่อพนักงาน – จัดอันดับชั่วโมง OT ต่อคน"
              suffix={pos ? positionLabel(pos).replace(/ \((.*)\)$/, " : $1") : "ทุกตำแหน่ง"}
              extra={
                <InfoTip label="วิธีดูตาราง">
                  ชั่วโมง OT รวม = ที่อนุมัติแล้วในช่วง {rangeText(p.from, p.to)} · สถานะดูจากสัปดาห์ที่ทำมากที่สุดของคนนั้น (จันทร์-อาทิตย์ รวมที่รออนุมัติ): มากกว่า {limits.limit} ชม. = เกินเกณฑ์, ตั้งแต่ {limits.near} ชม. = ใกล้เกณฑ์ · แนวโน้มเทียบ {rangeText(p.prevFrom, p.prevTo)} · เปลี่ยนเกณฑ์ได้ที่ ตั้งค่า → กฎและอัตรา → OT
                </InfoTip>
              }
            >
              {view.focus && (
                <p className="mb-2 flex flex-wrap items-center gap-2 text-[14px]">
                  <span className="rounded-full bg-[#dce8fb] px-3 py-1 font-semibold">แสดงเฉพาะ: {view.focus === "over" ? `เกิน ${limits.limit} ชม./สัปดาห์` : view.focus === "near" ? "ใกล้เกณฑ์" : "OT เพิ่มขึ้น"} ({sorted.length} คน)</span>
                  <button type="button" onClick={() => setOtView({ focus: "" })} className="min-h-11 px-2 font-semibold text-[#0b4fc4] underline underline-offset-4">ดูทุกคน</button>
                </p>
              )}
              {!staff ? !err && <Loading /> : !sorted.length ? <Empty>{code ? "ไม่พบรหัสพนักงานนี้" : view.focus ? "ไม่มีพนักงานในกลุ่มนี้" : "ยังไม่มี OT ในช่วงนี้"}</Empty> : (
                <table className="w-full border-collapse text-center text-[clamp(13px,1.05cqi,17.5px)]">
                  <thead>
                    <tr className="bg-[#dce8fb] text-[0.94em] leading-tight">
                      <th className="rounded-l-xl px-1 py-2.5">ลำดับ</th>
                      <th className="px-1 py-2.5">รหัสพนักงาน</th>
                      <th className="hidden px-1 py-2.5 @2xl:table-cell">คลัง</th>
                      <th className="hidden px-1 py-2.5 @2xl:table-cell">ประเภทพนักงาน</th>
                      <th className="px-1 py-2.5">ชั่วโมง OT รวม <span className="block text-[0.85em] font-medium">(ชม.)</span></th>
                      <th className="hidden px-1 py-2.5 @2xl:table-cell">OT เฉลี่ย/สัปดาห์ <span className="block text-[0.85em] font-medium">(ชม./สัปดาห์)</span></th>
                      <th className="px-1 py-2.5">สถานะ<span className="hidden @2xl:inline">ความเสี่ยง</span></th>
                      <th className="rounded-r-xl px-1 py-2.5 @max-md:hidden">แนวโน้ม{p.versus}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((e, i) => {
                      const cell = "border-b border-[#dbe5f5] px-1 py-1";
                      const on = open === e.id;
                      return (
                        <Fragment key={e.id}>
                          <tr className={on ? "bg-[#f2f7ff]" : "hover:bg-[#f2f7ff]"}>
                            <td className={cell}><Rank no={i + 1} /></td>
                            <td className={`${cell} border-l border-l-[#dbe5f5]`}>
                              <button type="button" aria-expanded={on} onClick={() => setOpen(on ? "" : e.id)} className="num inline-flex min-h-10 items-center gap-1 font-semibold underline-offset-4 hover:underline @min-[60rem]:min-h-8" title="ดูชื่อและชั่วโมงรายสัปดาห์">
                                {e.code} <Icon name="next" size={14} className={`text-[#0b63f0] ${on ? "-rotate-90" : "rotate-90"}`} />
                              </button>
                            </td>
                            <td className={`${cell} hidden @2xl:table-cell`}>{codeOf(e.wh)}</td>
                            <td className={`${cell} hidden @2xl:table-cell`}>{typeName(e.type)}</td>
                            <td className={`num ${cell} border-l border-l-[#dbe5f5] text-[1.18em] font-bold text-[#e00f28]`}>{e.hours.toFixed(1)}</td>
                            <td className={`num ${cell} hidden border-l border-l-[#dbe5f5] text-[1.12em] font-bold @2xl:table-cell`}>{e.perWeek.toFixed(1)}</td>
                            <td className={`${cell} border-l border-l-[#dbe5f5]`}><RiskPill risk={e.risk} peak={e.peak?.hours ?? 0} /></td>
                            <td className={`${cell} border-l border-l-[#dbe5f5] @max-md:hidden`}><Delta value={e.change} /></td>
                          </tr>
                          {on && <tr><td colSpan={8} className="border-b border-[#dbe5f5] bg-[#f2f7ff] px-3 py-3 text-left"><Person e={e} limits={limits} wh={codeOf(e.wh)} type={typeName(e.type)} versus={p.versus} /></td></tr>}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {!code && sorted.length > FIRST && (
                <button type="button" onClick={() => setAll((x) => !x)} className="mx-auto mt-3 min-h-11 rounded-full border-2 border-[#0b63f0] px-5 text-[15px] font-bold text-[#0b4fc4] hover:bg-[#eaf2ff]">
                  {all ? `แสดงแค่ ${FIRST} อันดับแรก` : `ดูทั้งหมด ${sorted.length} คน`}
                </button>
              )}
            </OtPanel>
          </div>
        </div>

        <section aria-label="ประเด็นที่ควรติดตาม" className="grid gap-3 rounded-[22px] border border-[#cfe0fb] bg-linear-to-b from-[#edf4ff] to-white p-3 shadow-[0_8px_20px_-16px_rgb(4_25_74/0.8)] @min-[62rem]:grid-cols-[1fr_1.05fr_1fr_1.05fr]">
          <h2 className="flex min-h-14 items-center justify-center gap-4 rounded-full bg-linear-to-r from-[#04206b] to-[#06309a] px-4 text-[clamp(16px,1.5cqi,25px)] leading-tight font-bold text-white">
            <Icon name="target" size={42} className="shrink-0" /> ประเด็นที่ควรติดตาม ({short})
          </h2>
          <Watch icon="alert" tone="red" on={view.focus === "over"} onClick={() => jump("over")} title={`พนักงานเกินเกณฑ์ ${limits.limit} ชม./สัปดาห์`} value={risk ? `${risk.over} คน` : "–"} />
          <Watch icon="info" tone="orange" on={view.focus === "near"} onClick={() => jump("near")} title={`พนักงานใกล้เกณฑ์ (≥ ${limits.near} ชม.)`} value={risk ? `${risk.near} คน` : "–"} />
          <Watch icon="calendar" tone="purple" on={view.focus === "rising"} onClick={() => jump("rising")} title={rising === null ? "แนวโน้ม OT" : rising > 0 ? "แนวโน้ม OT เพิ่มขึ้น" : rising < 0 ? "แนวโน้ม OT ลดลง" : "แนวโน้ม OT เท่าเดิม"} value={!sum ? "–" : rising === null ? "—" : `${rising > 0 ? "+" : rising < 0 ? "−" : ""}${Math.abs(rising)}%`} note={rising === null && sum ? "ช่วงก่อนหน้ามีข้อมูลไม่ครบ ยังเทียบไม่ได้" : p.versus} />
        </section>
        <Image src="/mascot/dog-tablet.webp" alt="" width={520} height={487} className="mx-auto mt-4 w-24 @min-[60rem]:hidden" />
      </div>
    </AppShell>
  );
}

const RISK: Record<Risk, { text: string; icon: IconName; cls: string }> = {
  over: { text: "เกินเกณฑ์", icon: "alert", cls: "bg-[#e4112a] text-white" },
  near: { text: "ใกล้เกณฑ์", icon: "info", cls: "bg-[#ffa31a] text-[#3d2200]" },
  ok: { text: "ปกติ", icon: "check", cls: "bg-[#e2f7e6] text-[#0b6b27]" },
};
function RiskPill({ risk, peak }: { risk: Risk; peak: number }) {
  const r = RISK[risk];
  return (
    <span title={`สัปดาห์ที่มากที่สุด ${fmtOt(peak)} ชม.`} className={`mx-auto flex w-full max-w-[8.4rem] items-center justify-center gap-1.5 rounded-full px-2 py-0.5 font-semibold whitespace-nowrap ${r.cls}`}>
      <Icon name={r.icon} size={17} className="hidden shrink-0 @sm:block" /> {r.text}
    </span>
  );
}

function Watch({ icon, tone, title, value, note, on, onClick }: { icon: IconName; tone: "red" | "orange" | "purple"; title: string; value: string; note?: string; on: boolean; onClick: () => void }) {
  const c = {
    red: { box: "border-[#ffc4c9] from-[#fff5f5] to-[#ffe6e8]", dot: "from-[#ff3b52] to-[#e4112a]", text: "text-[#d10e25]", title: "text-[#a80c1e]" },
    orange: { box: "border-[#ffdca8] from-[#fffdf8] to-[#fff3dc]", dot: "from-[#ffb03a] to-[#f58a00]", text: "text-[#a84c00]", title: "text-[#8a3f00]" },
    purple: { box: "border-[#d9ccfb] from-[#fbf9ff] to-[#efe8ff]", dot: "from-[#8a4bff] to-[#5f27e8]", text: "text-[#5b22cf]", title: "" },
  }[tone];
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`flex min-w-0 items-center gap-3 rounded-2xl border bg-linear-to-b px-3 py-2 text-left hover:brightness-[0.98] ${c.box} ${on ? "ring-2 ring-[#0b63f0]" : ""}`}>
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full bg-linear-to-b text-white @min-[62rem]:h-[clamp(44px,4cqi,66px)] @min-[62rem]:w-[clamp(44px,4cqi,66px)] ${c.dot}`}><Icon name={icon} size={30} /></span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[clamp(13.5px,1.1cqi,18px)] leading-tight font-semibold ${c.title}`}>{title}</span>
        <span className="num flex flex-wrap items-baseline gap-x-2 leading-tight"><span className={`text-[clamp(20px,1.85cqi,31px)] font-bold ${c.text}`}>{value}</span>{note && <span className="text-[clamp(12.5px,1.05cqi,17.5px)] font-semibold">{note}</span>}</span>
      </span>
      <Icon name="next" size={28} className={`shrink-0 ${c.text}`} />
    </button>
  );
}

/** รายละเอียดเมื่อกดที่แถว: ชื่อ + ชั่วโมงแต่ละสัปดาห์เทียบเกณฑ์ */
function Person({ e, limits, wh, type, versus }: { e: OtEmployee; limits: OtLimits; wh: string; type: string; versus: string }) {
  const { demo } = useApp();
  const [name, setName] = useState("");
  useEffect(() => {
    if (demo) return;
    let live = true;
    void loadOtName(e.id).then((x) => live && setName(x));
    return () => {
      live = false;
    };
  }, [demo, e.id]);
  const max = Math.max(limits.limit * 1.15, ...e.weeks.map((w) => w.hours));
  return (
    <div className="text-[14px]">
      <p className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-[16px] font-bold">{demo ? "ชื่อพนักงาน (ตัวอย่าง)" : name || "…"}</span>
        <span>{wh} · {type}</span>
        <span className="num @2xl:hidden">เฉลี่ย {e.perWeek.toFixed(1)} ชม./สัปดาห์</span>
        <span className="@md:hidden">{versus} <Delta value={e.change} /></span>
        {e.pending > 0 && <span className="font-semibold text-[#a84c00]">รออนุมัติ {e.pending} รายการ</span>}
      </p>
      <p className="mb-1 text-[13px] text-muted">ชั่วโมงแต่ละสัปดาห์ (จันทร์-อาทิตย์ รวมที่รออนุมัติ) · เส้นแดง = {limits.limit} ชม.</p>
      <ul className="grid gap-x-8 gap-y-1 @min-[52rem]:grid-cols-2">
        {e.weeks.map((w) => (
          <li key={w.from} className="flex items-center gap-2">
            <span className="num w-[8.5rem] shrink-0">{rangeText(w.from, w.to)}</span>
            <span className="relative h-3 min-w-0 flex-1 rounded-full bg-[#d5dfee]">
              <span className={`block h-full rounded-full ${{ over: "bg-[#e4112a]", near: "bg-[#ffa31a]", ok: "bg-[#3cbf6c]" }[riskOf(w.hours, limits)]}`} style={{ width: `${(w.hours / max) * 100}%` }} />
              <span aria-hidden="true" className="absolute -top-1 h-5 w-0.5 bg-[#c40e23]" style={{ left: `${(limits.limit / max) * 100}%` }} />
            </span>
            <span className="num w-16 shrink-0 text-right font-bold">{fmtOt(w.hours)} ชม.</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
