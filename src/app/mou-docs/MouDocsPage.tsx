"use client";

// ทะเบียนวันหมดอายุเอกสารพนักงาน MOU: เอกสารไหนของใครเหลืออีกกี่วัน เรียงจากด่วนสุด
// HR กรอก/แก้ได้ · หัวหน้างาน/แอดมินเห็นเฉพาะคลังที่ดูแล · ผู้จัดการเห็นทุกคลัง (ฐานข้อมูลเป็นคนกัน · 0064)
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Icon } from "@/components/Icon";
import { PageHelper } from "@/components/Puinun";
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, inputCls } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { thaiDate, thaiDateTime } from "@/lib/format";
import {
  DOC_NAME, DOC_TYPES, REPLY_TEXT, byUrgency, docOf, docTone, leftText, loadMouReport, matches, saveMouDocs,
  type DocFilter, type DocType, type MouDoc, type MouPerson,
} from "@/lib/mou-docs";
import { todayIso } from "@/lib/shifts";
import { errText } from "@/lib/supabase";
import { inScope } from "@/lib/view-scope";

const day = (ymd: string) => thaiDate(`${ymd}T12:00:00+07:00`);
const nameOf = (p: MouPerson) => [p.first_name_th, p.last_name_th].filter(Boolean).join(" ");

const FILTERS: { k: Exclude<DocFilter, "">; label: string; tone: string }[] = [
  { k: "gone", label: "หมดอายุแล้ว", tone: "text-bad" },
  { k: "due", label: "ถึงช่วงเตือน", tone: "text-[#8a6500]" },
  { k: "reply", label: "พนักงานตอบแล้ว รอ HR", tone: "text-brand" },
  { k: "missing", label: "ยังกรอกไม่ครบ", tone: "text-muted" },
];

export default function MouDocsPage() {
  const { hr, demo, scope, warehouses } = useApp();
  const [rows, setRows] = useState<MouPerson[] | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [wh, setWh] = useState("");
  const [type, setType] = useState<DocType | "">("");
  const [filter, setFilter] = useState<DocFilter>("");
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const all = await loadMouReport(demo);
      setRows(all.filter((r) => inScope(scope, r.warehouse_id)).sort(byUrgency));
      setErr("");
    } catch (e) {
      setErr(errText(e));
      setRows((r) => r ?? []);
    }
  }, [demo, scope]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปิดหน้า
    load();
  }, [load]);

  const whCode = useCallback((id: string | null) => warehouses.find((w) => w.id === id)?.code ?? "-", [warehouses]);
  const inWh = useMemo(() => (rows ?? []).filter((r) => !wh || r.warehouse_id === wh), [rows, wh]);
  const whs = useMemo(() => warehouses.filter((w) => (rows ?? []).some((r) => r.warehouse_id === w.id)), [rows, warehouses]);
  const s = q.trim().toLowerCase();
  const shown = inWh.filter((r) => matches(r, filter, type) && (!s || `${r.employee_code} ${nameOf(r)} ${r.nickname ?? ""}`.toLowerCase().includes(s)));
  const types = type ? [type] : DOC_TYPES;
  const target = (rows ?? []).find((r) => r.user_id === editing) ?? null;
  // รายงานพิมพ์: เอกสารละ 1 บรรทัด เฉพาะที่ถึงช่วงเตือน เรียงจากเหลือน้อยสุด
  const dueList = shown.flatMap((p) => p.docs.filter((d) => d.due && (!type || d.type === type)).map((d) => ({ p, d }))).sort((a, b) => a.d.left - b.d.left);

  function exportCsv() {
    const head = ["รหัสพนักงาน", "ชื่อ", "ชื่อเล่น", "ตำแหน่ง", "คลัง", ...DOC_TYPES.flatMap((t) => [`${DOC_NAME[t]} วันครบกำหนด`, `${DOC_NAME[t]} เหลือ (วัน)`, `${DOC_NAME[t]} คำตอบพนักงาน`])];
    const body = shown.map((p) => [
      p.employee_code, nameOf(p), p.nickname, p.position, whCode(p.warehouse_id),
      ...DOC_TYPES.flatMap((t) => {
        const d = docOf(p, t);
        // เลขติดลบ = หมดแล้วกี่วัน (ใส่เป็นข้อความ กัน Excel มองเป็นสูตร)
        return d ? [d.expires_on, d.left < 0 ? leftText(d.left) : String(d.left), d.reply ? REPLY_TEXT[d.reply] : ""] : ["", "", ""];
      }),
    ]);
    downloadCsv(`เอกสาร-MOU-${todayIso()}.csv`, [head, ...body]);
  }

  return (
    <AppShell title="เอกสาร MOU" minRole="supervisor" hrToo>
      <PageHelper
        pose="docs"
        title="เอกสารพนักงาน MOU"
        action={hr && (
          <Link href="/mou-docs/import" className="inline-flex min-h-12 items-center gap-2 rounded-[14px] border-b-[3px] border-brand-deep bg-brand px-4 font-semibold text-white">
            <Icon name="clipboard" size={20} /> กรอกหลายคนด้วย Excel
          </Link>
        )}
      >
        {hr ? "กรอกวันหมดอายุ และแก้วันใหม่เมื่อพนักงานต่อเอกสารแล้ว ระบบจะเริ่มนับรอบเตือนให้ใหม่" : "ดูว่าเอกสารของใครเหลืออีกกี่วัน (กรอกและแก้ได้เฉพาะผู้ใช้สิทธิ์ HR)"}
      </PageHelper>
      {err && (
        <div className="mb-3 print:hidden">
          <Alert tone="error">{err} <button type="button" onClick={load} className="ml-1 font-semibold underline">ลองใหม่</button></Alert>
        </div>
      )}
      {msg && <div className="mb-3 print:hidden"><Alert tone="success">{msg}</Alert></div>}

      {!rows ? (
        <Loading />
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4 print:hidden">
            {FILTERS.map((f) => {
              const n = inWh.filter((r) => matches(r, f.k, type)).length;
              const on = filter === f.k;
              return (
                <button key={f.k} type="button" aria-pressed={on} onClick={() => setFilter(on ? "" : f.k)} className={`rounded-[18px] bg-white p-3.5 text-left ring-1 ${on ? "ring-2 ring-brand" : "ring-line hover:ring-brand/40"}`}>
                  <span className={`num block text-[26px] leading-none font-bold ${n ? f.tone : "text-muted"}`}>{n.toLocaleString("th-TH")} <span className="text-[14px] font-semibold">คน</span></span>
                  <span className="mt-1.5 block text-[14px] leading-snug font-semibold">{f.label}</span>
                </button>
              );
            })}
          </div>

          <Card className="mb-3 print:hidden">
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
              <label className="relative block">
                <span className="sr-only">ค้นหา</span>
                <Icon name="search" size={20} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
                <input className={`${inputCls} pl-10`} placeholder="ค้นหารหัส ชื่อ หรือชื่อเล่น" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
              <select className={inputCls} value={wh} onChange={(e) => setWh(e.target.value)} aria-label="คลัง">
                <option value="">ทุกคลัง</option>
                {whs.map((w) => <option key={w.id} value={w.id}>{w.code} {w.name}</option>)}
              </select>
              <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as DocType | "")} aria-label="เอกสาร">
                <option value="">ทุกเอกสาร</option>
                {DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_NAME[t]}</option>)}
              </select>
            </div>
          </Card>

          <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
            <p className="px-1 text-[14px] text-muted">แสดง {shown.length.toLocaleString("th-TH")} จาก {inWh.length.toLocaleString("th-TH")} คน · เรียงจากด่วนสุด</p>
            <span className="ml-auto flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => window.print()} disabled={!dueList.length}>พิมพ์รายงาน</Button>
              <Button size="sm" variant="ghost" onClick={exportCsv} disabled={!shown.length}>ส่งออก CSV</Button>
            </span>
          </div>

          {!shown.length ? (
            <div className="print:hidden"><Empty pose={rows.length ? "happy" : "ask"}>{rows.length ? "ไม่มีรายการตามเงื่อนไขนี้" : "ยังไม่มีพนักงานประเภท MOU ในคลังที่คุณดูแล"}</Empty></div>
          ) : (
            <ul className="grid gap-2 min-[1500px]:grid-cols-2 print:hidden">
              {shown.map((p) => (
                <li key={p.user_id} className="rounded-[20px] bg-white p-3.5 ring-1 ring-line">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold break-words">{nameOf(p)} {p.nickname && <span className="font-normal text-muted">({p.nickname})</span>}</p>
                      <p className="text-[14px] text-muted">{p.employee_code} · {p.position ?? "ไม่ระบุตำแหน่ง"}</p>
                    </div>
                    <Badge tone="blue">{whCode(p.warehouse_id)}</Badge>
                    {hr && <Button size="sm" variant="secondary" onClick={() => { setMsg(""); setEditing(p.user_id); }} aria-label={`กรอกวันหมดอายุของ ${nameOf(p)}`}>{p.docs.length ? "แก้วัน" : "กรอกวัน"}</Button>}
                  </div>
                  <dl className={`mt-3 grid gap-2 ${type ? "" : "grid-cols-2 md:grid-cols-4"}`}>
                    {types.map((t) => <DocCell key={t} name={DOC_NAME[t]} d={docOf(p, t)} />)}
                  </dl>
                </li>
              ))}
            </ul>
          )}

          <p className="mt-4 px-1 text-[13px] text-muted print:hidden">
            ข้อมูลส่วนบุคคล (PDPA): เก็บเฉพาะวันหมดอายุ ใช้เพื่อเตือนต่อเอกสารเท่านั้น · ไฟล์ที่ส่งออกหรือพิมพ์ ให้เก็บในที่ปลอดภัยและทำลายเมื่อใช้เสร็จ
          </p>

          {/* รายงานพิมพ์ A4 */}
          <section className="hidden print:block">
            <h1 className="text-lg font-bold">เอกสารพนักงาน MOU ใกล้หมดอายุ</h1>
            <p className="mb-2 text-[12px]">
              ข้อมูล ณ {thaiDateTime(new Date().toISOString())} · คลัง {wh ? whCode(wh) : whs.map((w) => w.code).join(", ")} · {type ? DOC_NAME[type] : "ทุกเอกสาร"} · {dueList.length} รายการ
            </p>
            <table className="print-table w-full border-collapse">
              <thead>
                <tr>{["ลำดับ", "คลัง", "รหัส", "ชื่อ", "ตำแหน่ง", "เอกสาร", "วันครบกำหนด", "คงเหลือ", "คำตอบพนักงาน"].map((h) => <th key={h} className="text-left">{h}</th>)}</tr>
              </thead>
              <tbody>
                {dueList.map(({ p, d }, i) => (
                  <tr key={`${p.user_id}${d.type}`}>
                    <td>{i + 1}</td><td>{whCode(p.warehouse_id)}</td><td>{p.employee_code}</td><td>{nameOf(p)}{p.nickname ? ` (${p.nickname})` : ""}</td><td>{p.position}</td>
                    <td>{DOC_NAME[d.type]}</td><td>{day(d.expires_on)}</td><td className="font-bold">{leftText(d.left)}</td><td>{d.reply ? REPLY_TEXT[d.reply] : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      {target && (
        <EditDocs
          key={target.user_id}
          person={target}
          warehouse={whCode(target.warehouse_id)}
          hasNext={shown.findIndex((r) => r.user_id === target.user_id) < shown.length - 1}
          onClose={() => setEditing(null)}
          onSaved={async (next) => {
            // จำคนถัดไปก่อนโหลดใหม่ (บันทึกแล้วลำดับในรายการเปลี่ยน)
            const i = shown.findIndex((r) => r.user_id === target.user_id);
            const to = next ? (shown[i + 1]?.user_id ?? null) : null;
            setMsg(`บันทึกวันหมดอายุของ ${nameOf(target)} แล้ว`);
            setEditing(to);
            await load();
          }}
        />
      )}
    </AppShell>
  );
}

const CELL = { red: "bg-[#fdecee] text-[#8f1420]", amber: "bg-[#fff6d6] text-[#6b4e00]", green: "bg-[#e5f5ec] text-[#14603c]" };

function DocCell({ name, d }: { name: string; d: MouDoc | null }) {
  return (
    <div className={`min-w-0 rounded-xl px-3 py-2 ${d ? CELL[docTone(d)] : "bg-paper text-muted"}`}>
      <dt className="text-[13px] font-semibold">{name}</dt>
      <dd>
        <span className="block text-[16px] leading-snug font-bold">{d ? leftText(d.left) : "ยังไม่กรอก"}</span>
        {d && <span className="block text-[12.5px] opacity-85">{day(d.expires_on)}</span>}
        {d?.reply && (
          <span className="mt-1.5 block rounded-lg bg-white/80 px-2 py-1 text-[12.5px] leading-snug font-semibold text-brand">
            {REPLY_TEXT[d.reply]}
            {d.replied_at && <span className="block font-normal text-muted">{thaiDateTime(d.replied_at)}</span>}
          </span>
        )}
      </dd>
    </div>
  );
}

function EditDocs({ person, warehouse, hasNext, onClose, onSaved }: { person: MouPerson; warehouse: string; hasNext: boolean; onClose: () => void; onSaved: (next: boolean) => Promise<void> }) {
  const { demo } = useApp();
  const old = Object.fromEntries(DOC_TYPES.map((t) => [t, docOf(person, t)?.expires_on ?? ""])) as Record<DocType, string>;
  const [v, setV] = useState(old);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const changed = DOC_TYPES.filter((t) => v[t] !== old[t]);
  const set = (t: DocType, x: string) => setV((o) => ({ ...o, [t]: x }));

  async function save(next: boolean) {
    setErr("");
    if (!changed.length) return next ? onSaved(true) : onClose();
    setBusy(true);
    try {
      await saveMouDocs(person.user_id, Object.fromEntries(changed.map((t) => [t, v[t] || null])), demo);
      await onSaved(next);
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }

  return (
    <Modal title="วันหมดอายุเอกสาร" onClose={() => !busy && !changed.length && onClose()}>
      <p className="-mt-2 mb-4 text-[15px]">
        <b>{nameOf(person)}</b> {person.nickname && `(${person.nickname})`} <span className="text-muted">· {person.employee_code} · {warehouse}</span>
      </p>
      <div className="space-y-3.5">
        {DOC_TYPES.map((t) => {
          const d = docOf(person, t);
          return (
            <div key={t}>
              <Field label={t === "report90" ? "รายงานตัว 90 วัน: วันครบกำหนดครั้งถัดไป" : `${DOC_NAME[t]}: วันหมดอายุ`}>
                <input type="date" className={inputCls} value={v[t]} onChange={(e) => set(t, e.target.value)} />
              </Field>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-muted">
                {v[t] && <span>{day(v[t])}</span>}
                {d && v[t] === old[t] && <span>· {leftText(d.left)}{d.reply ? ` · ${REPLY_TEXT[d.reply]}` : ""}</span>}
                {old[t] && !v[t] && <span className="font-semibold text-bad">จะลบวันที่นี้ และหยุดเตือน</span>}
                {t === "work_permit" && v.visa && v.visa !== v.work_permit && (
                  <button type="button" className="min-h-10 font-semibold text-brand underline" onClick={() => set("work_permit", v.visa)}>ใช้วันเดียวกับ VISA</button>
                )}
              </p>
            </div>
          );
        })}
        <p className="text-[13px] text-muted">แก้วันแล้ว การเตือนและคำตอบเดิมของเอกสารนั้นจะถูกล้าง และเริ่มนับใหม่ตามวันใหม่</p>
        {err && <Alert tone="error">{err}</Alert>}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <Button variant="secondary" onClick={onClose} disabled={busy}>ยกเลิก</Button>
          <Button onClick={() => save(false)} disabled={busy || !changed.length}>{busy ? "กำลังบันทึก..." : "บันทึก"}</Button>
          {hasNext && <Button variant="ghost" className="col-span-2" onClick={() => save(true)} disabled={busy}>{changed.length ? "บันทึก แล้วไปคนถัดไป" : "ข้ามไปคนถัดไป"}</Button>}
        </div>
      </div>
    </Modal>
  );
}
