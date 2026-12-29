"use client";

// สรุปใบเตือนพนักงาน: คลังไหน ใครโดนเรื่องอะไร กี่ใบ · เห็นเฉพาะ HR และผู้ดูแลระบบสูงสุด (ฐานข้อมูลตรวจซ้ำใน warning_report)
// ใบเตือนตัวจริงอยู่ที่ Warehouse Ops หน้านี้เป็นสำเนาเพื่อดูสรุป ไม่มีข้อเท็จจริงที่หัวหน้าเขียนหรือชื่อคนออกใบ
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Icon } from "@/components/Icon";
import { PageHelper } from "@/components/Puinun";
import { Alert, Badge, Button, Card, Empty, Loading, inputCls } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { thaiDate, thaiDateTime } from "@/lib/format";
import { todayIso } from "@/lib/shifts";
import { errText, sb } from "@/lib/supabase";
import { inScope } from "@/lib/view-scope";
import {
  LEVEL_TEXT, NO_WH, PERIOD_TEXT, byPerson, byTopic, byWarehouse, periodRange, whOf,
  type Period, type PersonWarnings, type WarningReport, type WarningRow,
} from "@/lib/warning-report";

const day = (ymd: string) => thaiDate(`${ymd}T12:00:00+07:00`);
const num = (n: number) => n.toLocaleString("th-TH");
const levelOf = (r: WarningRow) => `${LEVEL_TEXT[r.level]} ครั้งที่ ${r.level_no}`;
type Only = "" | "repeat" | "unsigned";

export default function WarningsPage() {
  const { hr, profile, demo, scope, warehouses } = useApp();
  const allowed = !!hr || profile.role === "super_admin";
  const [period, setPeriod] = useState<Period>("year");
  const [[from, to], setRange] = useState<[string, string]>(() => periodRange("year", todayIso()));
  const [data, setData] = useState<WarningReport | null>(null);
  const [err, setErr] = useState("");
  const [wh, setWh] = useState("");
  const [topic, setTopic] = useState("");
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<Only>("");
  const badRange = !from || !to || from > to;

  const load = useCallback(async () => {
    if (badRange) return;
    try {
      let got: WarningReport;
      if (demo) got = demo.previewWarningReport(from, to);
      else {
        const { data: d, error } = await sb().rpc("warning_report", { p_from: from, p_to: to });
        if (error) throw error;
        got = d as WarningReport;
      }
      setData(got);
      setErr("");
    } catch (e) {
      setErr(errText(e));
      setData((d) => d ?? { synced_at: null, rows: [] });
    }
  }, [demo, from, to, badRange]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase เมื่อเปลี่ยนช่วงวันที่
    if (allowed) load();
  }, [allowed, load]);

  const whCode = useCallback((id: string | null) => warehouses.find((w) => w.id === id)?.code ?? "ไม่พบในทะเบียน", [warehouses]);
  const rows = useMemo(() => (data?.rows ?? []).filter((r) => inScope(scope, r.warehouse_id)), [data, scope]);
  const inWh = rows.filter((r) => !wh || whOf(r) === wh);
  const inTopic = rows.filter((r) => !topic || r.topic === topic);
  const both = inWh.filter((r) => !topic || r.topic === topic);
  const whs = byWarehouse(inTopic);
  const topics = byTopic(inWh);
  const people = byPerson(both);
  const s = q.trim().toLowerCase();
  const shown = people.filter(
    (p) =>
      (only === "repeat" ? p.rows.length > 1 : only === "unsigned" ? p.unsigned > 0 : true) &&
      (!s || `${p.person.employee_code ?? ""} ${p.person.name} ${p.person.nickname ?? ""}`.toLowerCase().includes(s)),
  );
  const shownRows = shown.flatMap((p) => p.rows);
  const allWhs = byWarehouse(rows);
  const allTopics = byTopic(rows);

  function pickPeriod(p: Period) {
    setPeriod(p);
    if (p !== "custom") setRange(periodRange(p, todayIso()));
  }

  function exportCsv() {
    downloadCsv(`สรุปใบเตือน-${from}-ถึง-${to}.csv`, [
      ["คลัง", "รหัสพนักงาน", "ชื่อ", "ชื่อเล่น", "ตำแหน่ง", "สถานะ", "จำนวนใบของคนนี้", "เลขที่ใบ", "ระดับ", "เรื่อง", "ข้อระเบียบ HR", "วันที่เกิดเหตุ", "วันที่ออกใบ", "เซ็นรับทราบ"],
      ...shown.flatMap((p) =>
        p.rows.map((r) => [
          whCode(r.warehouse_id), r.employee_code, r.name, r.nickname, r.position, r.user_id ? (r.resigned ? "ลาออก" : "ทำงานอยู่") : "ไม่พบในทะเบียน", String(p.rows.length),
          String(r.letter_no), levelOf(r), r.topic, `ข้อ ${r.hr_code} ${r.hr_detail}`, r.incident_date, r.issued_on, r.acked_at ? thaiDateTime(r.acked_at) : "ยังไม่เซ็น",
        ]),
      ),
    ]);
  }

  const tiles: { k: Only; label: string; n: number; unit: string; tone: string }[] = [
    { k: "", label: "ใบเตือนทั้งหมด", n: both.length, unit: "ใบ", tone: "text-brand" },
    { k: "", label: "พนักงานที่ได้รับ", n: people.length, unit: "คน", tone: "text-brand" },
    { k: "repeat", label: "ได้ตั้งแต่ 2 ใบขึ้นไป", n: people.filter((p) => p.rows.length > 1).length, unit: "คน", tone: "text-bad" },
    { k: "unsigned", label: "ยังไม่เซ็นรับทราบ", n: people.filter((p) => p.unsigned).length, unit: "คน", tone: "text-[#8a6500]" },
  ];

  return (
    <AppShell title="สรุปใบเตือน" minRole="super_admin" hrToo>
      <PageHelper pose="docs" title="สรุปใบเตือนพนักงาน">
        คลังไหน ใครได้ใบเตือนเรื่องอะไร กี่ใบ · ดูได้เฉพาะผู้ใช้สิทธิ์ HR และผู้ดูแลระบบสูงสุด
      </PageHelper>
      {err && (
        <div className="mb-3 print:hidden">
          <Alert tone="error">{err} <button type="button" onClick={load} className="ml-1 font-semibold underline">ลองใหม่</button></Alert>
        </div>
      )}

      <Card className="mb-3 print:hidden">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <select className={inputCls} value={period} onChange={(e) => pickPeriod(e.target.value as Period)} aria-label="ช่วงวันที่ออกใบเตือน">
            {(Object.keys(PERIOD_TEXT) as Period[]).map((p) => <option key={p} value={p}>{PERIOD_TEXT[p]}</option>)}
          </select>
          <select className={inputCls} value={wh} onChange={(e) => setWh(e.target.value)} aria-label="คลัง">
            <option value="">ทุกคลัง</option>
            {allWhs.map((w) => <option key={w.key} value={w.key}>{whCode(w.key)}</option>)}
          </select>
          <select className={`${inputCls} col-span-2 lg:col-span-1`} value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="เรื่อง">
            <option value="">ทุกเรื่อง</option>
            {allTopics.map((t) => <option key={t.key} value={t.key}>{t.key}</option>)}
          </select>
          <label className="relative col-span-2 block lg:col-span-1">
            <span className="sr-only">ค้นหา</span>
            <Icon name="search" size={20} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
            <input className={`${inputCls} pl-10`} placeholder="ค้นหารหัส ชื่อ หรือชื่อเล่น" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        {period === "custom" && (
          <div className="mt-3 grid grid-cols-2 gap-3 lg:max-w-md">
            <input type="date" className={inputCls} value={from} max={to} onChange={(e) => setRange([e.target.value, to])} aria-label="ตั้งแต่วันที่" />
            <input type="date" className={inputCls} value={to} min={from} onChange={(e) => setRange([from, e.target.value])} aria-label="ถึงวันที่" />
          </div>
        )}
        <p className="mt-2.5 text-[14px] text-muted">
          {badRange ? "เลือกวันที่ให้ครบ และวันเริ่มต้องไม่หลังวันสิ้นสุด" : <>ออกใบเตือน {day(from)} ถึง {day(to)}</>}
          {data?.synced_at && <> · ข้อมูลล่าสุดจาก Warehouse Ops {thaiDateTime(data.synced_at)}</>}
        </p>
      </Card>

      {!data ? (
        <Loading />
      ) : !data.synced_at && !err ? (
        <Alert tone="info">ยังไม่ได้รับข้อมูลใบเตือนจาก Warehouse Ops เมื่อเชื่อมต่อแล้ว รายงานจะขึ้นที่นี่เอง</Alert>
      ) : !rows.length ? (
        <Empty pose="happy">ไม่มีใบเตือนในช่วงวันที่นี้</Empty>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4 print:hidden">
            {tiles.map((x) => {
              const body = (
                <>
                  <span className={`num block text-[26px] leading-none font-bold ${x.n ? x.tone : "text-muted"}`}>{num(x.n)} <span className="text-[14px] font-semibold">{x.unit}</span></span>
                  <span className="mt-1.5 block text-[14px] leading-snug font-semibold">{x.label}</span>
                </>
              );
              const on = !!x.k && only === x.k;
              return x.k ? (
                <button key={x.label} type="button" aria-pressed={on} onClick={() => setOnly(on ? "" : x.k)} className={`rounded-[18px] bg-white p-3.5 text-left ring-1 ${on ? "ring-2 ring-brand" : "ring-line hover:ring-brand/40"}`}>{body}</button>
              ) : (
                <div key={x.label} className="rounded-[18px] bg-white p-3.5 ring-1 ring-line">{body}</div>
              );
            })}
          </div>

          <div className="mb-4 grid gap-3 lg:grid-cols-[1fr_2fr] print:hidden">
            <Card>
              <h2 className="mb-2 text-[17px] font-bold text-brand">แยกตามคลัง</h2>
              <ul className="space-y-1.5">
                {whs.map((w) => (
                  <li key={w.key}>
                    <button type="button" aria-pressed={wh === w.key} onClick={() => setWh(wh === w.key ? "" : w.key)} className={`flex min-h-12 w-full items-center gap-2 rounded-xl px-3 text-left ring-1 ${wh === w.key ? "bg-sky ring-2 ring-brand" : "bg-white ring-line hover:ring-brand/40"}`}>
                      <span className="min-w-0 flex-1 font-semibold">{whCode(w.key)}</span>
                      <span className="text-[14px] text-muted">{num(w.people)} คน</span>
                      <span className="num min-w-14 text-right text-[17px] font-bold text-brand">{num(w.cases)} ใบ</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <h2 className="mb-2 text-[17px] font-bold text-brand">แยกตามเรื่อง</h2>
              <ul className="max-h-[26rem] space-y-1.5 overflow-y-auto p-0.5">
                {topics.map((t) => (
                  <li key={t.key}>
                    <button type="button" aria-pressed={topic === t.key} onClick={() => setTopic(topic === t.key ? "" : t.key)} className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left ring-1 ${topic === t.key ? "bg-sky ring-2 ring-brand" : "bg-white ring-line hover:ring-brand/40"}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] leading-snug font-semibold break-words">{t.key}</span>
                        <span className="mt-0.5 block text-[13.5px] text-muted">{[...t.byWh].sort((a, b) => b[1] - a[1]).map(([w, n]) => `${whCode(w)} ${num(n)} ใบ`).join(" · ")}</span>
                      </span>
                      <span className="num shrink-0 text-[17px] font-bold text-brand">{num(t.cases)} ใบ</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
            <h2 className="px-1 text-[17px] font-bold">รายชื่อ {num(shown.length)} คน · {num(shownRows.length)} ใบ</h2>
            {(wh || topic || only || q) && (
              <button type="button" onClick={() => { setWh(""); setTopic(""); setOnly(""); setQ(""); }} className="min-h-10 rounded-xl bg-white px-3 text-[14px] font-semibold text-brand ring-1 ring-line">ล้างตัวกรอง</button>
            )}
            <span className="ml-auto flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => window.print()} disabled={!shown.length}>พิมพ์รายงาน</Button>
              <Button size="sm" variant="ghost" onClick={exportCsv} disabled={!shown.length}>ส่งออก CSV</Button>
            </span>
          </div>

          {!shown.length ? (
            <div className="print:hidden"><Empty>ไม่มีรายชื่อตามตัวกรองนี้</Empty></div>
          ) : (
            <ul className="grid gap-2 min-[1500px]:grid-cols-2 print:hidden">
              {shown.map((p) => <PersonCard key={p.key} p={p} wh={whCode(p.person.warehouse_id)} />)}
            </ul>
          )}

          <p className="mt-4 px-1 text-[13px] text-muted print:hidden">
            ข้อมูลส่วนบุคคล (PDPA): ประวัติใบเตือนใช้เพื่องาน HR เท่านั้น ไฟล์ที่พิมพ์หรือส่งออกให้เก็บในที่ปลอดภัย · คลังที่แสดงเป็นคลังปัจจุบันในทะเบียน · นับเฉพาะใบที่ไม่ถูกยกเลิก
          </p>

          <section className="hidden print:block">
            <h1 className="text-lg font-bold">สรุปใบเตือนพนักงาน</h1>
            <p className="mb-2 text-[12px]">
              ออกใบเตือน {day(from)} ถึง {day(to)} · คลัง {wh ? whCode(wh) : allWhs.map((w) => whCode(w.key)).join(", ")} · {topic || "ทุกเรื่อง"} · {num(shown.length)} คน {num(shownRows.length)} ใบ · พิมพ์ {thaiDateTime(new Date().toISOString())}
            </p>
            <table className="print-table mb-3 w-full border-collapse">
              <thead><tr>{["เรื่อง", ...byWarehouse(shownRows).map((w) => whCode(w.key)), "รวม"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {byTopic(shownRows).map((t) => (
                  <tr key={t.key}>
                    <td>{t.key}</td>
                    {byWarehouse(shownRows).map((w) => <td key={w.key} className="text-center">{t.byWh.get(w.key) ?? "-"}</td>)}
                    <td className="text-center font-bold">{t.cases}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="print-table w-full border-collapse">
              <thead><tr>{["ลำดับ", "คลัง", "รหัส", "ชื่อ", "ตำแหน่ง", "เรื่อง", "ระดับ", "วันที่ออก", "รับทราบ", "รวม"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {shown.flatMap((p, i) =>
                  p.rows.map((r, j) => (
                    <tr key={r.id}>
                      {j === 0 && (
                        <>
                          <td rowSpan={p.rows.length}>{i + 1}</td><td rowSpan={p.rows.length}>{whCode(r.warehouse_id)}</td><td rowSpan={p.rows.length}>{r.employee_code ?? "-"}</td>
                          <td rowSpan={p.rows.length}>{r.name}{r.resigned ? " (ลาออก)" : ""}</td><td rowSpan={p.rows.length}>{r.position ?? "-"}</td>
                        </>
                      )}
                      <td>{r.topic}</td><td>{levelOf(r)}</td><td>{day(r.issued_on)}</td><td>{r.acked_at ? "เซ็นแล้ว" : "ยังไม่เซ็น"}</td>
                      {j === 0 && <td rowSpan={p.rows.length} className="text-center font-bold">{p.rows.length}</td>}
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </AppShell>
  );
}

function PersonCard({ p, wh }: { p: PersonWarnings; wh: string }) {
  const r = p.person;
  return (
    <li className="rounded-[20px] bg-white p-3.5 ring-1 ring-line">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold break-words">{r.name} {r.nickname && <span className="font-normal text-muted">({r.nickname})</span>}</p>
          <p className="text-[14px] text-muted">{r.employee_code ?? "ไม่มีรหัส"} · {r.position ?? "ไม่ระบุตำแหน่ง"}</p>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          <Badge tone={whOf(r) === NO_WH ? "slate" : "blue"}>{wh}</Badge>
          {r.resigned && <Badge tone="slate">ลาออก</Badge>}
          <Badge tone={p.rows.length > 1 ? "red" : "amber"}>{num(p.rows.length)} ใบ</Badge>
        </div>
      </div>
      <ul className="mt-2.5 space-y-1">
        {p.topics.map((t) => (
          <li key={t.topic} className="flex items-start justify-between gap-3 text-[15px]">
            <span className="min-w-0 leading-snug break-words">{t.topic}</span>
            <b className="num shrink-0">{num(t.n)} ใบ</b>
          </li>
        ))}
      </ul>
      <details className="group mt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-semibold text-brand underline">
          <span className="group-open:hidden">ดูรายใบ</span><span className="hidden group-open:inline">ซ่อนรายใบ</span>
          {p.unsigned > 0 && <span className="ml-2 inline-block text-[#8a6500] no-underline">ยังไม่เซ็น {num(p.unsigned)} ใบ</span>}
        </summary>
        <ul className="space-y-2">
          {p.rows.map((x) => (
            <li key={x.id} className="rounded-xl bg-paper px-3 py-2.5 text-[14px]">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <b>เลขที่ {x.letter_no}</b> {levelOf(x)}
                <span className="ml-auto">{x.acked_at ? <Badge tone="green">เซ็นแล้ว</Badge> : <Badge tone="amber">ยังไม่เซ็น</Badge>}</span>
              </span>
              <span className="mt-1 block leading-snug font-semibold break-words">{x.topic}</span>
              <span className="mt-0.5 block leading-snug break-words text-muted">ระเบียบ HR ข้อ {x.hr_code}: {x.hr_detail}</span>
              <span className="mt-0.5 block text-muted">เกิดเหตุ {day(x.incident_date)} · ออกใบ {day(x.issued_on)}</span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}
