"use client";

// Dashboard ภาพรวมการจัดกำลังคนคลังสินค้า สำหรับผู้บริหาร (ไฟล์ "Pull-Operation Operation & Dashboard" หน้า 4)
// ความต้องการเทียบจองแล้ว แยกรายคลัง และแนวโน้มย้อนหลัง 7 วัน · ตัวเลขรวมเท่านั้น (ไม่มีรายชื่อ)
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Loading } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { DashHero, DashPanel, MainTile, MeterTile, NumTile, type Mood } from "@/components/dash/DashKit";
import { BarDate, BarSelect } from "@/components/pull/PullUI";
import { TrendChart } from "@/components/pull/TrendChart";
import { errText } from "@/lib/supabase";
import { todayIso } from "@/lib/shifts";
import { shortDay } from "@/lib/format";
import { addDays, loadNetwork } from "@/lib/pull-data";
import { networkTotals, pct, trend, type NetRow } from "@/lib/pull";

type Shift = "morning" | "night" | "all";
const SHIFT_TEXT: Record<Shift, string> = { morning: "กะเช้า", night: "กะดึก", all: "ทั้งวัน (2 กะ)" };

export default function ExecutivePage() {
  const { demo } = useApp();
  const today = todayIso();
  const [date, setDate] = useState(today);
  const [shift, setShift] = useState<Shift>("morning");
  const [wh, setWh] = useState("");
  const [rows, setRows] = useState<NetRow[] | null>(null);
  const [err, setErr] = useState("");
  const [at, setAt] = useState<Date | null>(null);
  const [tick, setTick] = useState(0);
  const from = addDays(date, -6);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = demo ? demo.previewPullNetwork(from, date) : await loadNetwork(from, date, shift);
        if (live) {
          setRows(r);
          setErr("");
          setAt(new Date());
        }
      } catch (e) {
        if (live) setErr(errText(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [demo, from, date, shift, tick]);

  const whList = rows ? [...new Map(rows.map((r) => [r.wh_id, { id: r.wh_id, code: r.wh_code, name: r.wh_name }])).values()] : [];
  const scoped = (rows ?? []).filter((r) => !wh || r.wh_id === wh);
  const todayRows = scoped.filter((r) => r.work_day === date);
  const t = networkTotals(todayRows);
  const points = trend(scoped);

  const n = (v: number | null) => (rows && v !== null ? v : "–");
  const day = date === today ? "วันนี้" : shortDay(date);
  const talk: { mood: Mood; say: string[] } = err
    ? { mood: "worry", say: ["โหลดข้อมูลไม่สำเร็จ"] }
    : !rows
      ? { mood: "ok", say: ["กำลังรวมข้อมูล"] }
      : t.need === null
        ? { mood: "ok", say: ["ยังกรอกยอดงานไม่ครบ", "จึงยังบอกไม่ได้ว่าขาดกี่คน"] }
        : t.short
          ? { mood: "worry", say: ["จองคนยังไม่ครบ", `ขาดอีก ${t.short} คน`] }
          : { mood: "good", say: ["จองคนครบทุกคลังแล้ว"] };

  return (
    <AppShell title="Dashboard ผู้บริหาร" minRole="supervisor" wide>
      <DashHero
        cardKey="pull-dashboard"
        sub={`ความต้องการเทียบคนที่จองแล้ว · ${day} ${SHIFT_TEXT[shift]} · ข้อมูลล่าสุด ${at ? at.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) : "–"}`}
        scope={whList.find((w) => w.id === wh)?.code ?? "ทุกคลัง"}
        alerts={rows && t.incomplete ? [{ icon: "leave", label: "คลังที่ยังไม่กรอกยอดงานหรือตั้งค่า Pull ไม่ครบ", value: `${t.incomplete} คลัง`, href: "/pull/workload" }] : []}
        {...talk}
        filters={
          <>
            <BarDate value={date} onChange={setDate} max={addDays(today, 60)} />
            <BarSelect label="กะ" value={shift} onChange={(v) => setShift(v as Shift)}>
              <option value="morning">☀ กะเช้า</option>
              <option value="night">☾ กะดึก</option>
              <option value="all">ทั้งวัน</option>
            </BarSelect>
            <BarSelect label="คลัง" value={wh} onChange={setWh}>
              <option value="">ทุกคลัง</option>
              {whList.map((w) => (
                <option key={w.id} value={w.id}>{w.code}</option>
              ))}
            </BarSelect>
            <button type="button" onClick={() => setTick((x) => x + 1)} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-[#0a3a9e] px-3.5 font-semibold text-white hover:bg-[#082f82]" aria-label="รีเฟรชข้อมูล">
              <Icon name="history" size={20} /> รีเฟรช
            </button>
          </>
        }
      >
        <MainTile full icon="users" title="กำลังคนทั้งหมด" value={n(t.pool)} unit="คน" note={rows ? `ลา ${t.leave} คน` : undefined} />
        <MeterTile icon="calendar" title="ความต้องการ" value={n(t.need)} unit="คน" pct={rows ? pct(t.need, t.pool) : null} note="% ของกำลังคนทั้งหมด" />
        <MeterTile icon="check" title="จองแล้ว" value={n(t.booked)} unit="คน" pct={rows ? pct(t.booked, t.pool) : null} note={`% ของกำลังคน · ดึงข้ามคลัง ${n(t.pulled)} คน`} />
        <NumTile icon="alert" title="ยังขาด" value={n(t.short)} unit="คน" tone={t.short ? "text-bad" : t.short === 0 ? "text-ok" : ""} note="รวมทุกคลังที่จองไม่ครบ" />
        <NumTile icon="user" title="คงเหลือ" value={n(t.remaining)} unit="คน" note="ยังไม่ถูกจอง" />
      </DashHero>

      {err && <div className="mb-4"><Alert tone="error">{err}</Alert></div>}
      {!rows ? (
        <Loading />
      ) : (
        <>
          <DashPanel icon="warehouse" title="ภาพรวมรายคลัง" note="(ความต้องการเทียบกับกำลังคนทั้งหมด)" className="mb-4">
            <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-3">
              {todayRows.map((r) => {
                const short = r.short;
                return (
                  <li key={r.wh_id} className="overflow-hidden rounded-2xl ring-1 ring-line">
                    <div className="flex items-center gap-3 bg-linear-to-r from-[#0b3f9e] to-[#1769e8] px-4 py-3 text-white">
                      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15"><Icon name="warehouse" size={28} /></span>
                      <span className="min-w-0">
                        <span className="block text-2xl leading-tight font-bold">{r.wh_code}</span>
                        <span className="block truncate text-[14px] text-white/95">{r.wh_name}</span>
                      </span>
                      <span className="ml-auto text-right text-[13px] text-white/95">กำลังคน<br /><b className="text-xl text-white">{r.pool_count}</b> คน</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 p-3">
                      <Box label="ความต้องการ" value={r.need} sub={r.need === null ? "รอข้อมูล" : `${pct(r.need, t.pool) ?? 0}% ของ Pool`} tone="blue" />
                      <Box label="จองแล้ว" value={r.booked} sub={r.pulled_in ? `ดึงจากคลังอื่น ${r.pulled_in}` : " "} tone="green" />
                      <Box label={short === 0 ? "ครบแล้ว" : "ยังขาด"} value={short} sub={short === null ? "รอข้อมูล" : short === 0 ? "✓" : "คน"} tone={short === 0 ? "green" : short === null ? "gray" : "red"} />
                    </div>
                    <p className="border-t border-line px-4 py-2 text-[13px] text-muted">ถูกดึงไปช่วยคลังอื่น {r.lent_out} คน · ลา {r.on_leave} คน</p>
                  </li>
                );
              })}
            </ul>
          </DashPanel>

          <DashPanel icon="chart" title="แนวโน้มการใช้กำลังคนย้อนหลัง 7 วัน" note={`(${wh ? whList.find((w) => w.id === wh)?.code : "รวมทุกคลัง"} · ${SHIFT_TEXT[shift]})`}>
            <TrendChart points={points} selected={date} />
          </DashPanel>
        </>
      )}
    </AppShell>
  );
}

function Box({ label, value, sub, tone }: { label: string; value: number | null; sub: string; tone: "blue" | "green" | "red" | "gray" }) {
  const c = { blue: "bg-[#eef3fc] text-brand", green: "bg-[#e6f4ec] text-ok", red: "bg-[#fdecec] text-bad", gray: "bg-paper text-muted" }[tone];
  return (
    <div className={`rounded-xl px-2 py-2 text-center ${c}`}>
      <p className="text-[13px] font-semibold text-ink">{label}</p>
      <p className="text-3xl leading-tight font-bold tabular-nums">{value ?? "—"}</p>
      <p className="text-[12px] text-muted">{sub}</p>
    </div>
  );
}
