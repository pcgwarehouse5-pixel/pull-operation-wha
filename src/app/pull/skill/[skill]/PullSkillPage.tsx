"use client";

// หน้าดึงกำลังคนทีละตำแหน่ง (ไฟล์ "Pull-Operation Operation & Dashboard" หน้า 2)
// เลือกพนักงานที่ "ว่าง" เข้าตำแหน่ง ดูต้องการ / รับงานแล้ว / ขาด แล้วกดบันทึกการจอง
// หัวหน้าเปิดดูการจองของอีกคลังในหน่วยงานเดียวกันได้ (ดูอย่างเดียว) และเห็นแนวทางว่าควรดึงคนจากคลังไหน
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Button, Card, Loading, Modal, inputCls } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { BoardBar, ProgressBar, SkillIcon } from "@/components/pull/PullUI";
import { SaveBar } from "@/components/pull/SaveBar";
import { ECOM_REMARK, EcomRemark } from "@/components/pull/EcomRemark";
import { usePullSelection } from "@/components/pull/usePullSelection";
import { usePullBoardAll } from "@/components/pull/usePullBoard";
import { usePullWarehouses } from "@/components/pull/usePullWarehouses";
import { errText, sb } from "@/lib/supabase";
import { useOptions } from "@/lib/useOptions";
import { todayIso } from "@/lib/shifts";
import { shortDay } from "@/lib/format";
import { addDays } from "@/lib/pull-data";
import { STATUS_LABEL, hhmm, staffShortage, type Booking, type PoolPerson, type PoolStatus } from "@/lib/pull";
import { JOB, jobPositions, positionOptions, visiblePool } from "@/lib/pull-filter";
import { adviceText, poolFor, pullAdvice } from "@/lib/pull-group";

type Conflict = { user_id: string; name?: string; reason: string };
const ORDER: Record<PoolStatus, number> = { ready: 0, booked_here: 1, busy: 2, unavailable: 3 };
const TONE: Record<PoolStatus, string> = {
  ready: "bg-[#e6f4ec] text-ok",
  booked_here: "bg-sky text-brand",
  busy: "bg-[#fdf3e1] text-[#b45309]",
  unavailable: "bg-[#fdecec] text-bad",
};
const AV = ["#7c3aed", "#2563eb", "#0f8b8d", "#e5484d", "#e8930c", "#1e8e5a", "#db2777"];
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join("");
const avColor = (id: string) => AV[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % AV.length];

export default function PullSkillPage({ skill }: { skill: string }) {
  const { profile, demo } = useApp();
  const today = todayIso();
  const { whs, canBook, peersOf } = usePullWarehouses();
  const sel = usePullSelection(whs, profile.warehouse_id);
  // โหลดทุกคลังในหน่วยงานเดียวกัน (คลังที่เลือกอยู่ลำดับแรก) เพื่อคำนวณแนวทางดึงคนข้ามคลัง
  const group = useMemo(() => peersOf(sel.wh), [peersOf, sel.wh]);
  const ids = useMemo(() => (sel.wh ? [sel.wh, ...group.map((w) => w.id).filter((id) => id !== sel.wh)] : []), [sel.wh, group]);
  const all = usePullBoardAll(ids, sel.date, sel.shift);
  const { err, reload, at } = all;
  const data = useMemo(() => {
    const b = all.data?.boards.find((x) => x.wh === sel.wh);
    if (!all.data || !b) return null;
    return { reqs: b.reqs, bookings: b.bookings, pool: poolFor(all.data.pool, sel.wh), ecom: all.data.ecom };
  }, [all.data, sel.wh]);
  const opts = useOptions(["pull_cancel_reason"]);
  const searchRef = useRef<HTMLInputElement>(null);

  const [pending, setPending] = useState<string[]>([]);
  const [q, setQ] = useState("");
  // ตั้งต้นที่คลังของผู้ใช้ และตำแหน่งของงานที่กำลังดึง (เปลี่ยนเป็น "ทุกคลัง/ทุกตำแหน่ง" ได้)
  const [src, setSrc] = useState(profile.warehouse_id ?? "");
  const [pos, setPos] = useState<string>(JOB);
  const [skillPos, setSkillPos] = useState<string[] | null>(null);
  const [status, setStatus] = useState<PoolStatus | "">("");
  const [scope, setScope] = useState<"skill" | "all">("skill");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [cancelling, setCancelling] = useState<Booking | null>(null);

  // ตำแหน่งที่งานนี้สังกัด (จากหน้าทักษะ) · โหมดตัวอย่างใช้ตำแหน่งของคนที่มีทักษะนี้แทน
  useEffect(() => {
    if (demo) return;
    let live = true;
    sb().from("skills").select("position").eq("name", skill).eq("is_active", true)
      .then(({ data: r }) => { if (live) setSkillPos([...new Set((r ?? []).map((x: { position: string }) => x.position))]); });
    return () => { live = false; };
  }, [demo, skill]);

  const mineWh = canBook(sel.wh);
  const canEdit = sel.date >= today && mineWh;
  const changeSel = (fn: () => void) => {
    fn();
    setPending([]);
    setMsg(null);
  };
  const bar = (
    <BoardBar
      title="ดึงกำลังคนทีละตำแหน่ง"
      sub={`${whs.find((w) => w.id === sel.wh)?.code ?? ""}${canBook(sel.wh) ? "" : " (ดูอย่างเดียว)"} · ${shortDay(sel.date)} · ${sel.shiftLabel(sel.shift)}`}
      whs={whs} wh={sel.wh} setWh={(v) => changeSel(() => sel.setWh(v))} date={sel.date} setDate={(v) => changeSel(() => sel.setDate(v))}
      shift={sel.shift} setShift={(v) => changeSel(() => sel.setShift(v))} max={addDays(today, 60)} onRefresh={reload} at={at} meetings={sel.meetings}
    />
  );
  if (!sel.wh) return <AppShell title={skill} back="/pull" minRole="supervisor" wide>{bar}<Alert tone="warning">คุณยังไม่มีคลังที่ดูแล</Alert></AppShell>;
  if (!data) return <AppShell title={skill} back="/pull" minRole="supervisor" wide>{bar}{err ? <Alert tone="error">{err}</Alert> : <Loading />}</AppShell>;

  const req = data.reqs.find((r) => r.skill_name === skill);
  const need = req?.complete ? req.required : null;
  const mine = data.bookings.filter((b) => b.skill_name === skill);
  const booked = mine.length;
  const short = need === null ? null : Math.max(0, need - booked);
  const byId = new Map(data.pool.map((p) => [p.user_id, p]));
  const selectable = (p: PoolPerson) => canEdit && p.status === "ready" && p.skills.includes(skill) && !!req;
  const sources = [...new Map(data.pool.map((p) => [p.warehouse_id, p.warehouse_code])).entries()].sort((a, b) => a[1].localeCompare(b[1], "th", { numeric: true }));
  const whFilter = sources.some(([id]) => id === src) ? src : "";
  const jobPos = jobPositions(skillPos, data.pool, skill);
  const posOpts = positionOptions(data.pool, { skill, scope, wh: whFilter });
  const posFilter = pos === JOB && !jobPos.length ? "" : pos;
  const vis = visiblePool(data.pool, { skill, scope, wh: whFilter, pos: posFilter, jobPos, status, q });
  const list = vis.shown.sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.start_min ?? 9999) - (b.start_min ?? 9999) || a.employee_code.localeCompare(b.employee_code));
  const totalWithSkill = data.pool.filter((p) => p.status !== "unavailable" && p.skills.includes(skill)).length;
  const lack = req && need ? staffShortage([req], data.pool).rows[0] : undefined;
  const whCode = whs.find((w) => w.id === sel.wh)?.code ?? "";
  const boards = (all.data?.boards ?? []).map((b) => ({ ...b, code: whs.find((w) => w.id === b.wh)?.code ?? "" }));
  const tip = boards.length > 1 ? pullAdvice(boards, all.data?.pool ?? [], sel.wh).find((a) => a.skill === skill) : undefined;

  const toggle = (p: PoolPerson) => {
    if (!selectable(p)) return;
    setPending((s) => (s.includes(p.user_id) ? s.filter((x) => x !== p.user_id) : [...s, p.user_id]));
  };

  async function save() {
    if (!pending.length) return;
    setBusy(true);
    setMsg(null);
    try {
      let res: { booked: number; conflicts: Conflict[] };
      if (demo) {
        res = demo.previewBookPull(sel.wh, sel.date, sel.shift, pending, skill);
        reload();
      } else {
        const { data: r, error } = await sb().rpc("book_pull", { p_to_wh: sel.wh, p_date: sel.date, p_shift: sel.shift, p_items: pending.map((u) => ({ user_id: u, skill })) });
        if (error) throw error;
        res = r as { booked: number; conflicts: Conflict[] };
        reload();
      }
      setPending([]);
      if (res.conflicts.length) setConflicts(res.conflicts.map((c) => ({ ...c, name: c.name ?? byId.get(c.user_id)?.name })));
      if (res.booked) setMsg({ tone: "success", text: `บันทึกแล้ว ${res.booked} คนรับงานแล้ว · แจ้งพนักงานและหัวหน้าคลังต้นทางแล้ว${demo ? " (โหมดตัวอย่าง ไม่ได้บันทึกจริง)" : ""}` });
    } catch (e) {
      setMsg({ tone: "error", text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function cancelBooking(b: Booking, reason: string) {
    try {
      if (demo) {
        demo.previewCancelPull(b.id);
        reload();
      } else {
        const { error } = await sb().rpc("cancel_pull_booking", { p_id: b.id, p_reason: reason });
        if (error) throw error;
        reload();
      }
      setCancelling(null);
      setMsg({ tone: "success", text: `ยกเลิกการจอง ${byId.get(b.user_id)?.name ?? ""} แล้ว (แจ้งพนักงานแล้ว)${demo ? " · โหมดตัวอย่าง" : ""}` });
    } catch (e) {
      setMsg({ tone: "error", text: errText(e) });
      setCancelling(null);
    }
  }

  const chosen: { id: string; person?: PoolPerson; booking?: Booking }[] = [
    ...mine.map((b) => ({ id: b.user_id, person: byId.get(b.user_id), booking: b })),
    ...pending.map((u) => ({ id: u, person: byId.get(u) })),
  ];
  const slots = Math.max(need ?? 0, chosen.length);
  const ecomPending = pending.filter((u) => data.ecom?.has(u));
  const ecomNames = ecomPending.map((u) => byId.get(u)?.name ?? "พนักงาน").join(", ");

  return (
    <AppShell title={skill} back="/pull" minRole="supervisor" wide>
      {bar}
      {err && <div className="mb-4"><Alert tone="error">{err}</Alert></div>}

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="flex items-center gap-3">
            <SkillIcon name={skill} size={64} />
            <span className="text-2xl font-bold text-ink">{skill}</span>
          </span>
          <div className="flex gap-6 sm:border-l sm:border-line sm:pl-6">
            <Big label="ต้องการ" value={need} color="text-brand" />
            <Big label="รับงานแล้ว" value={booked} color="text-ok" />
            <Big label="ขาด" value={short} color="text-[#e5484d]" />
          </div>
          <div className="min-w-56 flex-1"><ProgressBar booked={booked} need={need} /></div>
        </div>
        {!req && <div className="mt-3"><Alert tone="warning">คลังนี้ไม่ได้เปิดทักษะ “{skill}” ให้ดึง <Link href="/pull" className="font-semibold underline">กลับหน้าสรุป</Link></Alert></div>}
        {req && need === null && (
          <p className="mt-3 text-[14px] font-semibold text-[#8a6500]">
            ยังไม่มีจำนวนที่ต้องการ ({req.missing}) · ยังดึงคนได้ <Link href="/pull/workload" className="underline">กรอกปริมาณงาน</Link>
          </p>
        )}
        {lack && lack.short > 0 && (
          <div className="mt-3">
            <Alert tone="error">
              <b>กำลังคนไม่พอ</b> · ต้องการ {lack.need} คน แต่มีคนที่มีทักษะนี้และว่างในกะนี้ (รวมที่รับงานแล้ว) {lack.have} คน · ขาด {lack.short} คน
            </Alert>
          </div>
        )}
        {!mineWh && (
          <div className="mt-3"><Alert tone="info"><b>ดูอย่างเดียว</b> · กำลังดูการจองของ {whCode} (คลังในหน่วยงานเดียวกัน) · จองหรือยกเลิกได้เฉพาะคลังที่คุณดูแล</Alert></div>
        )}
        {mineWh && sel.date < today && <p className="mt-3 text-[14px] font-semibold text-muted">วันที่ผ่านไปแล้ว ดูได้อย่างเดียว</p>}
        {tip && (
          <div className={`mt-3 flex items-start gap-2 rounded-2xl p-3 ring-1 ${tip.short > 0 ? "bg-[#fdecec] ring-[#f5b5b7]" : tip.borrow.length ? "bg-[#fff8e1] ring-[#f2dc8f]" : "bg-[#eaf7f0] ring-[#bfe3cf]"}`}>
            <Icon name="bulb" size={22} className="mt-0.5 shrink-0 text-warn" />
            <p className="text-[15px] text-ink"><b>แนวทางดึงคน:</b> {adviceText(tip, whCode)} <span className="block text-[12px] text-muted">เป็นแนวทางเท่านั้น ไม่ล็อกการจอง</span></p>
          </div>
        )}
      </Card>

      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {data.ecom === null && <div className="mb-4"><Alert tone="warning">โหลด{ECOM_REMARK}ไม่สำเร็จ ตอนนี้จึงยังไม่ขึ้นเตือน · กดปุ่มรีเฟรชด้านบนอีกครั้ง</Alert></div>}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-brand">
              <Icon name="users" size={24} /> รายชื่อพนักงาน <span className="font-semibold text-muted">(มีทักษะนี้ในกะนี้ {totalWithSkill} คน)</span>
            </h2>
            <label className="relative w-full sm:w-64">
              <span className="sr-only">ค้นหาชื่อพนักงาน</span>
              <Icon name="search" size={20} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
              <input ref={searchRef} className={`${inputCls} pl-10`} placeholder="ค้นหาชื่อ รหัส" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
            <select className={inputCls} value={whFilter} onChange={(e) => setSrc(e.target.value)} aria-label="คลังต้นทาง">
              <option value="">ทุกคลัง</option>
              {sources.map(([id, code]) => (
                <option key={id} value={id}>คลัง {code}</option>
              ))}
            </select>
            <select className={inputCls} value={posFilter} onChange={(e) => setPos(e.target.value)} aria-label="ตำแหน่ง">
              {jobPos.length > 0 && <option value={JOB}>ตำแหน่งที่ดึง: {jobPos.join(", ")}</option>}
              <option value="">ทุกตำแหน่ง</option>
              {posOpts.map((o) => (
                <option key={o.position} value={o.position}>{o.position} ({o.count})</option>
              ))}
            </select>
            <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as PoolStatus | "")} aria-label="สถานะ">
              <option value="">ทุกสถานะ</option>
              <option value="ready">ว่าง</option>
              <option value="booked_here">รับงานแล้ว</option>
              <option value="busy">ติดภารกิจ</option>
            </select>
            <select className={inputCls} value={scope} onChange={(e) => setScope(e.target.value as "skill" | "all")} aria-label="ทักษะ">
              <option value="skill">มีทักษะนี้</option>
              <option value="all">ทุกคน</option>
            </select>
          </div>

          <ul className="mt-3 max-h-[38rem] space-y-1.5 overflow-y-auto pr-1">
            {list.map((p) => {
              const on = pending.includes(p.user_id);
              const can = selectable(p);
              const hasSkill = p.skills.includes(skill);
              return (
                <li key={p.user_id}>
                  <button
                    type="button"
                    onClick={() => toggle(p)}
                    disabled={!can}
                    aria-pressed={on}
                    className={`flex w-full items-center gap-3 rounded-xl p-2.5 text-left ring-1 transition ${on ? "bg-sky ring-brand" : "bg-white ring-line"} ${can ? "hover:ring-brand/50" : "cursor-default"} ${p.status === "unavailable" ? "opacity-70" : ""}`}
                  >
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ring-2 ${on ? "bg-brand text-white ring-brand" : p.status === "booked_here" ? "bg-[#c9d4ea] text-white ring-[#c9d4ea]" : can ? "bg-white ring-[#b8c2d8]" : "bg-paper ring-line"}`}>
                      {(on || p.status === "booked_here") && <Icon name="check" size={16} />}
                    </span>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[15px] font-bold text-white" style={{ background: avColor(p.user_id) }}>{initials(p.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-semibold text-ink">{p.name}{p.nickname ? ` (${p.nickname})` : ""}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {p.employee_code} · {p.warehouse_code} · {p.shift_code ? `${p.shift_code} ${hhmm(p.start_min)}` : "ไม่มีกะ"}
                      </span>
                      <EcomRemark task={data.ecom?.get(p.user_id)} />
                    </span>
                    <span className="flex max-w-[45%] shrink-0 flex-col items-end gap-1">
                      <span className={`rounded-lg px-2.5 py-1 text-right text-[13px] leading-snug font-bold break-words ${TONE[p.status]}`}>{p.status === "booked_here" && p.booked_skill !== skill ? `รับงาน ${p.booked_skill} แล้ว` : STATUS_LABEL[p.status]}</span>
                      {p.status !== "ready" && p.status !== "booked_here" && <span className="max-w-32 truncate text-[12px] text-muted">{p.reason}</span>}
                      {!hasSkill && <span className="text-[12px] text-muted">ไม่มีทักษะนี้</span>}
                    </span>
                  </button>
                </li>
              );
            })}
            {list.length === 0 && (
              <li className="py-8 text-center text-muted">
                ไม่พบพนักงานตามเงื่อนไข
                {(whFilter || posFilter) && (
                  <button type="button" className="mt-2 block w-full font-semibold text-brand underline" onClick={() => { setSrc(""); setPos(""); }}>ดูทุกคลัง ทุกตำแหน่ง</button>
                )}
              </li>
            )}
          </ul>
          <p className="mt-2 text-[13px] text-muted">
            ว่าง = เข้ากะนี้ตามตารางกะ ไม่ได้ลา และยังไม่ถูกจอง · รับงานแล้ว = จองเข้าคลังนี้แล้ว · 1 คนจองได้ 1 คลังต่อวัน
            {vis.hidden > 0 && <> · ไม่แสดงคนที่ไม่พร้อมในกะนี้ (ลา วันหยุด เข้าอีกกะ) {vis.hidden} คน</>}
          </p>
        </Card>

        <Card className="lg:sticky lg:top-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-brand">
              <Icon name="users" size={24} /> พนักงานที่เลือกแล้ว <span className="whitespace-nowrap text-brand">({chosen.length} / {need ?? "—"})</span>
            </h2>
            {pending.length > 0 && (
              <Button variant="ghost" size="sm" className="text-bad" onClick={() => setPending([])}>
                <Icon name="trash" size={18} /> ล้างที่เลือก
              </Button>
            )}
          </div>
          <ol className="mt-3 space-y-2">
            {Array.from({ length: slots }, (_, i) => {
              const c = chosen[i];
              if (!c)
                return (
                  <li key={`empty-${i}`}>
                    <button type="button" disabled={!canEdit} onClick={() => searchRef.current?.focus()} className="flex min-h-14 w-full items-center gap-3 rounded-xl border-2 border-dashed border-line px-3 text-left text-brand disabled:text-muted">
                      <span className="w-6 text-center font-bold text-muted">{i + 1}</span>
                      <span className="flex flex-1 items-center justify-center gap-2 font-semibold"><Icon name="plus" size={20} /> เพิ่มพนักงาน</span>
                    </button>
                  </li>
                );
              const p = c.person;
              return (
                <li key={c.id} className={`flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 ring-1 ${c.booking ? "bg-white ring-line" : "bg-sky ring-brand/40"}`}>
                  <span className="w-6 text-center font-bold text-muted">{i + 1}</span>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-white" style={{ background: avColor(c.id) }}>{initials(p?.name ?? "?")}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{p?.name ?? "พนักงาน"}</span>
                    <span className="block text-[12px] text-muted">{p?.warehouse_code ?? ""}{c.booking ? " · รับงานแล้ว" : " · รอบันทึก"}</span>
                    <EcomRemark task={data.ecom?.get(c.id)} />
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => (c.booking ? setCancelling(c.booking) : setPending((s) => s.filter((x) => x !== c.id)))}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-muted ring-1 ring-line hover:text-bad"
                      aria-label={c.booking ? `ยกเลิกการจอง ${p?.name ?? ""}` : `เอาออก ${p?.name ?? ""}`}
                    >
                      <Icon name="close" size={20} />
                    </button>
                  )}
                </li>
              );
            })}
            {slots === 0 && <li className="py-6 text-center text-muted">ยังไม่มีจำนวนที่ต้องการ เลือกพนักงานจากรายชื่อได้เลย</li>}
          </ol>
          {ecomPending.length > 0 && (
            <div className="mt-4">
              <Alert tone="warning"><b>{ECOM_REMARK} {ecomPending.length} คน</b> · {ecomNames} · หัวหน้ามอบหมายงาน ECOM ไว้วันนี้แล้ว ตรวจสอบก่อนบันทึก (ยังจองได้)</Alert>
            </div>
          )}
          {canEdit && (
            <div className="mt-4 hidden gap-2 lg:flex">
              <Button variant="secondary" className="flex-1" onClick={() => setPending([])} disabled={!pending.length || busy}>
                <Icon name="close" size={20} /> ยกเลิก
              </Button>
              <Button className="flex-[2]" onClick={save} disabled={!pending.length || busy}>
                <Icon name="check" size={20} /> {busy ? "กำลังบันทึก…" : `บันทึกการจอง (${chosen.length} / ${need ?? "—"})`}
              </Button>
            </div>
          )}
        </Card>
      </div>

      {pending.length > 0 && canEdit && (
        <SaveBar className="lg:hidden" text={`เลือกแล้ว ${pending.length} คน`} warn={ecomPending.length ? `${ECOM_REMARK} ${ecomPending.length} คน · ${ecomNames}` : undefined} busy={busy} onCancel={() => setPending([])} onSave={save} saveLabel={`บันทึกการจอง (${chosen.length}/${need ?? "—"})`} />
      )}

      {conflicts.length > 0 && (
        <Modal title="บางคนจองไม่ได้" onClose={() => setConflicts([])}>
          <p className="text-muted">คนที่เหลือบันทึกเรียบร้อยแล้ว รายชื่อต่อไปนี้จองไม่ได้:</p>
          <ul className="mt-3 space-y-2">
            {conflicts.map((c) => (
              <li key={c.user_id} className="rounded-xl bg-[#fdecec] p-3">
                <b className="text-ink">{c.name ?? "พนักงาน"}</b> <span className="text-bad">· {c.reason}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end"><Button onClick={() => setConflicts([])}>รับทราบ</Button></div>
        </Modal>
      )}

      {cancelling && (
        <CancelDialog
          name={byId.get(cancelling.user_id)?.name ?? "พนักงาน"}
          reasons={(opts.pull_cancel_reason ?? []).filter((o) => o.is_active).map((o) => o.label)}
          onClose={() => setCancelling(null)}
          onConfirm={(r) => cancelBooking(cancelling, r)}
        />
      )}
    </AppShell>
  );
}

function Big({ label, value, color }: { label: string; value: number | null; color: string }) {
  return (
    <div>
      <p className="text-[15px] font-semibold text-muted">{label}</p>
      <p className="leading-none"><span className={`text-5xl font-bold tabular-nums ${color}`}>{value ?? "—"}</span> <span className={`text-xl font-bold ${color}`}>คน</span></p>
    </div>
  );
}

function CancelDialog({ name, reasons, onClose, onConfirm }: { name: string; reasons: string[]; onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`ยกเลิกการจอง · ${name}`} onClose={onClose}>
      <p className="text-muted">{reasons.length ? "เลือกเหตุผล" : "พิมพ์เหตุผล"} (ระบบแจ้งพนักงานว่ายกเลิกแล้ว)</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {reasons.map((r) => (
          <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={`min-h-12 rounded-xl px-3 text-left font-semibold ring-1 ${reason === r ? "bg-sky text-brand ring-brand" : "bg-white text-ink ring-line"}`}>
            {r}
          </button>
        ))}
      </div>
      <input className={`${inputCls} mt-3`} placeholder={reasons.length ? "รายละเอียดเพิ่มเติม (ไม่บังคับ)" : "เหตุผลการยกเลิก"} maxLength={150} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={busy}>ไม่ยกเลิก</Button>
        <Button
          variant="danger"
          disabled={(reasons.length ? !reason : !note.trim()) || busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm(!reason ? note.trim() : note.trim() ? `${reason}: ${note.trim()}` : reason);
            setBusy(false);
          }}
        >
          ยืนยันการยกเลิก
        </Button>
      </div>
    </Modal>
  );
}
