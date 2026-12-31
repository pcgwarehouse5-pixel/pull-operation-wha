"use client";

// สถิติจองคน & คนเหลือ ย้อนหลัง: ใช้ดูว่าตำแหน่งไหนคนเหลือประจำ (พิจารณาลดคน) หรือขาดบ่อย (พิจารณาเพิ่มคน)
//   ข้อมูลคำนวณจากคลังกลาง (กะ/ลา/การจอง) และยอดงานของแต่ละวันย้อนหลัง · 1 รอบ = 1 วัน × 1 กะ
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Loading } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { DashHero, DashPanel, HeroPills, MainTile, MeterTile, NumTile, type Mood } from "@/components/dash/DashKit";
import { BarDate, BarSelect, SkillIcon } from "@/components/pull/PullUI";
import { fetchAll, sb, errText } from "@/lib/supabase";
import { isGlobal } from "@/lib/types";
import { todayIso } from "@/lib/shifts";
import { shortDay } from "@/lib/format";
import { downloadCsv } from "@/lib/csv";
import { addDays, loadPool, loadRequirements, volumesFor } from "@/lib/pull-data";
import { requirementRows, skillRequirements, type Booking, type PullShift } from "@/lib/pull";
import { positionStats, roundPoints, skillStats, type StatRound } from "@/lib/pull-stats";

const MAX_DAYS = 62;
type ShiftPick = "all" | PullShift;

function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < MAX_DAYS; d = addDays(d, 1)) out.push(d);
  return out;
}

/** ทำงานพร้อมกันทีละไม่เกิน n งาน */
async function runPool<T>(jobs: (() => Promise<T>)[], n: number, onDone: () => void): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, jobs.length) }, async () => {
      while (next < jobs.length) {
        const i = next++;
        out[i] = await jobs[i]();
        onDone();
      }
    }),
  );
  return out;
}

export default function StatsPage() {
  const { profile, warehouses, myWarehouseIds, units, demo } = useApp();
  const today = todayIso();
  const whs = useMemo(() => {
    const pull = new Set(units.filter((u) => u.modules.includes("pull")).map((u) => u.id));
    const act = warehouses.filter((w) => w.is_active && (!w.unit_id || pull.has(w.unit_id))).sort((a, b) => a.code.localeCompare(b.code, "th", { numeric: true }));
    return isGlobal(profile.role) ? act : act.filter((w) => myWarehouseIds.includes(w.id));
  }, [warehouses, myWarehouseIds, profile.role, units]);

  const [wh, setWh] = useState("");
  const [shift, setShift] = useState<ShiftPick>("all");
  const [from, setFrom] = useState(() => addDays(today, -13));
  const [to, setTo] = useState(today);
  const [firstDay, setFirstDay] = useState<string | null>(null);
  const [rounds, setRounds] = useState<StatRound[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [err, setErr] = useState("");

  // วันแรกที่เริ่มจองคน (ใช้เป็นค่าเริ่มต้นของช่วงวันที่)
  useEffect(() => {
    if (demo) return;
    let live = true;
    sb().from("pull_bookings").select("work_date").eq("status", "booked").order("work_date").limit(1)
      .then(({ data }) => {
        const d = (data?.[0] as { work_date: string } | undefined)?.work_date;
        if (!live || !d) return;
        setFirstDay(d);
        setFrom((f) => (f === addDays(today, -13) ? (d > addDays(today, -(MAX_DAYS - 1)) ? d : addDays(today, -(MAX_DAYS - 1))) : f));
      });
    return () => {
      live = false;
    };
  }, [demo, today]);

  // คลังที่ใช้คำนวณ: เลือกคลังเดียว หรือทุกคลังในหน่วยงานเดียวกัน (คลังกลางชุดเดียวกัน)
  const ids = useMemo(() => {
    if (wh) return [wh];
    const unit = whs[0]?.unit_id;
    return whs.filter((w) => w.unit_id === unit).map((w) => w.id);
  }, [wh, whs]);
  const idKey = ids.join(",");

  useEffect(() => {
    const list = idKey ? idKey.split(",") : [];
    if (!list.length || from > to) return;
    let live = true;
    const days = daysBetween(from, to);
    const shifts: PullShift[] = shift === "all" ? ["morning", "night"] : [shift];
    const plan = days.flatMap((date) => shifts.map((s) => ({ date, shift: s })));
    (async () => {
      try {
        setRounds(null);
        setErr("");
        setProgress({ done: 0, total: plan.length });
        let out: StatRound[];
        if (demo) {
          const cfg = demo.previewPullConfig();
          out = plan.map(({ date, shift: s }) => ({
            date,
            shift: s,
            pool: demo.previewPullPool(list[0], date, s),
            boards: list.map((w) => ({ wh: w, reqs: skillRequirements(cfg, w, requirementRows(cfg, w, date, s, volumesFor(demo.previewPullWorkloads(), date, s))), bookings: demo.previewPullBookings(w, date, s) })),
          }));
        } else {
          const bookings = await fetchAll<Booking>((f, t) =>
            sb().from("pull_bookings").select("id, work_date, shift, user_id, from_warehouse_id, to_warehouse_id, skill_name, status, break_time, booked_at")
              .in("to_warehouse_id", list).eq("status", "booked").gte("work_date", from).lte("work_date", to)
              .order("work_date").order("id").range(f, t),
          );
          let done = 0;
          out = await runPool(
            plan.map(({ date, shift: s }) => async () => {
              const [pool, reqs] = await Promise.all([loadPool(list[0], date, s), Promise.all(list.map((w) => loadRequirements(w, date, s)))]);
              return { date, shift: s, pool, boards: list.map((w, i) => ({ wh: w, reqs: reqs[i], bookings: bookings.filter((b) => b.to_warehouse_id === w && b.work_date === date && b.shift === s) })) };
            }),
            6,
            () => live && setProgress({ done: ++done, total: plan.length }),
          );
        }
        if (live) {
          setRounds(out);
          setProgress(null);
        }
      } catch (e) {
        if (live) {
          setErr(errText(e));
          setProgress(null);
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [demo, idKey, from, to, shift]);

  const homeWh = wh || null;
  const pos = useMemo(() => (rounds ? positionStats(rounds, homeWh) : []), [rounds, homeWh]);
  const sk = useMemo(() => (rounds ? skillStats(rounds) : []), [rounds]);
  const pts = useMemo(() => (rounds ? roundPoints(rounds, homeWh) : []), [rounds, homeWh]);
  const n = pts.length;
  const avg = (f: (p: (typeof pts)[number]) => number) => (n ? Math.round((pts.reduce((s, p) => s + f(p), 0) / n) * 10) / 10 : 0);
  const sumW = pts.reduce((s, p) => s + p.working, 0);
  const sumB = pts.reduce((s, p) => s + p.booked, 0);
  const peak = Math.max(1, ...pts.map((p) => p.working));
  const whLabel = wh ? (whs.find((w) => w.id === wh)?.code ?? "") : `ทุกคลัง (${whs.filter((w) => ids.includes(w.id)).map((w) => w.code).join(" + ")})`;
  const shiftLabel = shift === "all" ? "ทั้ง 2 กะ" : shift === "morning" ? "กะเช้า" : "กะดึก";
  const tooLong = daysBetween(from, to).length >= MAX_DAYS && addDays(from, MAX_DAYS - 1) < to;

  function exportCsv() {
    downloadCsv(`สถิติจองคน-${from}-ถึง-${to}.csv`, [
      [`สถิติจองคน & คนเหลือ · ${whLabel} · ${shiftLabel} · ${from} ถึง ${to} · ${n} รอบ`],
      [],
      ["ตามตำแหน่งของพนักงาน", "เข้ากะเฉลี่ย/รอบ", "จองแล้วเฉลี่ย/รอบ", "เหลือเฉลี่ย/รอบ", "เหลือน้อยสุด", "เหลือมากสุด", "ใช้คน %"],
      ...pos.map((p) => [p.position, p.avgWorking, p.avgBooked, p.avgLeft, p.minLeft, p.maxLeft, p.usePct ?? ""]),
      [],
      ["ตามการ์ดตำแหน่งบนบอร์ด", "ต้องการเฉลี่ย/รอบ", "จองแล้วเฉลี่ย/รอบ", "รอบที่ขาด", "รอบที่คำนวณได้", "ขาดรวม (คน)"],
      ...sk.map((s) => [s.skill, s.avgNeed ?? "", s.avgBooked, s.shortRounds, s.known, s.shortPeople]),
    ]);
  }

  const has = !!rounds && n > 0;
  const use = has && sumW ? Math.round((sumB / sumW) * 100) : null;
  const left = pos.filter((p) => p.minLeft > 0).length;
  const lack = sk.filter((s) => s.shortRounds > 0).length;
  const talk: { mood: Mood; say: string[] } = err
    ? { mood: "worry", say: ["โหลดข้อมูลไม่สำเร็จ"] }
    : !rounds
      ? { mood: "ok", say: ["กำลังคำนวณย้อนหลัง", ...(progress?.total ? [`${progress.done} จาก ${progress.total} รอบ`] : [])] }
      : !has
        ? { mood: "ok", say: ["ช่วงนี้ยังไม่มีข้อมูล"] }
        : { mood: lack ? "worry" : "ok", say: [lack ? `จองไม่ครบบ่อย ${lack} ตำแหน่ง` : "ไม่มีตำแหน่งที่จองขาด", left ? `คนเหลือทุกรอบ ${left} ตำแหน่ง` : "ไม่มีตำแหน่งที่คนเหลือทุกรอบ"] };
  const ranges = { d7: addDays(today, -6), d14: addDays(today, -13), month: `${today.slice(0, 7)}-01` };
  const range = to === today ? ((Object.keys(ranges) as (keyof typeof ranges)[]).find((k) => ranges[k] === from) ?? null) : null;

  return (
    <AppShell title="สถิติจองคน" minRole="supervisor" wide>
      <DashHero
        cardKey="pull-stats"
        sub={`${shiftLabel} · ${shortDay(from)} – ${shortDay(to)}${firstDay ? ` · เริ่มจองคน ${shortDay(firstDay)}` : ""}`}
        scope={wh ? whLabel : "ทุกคลัง"}
        {...talk}
        filters={
          <>
            <HeroPills label="ช่วงวันที่" value={range} onChange={(k) => (setFrom(ranges[k]), setTo(today))} options={[{ key: "d7", label: "7 วัน" }, { key: "d14", label: "14 วัน" }, { key: "month", label: "เดือนนี้" }]} />
            <BarDate value={from} onChange={setFrom} max={to} />
            <BarDate value={to} onChange={setTo} min={from} max={today} />
            <BarSelect label="คลัง" value={wh} onChange={setWh}>
              <option value="">ทุกคลัง</option>
              {whs.map((w) => (
                <option key={w.id} value={w.id}>{w.code}</option>
              ))}
            </BarSelect>
            <BarSelect label="กะ" value={shift} onChange={(v) => setShift(v as ShiftPick)}>
              <option value="all">ทั้ง 2 กะ</option>
              <option value="morning">☀ กะเช้า</option>
              <option value="night">☾ กะดึก</option>
            </BarSelect>
          </>
        }
      >
        <MainTile icon="history" title="จำนวนรอบ" value={has ? n : "–"} unit="รอบ" note="1 รอบ = 1 วัน × 1 กะ" />
        <NumTile icon="users" title="เข้ากะเฉลี่ย" value={has ? avg((p) => p.working) : "–"} unit="คน/รอบ" note="มีทักษะบนบอร์ด ไม่ลา ไม่หยุด" />
        <NumTile icon="check" title="จองแล้วเฉลี่ย" value={has ? avg((p) => p.booked) : "–"} unit="คน/รอบ" />
        <NumTile icon="user" title="คนเหลือเฉลี่ย" value={has ? avg((p) => p.left) : "–"} unit="คน/รอบ" tone="text-[#8a5a00]" />
        <MeterTile icon="chart" title="ใช้คน" value={has ? sumB : "–"} unit="คน-รอบที่จอง" target={`เข้ากะ ${has ? sumW : "–"}`} pct={use} />
      </DashHero>

      {tooLong && <div className="mb-4"><Alert tone="warning">ดูได้ครั้งละไม่เกิน {MAX_DAYS} วัน · แสดงถึง {shortDay(addDays(from, MAX_DAYS - 1))}</Alert></div>}
      {err && <div className="mb-4"><Alert tone="error">{err}</Alert></div>}
      {!rounds ? (
        <div className="rounded-[20px] bg-white p-6 text-center ring-1 ring-line">
          <Loading />
          {progress && progress.total > 0 && (
            <p className="mt-2 text-[15px] text-muted">กำลังคำนวณย้อนหลัง {progress.done} / {progress.total} รอบ</p>
          )}
        </div>
      ) : (
        <>
          {/* กราฟรายรอบ */}
          <DashPanel icon="chart" title="จองแล้ว / คนเหลือ รายรอบ" className="mb-4" extra={
            <span className="flex gap-4">
              <span className="flex items-center gap-1.5 text-[14px]"><i className="h-3 w-3 rounded-sm bg-ok" /> จองแล้ว</span>
              <span className="flex items-center gap-1.5 text-[14px]"><i className="h-3 w-3 rounded-sm bg-[#f5b301]" /> คนเหลือ</span>
            </span>
          }>
            {n === 0 ? (
              <p className="py-6 text-center text-muted">ไม่มีข้อมูลในช่วงนี้</p>
            ) : (
              <div className="overflow-x-auto overflow-y-hidden">
                <div className="flex h-56 min-w-full items-end gap-1" style={{ width: Math.max(n * 28, 300) }}>
                  {pts.map((p) => (
                    <div key={`${p.date}-${p.shift}`} className="flex h-full min-w-[22px] flex-1 flex-col items-center justify-end gap-1" title={`${shortDay(p.date)} ${p.shift === "morning" ? "กะเช้า" : "กะดึก"} · จองแล้ว ${p.booked} · เหลือ ${p.left}`}>
                      <span className="text-[11px] font-semibold tabular-nums text-muted">{p.left}</span>
                      <div className="flex w-full flex-col justify-end overflow-hidden rounded-t-md" style={{ height: `${(p.working / peak) * 75}%` }}>
                        <div className="w-full bg-[#f5b301]" style={{ height: p.working ? `${(p.left / p.working) * 100}%` : 0 }} />
                        <div className="w-full flex-1 bg-ok" />
                      </div>
                      <span className="text-[10px] leading-tight text-muted">{p.date.slice(8)}{p.shift === "morning" ? "☀" : "☾"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className="mt-2 text-[12px] text-muted">ตัวเลขบนแท่ง = คนเหลือ · ใต้แท่ง = วันที่ ☀ เช้า ☾ ดึก</p>
          </DashPanel>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 2xl:grid-cols-2">
            {/* ตามตำแหน่งของพนักงาน */}
            <DashPanel icon="users" title="คนเหลือ ตามตำแหน่งของพนักงาน" extra={
                <button type="button" onClick={exportCsv} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-paper px-3 font-semibold text-brand ring-1 ring-line hover:bg-white">
                  <Icon name="download" size={18} /> ส่งออก CSV
                </button>
            }>
              <p className="mb-3 text-[13px] text-muted">
                นับคนละครั้ง{wh ? " เฉพาะพนักงานสังกัดคลังนี้" : ""} · <b>เหลือน้อยสุด</b> = แม้รอบที่ใช้คนมากที่สุดยังเหลือกี่คน (ถ้ามากกว่า 0 ทุกรอบ ใช้พิจารณาลดคนได้)
              </p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-[14px]">
                  <thead>
                    <tr className="border-b border-line text-left text-[13px] text-muted">
                      <th className="py-2 pr-2 font-semibold">ตำแหน่ง</th>
                      <th className="px-2 py-2 text-right font-semibold">เข้ากะ</th>
                      <th className="px-2 py-2 text-right font-semibold">จองแล้ว</th>
                      <th className="px-2 py-2 text-right font-semibold">เหลือเฉลี่ย</th>
                      <th className="px-2 py-2 text-right font-semibold">น้อยสุด</th>
                      <th className="px-2 py-2 text-right font-semibold">มากสุด</th>
                      <th className="py-2 pl-2 font-semibold">ใช้คน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {pos.map((p) => (
                      <tr key={p.position}>
                        <td className="py-2.5 pr-2 font-semibold text-ink">{p.position}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{p.avgWorking}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-ok">{p.avgBooked}</td>
                        <td className="px-2 py-2.5 text-right text-[16px] font-bold tabular-nums text-[#b45309]">{p.avgLeft}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">
                          <span className={`rounded-lg px-2 py-0.5 font-bold ${p.minLeft > 0 ? "bg-[#fdf3e1] text-[#b45309]" : "text-muted"}`}>{p.minLeft}</span>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-muted">{p.maxLeft}</td>
                        <td className="py-2.5 pl-2">
                          <div className="flex items-center gap-2">
                            <div className="h-2.5 w-24 overflow-hidden rounded-full bg-[#fde9b8]">
                              <div className="h-full rounded-full bg-ok" style={{ width: `${p.usePct ?? 0}%` }} />
                            </div>
                            <span className="text-[13px] font-semibold tabular-nums">{p.usePct ?? "—"}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!pos.length && <tr><td colSpan={7} className="py-6 text-center text-muted">ไม่มีข้อมูล</td></tr>}
                  </tbody>
                </table>
              </div>
            </DashPanel>

            {/* ตามการ์ดตำแหน่ง */}
            <DashPanel icon="clipboard" title="ต้องการ เทียบ จองแล้ว ตามการ์ดตำแหน่ง">
              <p className="mb-3 text-[13px] text-muted">ต้องการเฉลี่ยคิดเฉพาะรอบที่กรอกยอดงานแล้ว · <b>รอบที่ขาด</b> มาก = จองไม่ครบบ่อย ใช้พิจารณาเพิ่มคนหรือฝึกทักษะเพิ่ม</p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-[14px]">
                  <thead>
                    <tr className="border-b border-line text-left text-[13px] text-muted">
                      <th className="py-2 pr-2 font-semibold">ตำแหน่ง</th>
                      <th className="px-2 py-2 text-right font-semibold">ต้องการ</th>
                      <th className="px-2 py-2 text-right font-semibold">จองแล้ว</th>
                      <th className="px-2 py-2 text-right font-semibold">รอบที่ขาด</th>
                      <th className="py-2 pl-2 text-right font-semibold">ขาดรวม</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {sk.map((s) => (
                      <tr key={s.skill}>
                        <td className="py-2 pr-2">
                          <span className="flex items-center gap-2 font-semibold text-ink"><SkillIcon name={s.skill} size={28} /> {s.skill}</span>
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{s.avgNeed ?? "—"}</td>
                        <td className="px-2 py-2 text-right tabular-nums text-ok">{s.avgBooked}</td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          <span className={`rounded-lg px-2 py-0.5 font-bold ${s.shortRounds > 0 ? "bg-[#fdecec] text-[#c0262d]" : "text-muted"}`}>{s.shortRounds}</span>
                          <span className="text-[12px] text-muted"> / {s.known}</span>
                        </td>
                        <td className="py-2 pl-2 text-right tabular-nums">{s.shortPeople} คน</td>
                      </tr>
                    ))}
                    {!sk.length && <tr><td colSpan={5} className="py-6 text-center text-muted">ไม่มีข้อมูล</td></tr>}
                  </tbody>
                </table>
              </div>
            </DashPanel>
          </div>
          <p className="mt-3 text-[12px] text-muted">คำนวณจากตารางกะ ใบลา และการจองที่บันทึกไว้ ณ ปัจจุบัน · ถ้าแก้ตารางกะหรือใบลาย้อนหลัง ตัวเลขของวันนั้นจะเปลี่ยนตาม</p>
        </>
      )}
    </AppShell>
  );
}
