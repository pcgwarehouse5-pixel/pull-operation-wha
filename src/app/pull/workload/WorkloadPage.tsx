"use client";

// บันทึกปริมาณงานประจำวัน (สไลด์ "ตรรกะก่อนดึงคน" ขั้นที่ 5): กรอกยอดงานคาดการณ์ต่อวัน/กะ แล้วเห็นคนที่ต้องการทันที
// พอไม่พอ: ประเมินจากคนของทุกคลังในหน่วยงานรวมกันตามทักษะ (ใช้คนร่วมกัน WH5 + WH32) รวมความต้องการของคลังอื่นที่กรอกแล้ว
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Button, Card, Loading, inputCls } from "@/components/ui";
import { Icon, type IconName } from "@/components/Icon";
import { BarDate, BarSelect, PullBar, SkillIcon } from "@/components/pull/PullUI";
import { GroupSummary } from "@/components/pull/GroupSummary";
import { usePullWarehouses } from "@/components/pull/usePullWarehouses";
import { usePullSelection } from "@/components/pull/usePullSelection";
import { errText, sb } from "@/lib/supabase";
import { useOptions } from "@/lib/useOptions";
import { todayIso } from "@/lib/shifts";
import { shortDay, thaiDate } from "@/lib/format";
import { isGlobal, ROLE_RANK } from "@/lib/types";
import { addDays, loadBookings, loadPool, loadPullConfig, loadRequirements, loadWorkloads, volumesFor, type WorkloadRow } from "@/lib/pull-data";
import { groupPlan, type PeerBoard } from "@/lib/pull-group";
import {
  SHIFT_LABEL, activeTasks, formatTyping, hoursOf, inputTypes, num, parseVolume, readiness, requirementRows, skillRequirements, skillStyle, splitChildren, splitVolume, staffShortage, totalRequired, typeVolume,
  type Booking, type PoolPerson, type PullConfig, type PullShift, type WorkloadType,
} from "@/lib/pull";

type Msg = { tone: "success" | "error" | "warning"; text: string } | null;

export default function WorkloadPage() {
  const { profile, warehouses, myWarehouseIds, demo } = useApp();
  const today = todayIso();
  const opts = useOptions(["pull_unit"]);
  const unitLabel = (v: string) => opts.pull_unit?.find((u) => u.value === v)?.label ?? v;
  const whs = useMemo(() => {
    const act = warehouses.filter((w) => w.is_active).sort((a, b) => a.code.localeCompare(b.code, "th", { numeric: true }));
    return isGlobal(profile.role) ? act : act.filter((w) => myWarehouseIds.includes(w.id));
  }, [warehouses, myWarehouseIds, profile.role]);
  const { wh, date, shift, meetings, setWh, setDate, setShift } = usePullSelection(whs, profile.warehouse_id);
  const { peersOf } = usePullWarehouses();

  const [cfg, setCfg] = useState<PullConfig | null>(null);
  const [loads, setLoads] = useState<WorkloadRow[]>([]);
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState<Msg>(null);
  const from = date < addDays(today, -1) ? date : addDays(today, -1);
  const to = date > addDays(today, 5) ? date : addDays(today, 5);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const c = demo ? demo.previewPullConfig() : await loadPullConfig();
        if (live) setCfg(c);
      } catch (e) {
        if (live) setMsg({ tone: "error", text: errText(e) });
      }
    })();
    return () => {
      live = false;
    };
  }, [demo]);

  useEffect(() => {
    if (!wh) return;
    let live = true;
    (async () => {
      try {
        const rows = demo ? demo.previewPullWorkloads().filter((r) => r.warehouse_id === wh) : await loadWorkloads(wh, from, to);
        if (live) {
          setLoads(rows);
          setVersion((v) => v + 1);
        }
      } catch (e) {
        if (live) setMsg({ tone: "error", text: errText(e) });
      }
    })();
    return () => {
      live = false;
    };
  }, [demo, wh, from, to, today]);

  // คนที่มีในกะนี้ (ใช้เตือนเมื่อกำลังคนไม่พอกับยอดงาน) · โหลดไม่ได้ก็ไม่เตือน ไม่ขวางการกรอก
  const poolKey = `${wh}|${date}|${shift}`;
  const [poolOf, setPoolOf] = useState<{ key: string; pool: PoolPerson[] } | null>(null);
  const pool = poolOf?.key === poolKey ? poolOf.pool : null;
  useEffect(() => {
    if (!wh) return;
    let live = true;
    const key = `${wh}|${date}|${shift}`;
    (async () => {
      try {
        const p = demo ? demo.previewPullPool(wh, date, shift) : await loadPool(wh, date, shift);
        if (live) setPoolOf({ key, pool: p });
      } catch {
        // โหลดไม่ได้ = ไม่เตือน (ไม่ขวางการกรอกยอดงาน)
      }
    })();
    return () => {
      live = false;
    };
  }, [demo, wh, date, shift]);

  // คลังอื่นในหน่วยงานเดียวกัน: ต้องการกี่คน (จากยอดที่เขากรอกแล้ว) + การจองของทุกคลัง · โหลดไม่ได้ = ดูเฉพาะคลังนี้
  const peerList = useMemo(() => peersOf(wh), [peersOf, wh]);
  const [groupOf, setGroupOf] = useState<{ key: string; peers: PeerBoard[]; own: Booking[] } | null>(null);
  const group = groupOf?.key === poolKey ? groupOf : null;
  useEffect(() => {
    if (!wh || peerList.length < 2) return;
    let live = true;
    const key = `${wh}|${date}|${shift}`;
    (async () => {
      try {
        const others = peerList.filter((w) => w.id !== wh);
        let peers: PeerBoard[];
        let own: Booking[];
        if (demo) {
          const c = demo.previewPullConfig();
          const vols = volumesFor(demo.previewPullWorkloads(), date, shift);
          peers = others.map((w) => ({ wh: w.id, code: w.code, reqs: skillRequirements(c, w.id, requirementRows(c, w.id, date, shift, vols)), bookings: demo.previewPullBookings(w.id, date, shift) }));
          own = demo.previewPullBookings(wh, date, shift);
        } else {
          [peers, own] = await Promise.all([
            Promise.all(others.map(async (w) => {
              const [reqs, bookings] = await Promise.all([loadRequirements(w.id, date, shift), loadBookings(w.id, date, shift)]);
              return { wh: w.id, code: w.code, reqs, bookings };
            })),
            loadBookings(wh, date, shift),
          ]);
        }
        if (live) setGroupOf({ key, peers, own });
      } catch {
        // โหลดคลังอื่นไม่ได้ = ประเมินเฉพาะคลังนี้ (ไม่ขวางการกรอก)
      }
    })();
    return () => {
      live = false;
    };
  }, [demo, wh, date, shift, peerList, version]);
  const whCode = whs.find((w) => w.id === wh)?.code ?? "";

  const isManager = isGlobal(profile.role) || (ROLE_RANK[profile.role] >= ROLE_RANK.supervisor && myWarehouseIds.includes(wh));
  const canEdit = date >= today || isManager;
  const maxDate = addDays(today, 90);

  async function save(values: Record<string, number | null>) {
    setMsg(null);
    const items = Object.entries(values).map(([type_id, volume]) => ({ type_id, volume }));
    try {
      if (demo) {
        demo.previewSavePullWorkloads(wh, date, shift, items);
        setLoads(demo.previewPullWorkloads().filter((r) => r.warehouse_id === wh));
      } else {
        const { error } = await sb().rpc("save_pull_workloads", { p_wh: wh, p_date: date, p_shift: shift, p_items: items });
        if (error) throw error;
        setLoads(await loadWorkloads(wh, from, to));
      }
      setVersion((v) => v + 1);
      const missing = items.filter((i) => i.volume === null).length;
      setMsg(
        missing
          ? { tone: "warning", text: `บันทึกแล้ว แต่ยังไม่ได้กรอก ${missing} ประเภทงาน (ทักษะที่ใช้ยอดนั้นยังคำนวณไม่ได้ ถ้าไม่มีงานให้ใส่ 0)${demo ? " · โหมดตัวอย่าง" : ""}` }
          : { tone: "success", text: `บันทึกยอดงาน ${shortDay(date)} ${SHIFT_LABEL[shift]} แล้ว ระบบคำนวณคนให้อัตโนมัติ${demo ? " (โหมดตัวอย่าง ไม่ได้บันทึกจริง)" : ""}` },
      );
      return true;
    } catch (e) {
      setMsg({ tone: "error", text: errText(e) });
      return false;
    }
  }

  const header = (
    <PullBar title="บันทึกปริมาณงานประจำวัน" sub="กรอกเพียงยอดงานคาดการณ์ ที่เหลือระบบคิดให้">
      <BarSelect label="คลัง" value={wh} onChange={setWh}>
        {whs.map((w) => (
          <option key={w.id} value={w.id}>{w.code}</option>
        ))}
      </BarSelect>
      <BarDate value={date} onChange={setDate} max={maxDate} />
      <BarSelect label="กะ" value={shift} onChange={(v) => setShift(v as PullShift)}>
        <option value="morning">{SHIFT_LABEL.morning} · ประชุม {meetings.morning}{cfg && wh ? ` · ${num(hoursOf(cfg, wh, "morning", date)?.hours)} ชม.` : ""}</option>
        <option value="night">{SHIFT_LABEL.night} · ประชุม {meetings.night}{cfg && wh ? ` · ${num(hoursOf(cfg, wh, "night", date)?.hours)} ชม.` : ""}</option>
      </BarSelect>
    </PullBar>
  );

  if (!cfg) return <AppShell title="บันทึกปริมาณงาน" minRole="supervisor" wide>{header}{msg ? <Alert tone="error">{msg.text}</Alert> : <Loading />}</AppShell>;
  if (!wh) return <AppShell title="บันทึกปริมาณงาน" minRole="supervisor" wide>{header}<Alert tone="warning">คุณยังไม่มีคลังที่ดูแล</Alert></AppShell>;

  const ready = readiness(cfg, wh, date);
  const saved = volumesFor(loads, date, shift);

  return (
    <AppShell title="บันทึกปริมาณงาน" minRole="supervisor" wide>
      {header}
      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {!(ready.skills && ready.productivity && ready.mapping && ready.hours) && (
        <div className="mb-4">
          <Alert tone="warning">
            การตั้งค่าของคลังนี้ยังไม่ครบ บางทักษะจะยังไม่มีตัวเลข
            {ROLE_RANK[profile.role] >= ROLE_RANK.supervisor ? <> · <Link href="/pull/settings" className="font-semibold underline">ไปตั้งค่า Pull</Link></> : " · แจ้งแอดมินคลังให้ตั้งค่า"}
          </Alert>
        </div>
      )}
      {!canEdit && (
        <div className="mb-4"><Alert tone="info">วันที่ผ่านไปแล้ว ดูได้อย่างเดียว (แก้ย้อนหลังได้เฉพาะแอดมินคลัง)</Alert></div>
      )}

      <WorkloadForm key={`${wh}-${date}-${shift}-${version}`} cfg={cfg} wh={wh} whCode={whCode} date={date} shift={shift} saved={saved} pool={pool} group={group} canEdit={canEdit} unitLabel={unitLabel} onSave={save} />

      <PlanStrip
        cfg={cfg}
        wh={wh}
        today={today}
        loads={loads}
        selected={{ date, shift }}
        onPick={(d, s) => {
          setDate(d);
          setShift(s);
          setMsg(null);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    </AppShell>
  );
}

const TYPE_ICON = (t: WorkloadType): IconName => (/เช็ค|ตรวจ/.test(t.name) ? "clipboard" : /โหลด/.test(t.name) ? "truck" : /จ่าย|หยิบ/.test(t.name) ? "cart" : /เติม/.test(t.name) ? "forklift" : "box");

function WorkloadForm({
  cfg, wh, whCode, date, shift, saved, pool, group, canEdit, unitLabel, onSave,
}: {
  cfg: PullConfig; wh: string; whCode: string; date: string; shift: PullShift; saved: Record<string, number>; pool: PoolPerson[] | null;
  group: { peers: PeerBoard[]; own: Booking[] } | null; canEdit: boolean; unitLabel: (v: string) => string;
  onSave: (v: Record<string, number | null>) => Promise<boolean>;
}) {
  // กรอกเฉพาะยอดหลัก/งานที่กรอกเอง · งานที่แตกจากยอดหลักระบบคิดยอดให้ (แสดงใต้ยอดหลัก)
  const types = inputTypes(cfg, wh, date);
  const tasks = activeTasks(cfg, wh);
  const initial = Object.fromEntries(types.map((t) => [t.id, saved[t.id] !== undefined ? formatTyping(String(saved[t.id])) : ""]));
  const [vals, setVals] = useState<Record<string, string>>(initial);
  const [busy, setBusy] = useState(false);
  // ตำแหน่งเคอร์เซอร์ที่ต้องวางคืนหลังใส่คอมมา (วางหลังหน้าจออัปเดต)
  const caret = useRef<{ id: string; pos: number } | null>(null);
  useLayoutEffect(() => {
    const c = caret.current;
    if (!c) return;
    caret.current = null;
    const el = document.getElementById(`v-${c.id}`) as HTMLInputElement | null;
    if (el && document.activeElement === el) el.setSelectionRange(c.pos, c.pos);
  });

  const parsed = Object.fromEntries(types.map((t) => [t.id, parseVolume(vals[t.id] ?? "")]));
  const bad = types.filter((t) => !parsed[t.id].ok);
  const dirty = types.some((t) => (vals[t.id] ?? "") !== initial[t.id]);
  const volumes = Object.fromEntries(types.map((t) => [t.id, parsed[t.id].value]));
  const reqs = skillRequirements(cfg, wh, requirementRows(cfg, wh, date, shift, volumes));
  const total = totalRequired(reqs);
  const hours = hoursOf(cfg, wh, shift, date)?.hours;
  // มีคลังอื่นในหน่วยงาน: รวมความต้องการ (ยอดที่กำลังกรอกของคลังนี้ + ที่คลังอื่นบันทึกแล้ว) เทียบคนทุกคลังตามทักษะ
  const plan = pool && group ? groupPlan([{ wh, code: whCode, reqs, bookings: group.own }, ...group.peers], pool) : null;
  const lack = plan ? plan.lack : pool ? staffShortage(reqs, pool) : null;
  const lackOf = new Map((lack?.rows ?? []).map((r) => [r.skill, r]));
  const allCodes = plan ? plan.perWh.map((w) => w.code).join(" + ") : "";

  async function submit() {
    if (bad.length) return;
    setBusy(true);
    await onSave(volumes);
    setBusy(false);
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <Card>
        <h2 className="text-xl font-bold text-brand">กรอกปริมาณงาน {shortDay(date)}</h2>
        <p className="text-[14px] text-muted">
          {thaiDate(date)} · {SHIFT_LABEL[shift]} {num(hours)} ชม. · กรอกเฉพาะปริมาณงาน ระบบแตกยอดและคำนวณจำนวนคนที่ต้องการให้อัตโนมัติ (ไม่มีงานให้ใส่ 0)
        </p>
        {types.length === 0 && <div className="mt-4"><Alert tone="warning">ยังไม่มีประเภทงานของคลังนี้ (ตั้งที่ ตั้งค่า Pull → ผูกประเภทงาน)</Alert></div>}
        <ul className="mt-4 space-y-3">
          {types.map((t) => {
            const st = skillStyle(t.name);
            const users = tasks.filter((k) => k.workload_type_id === t.id).map((k) => k.skill_name);
            const kids = splitChildren(cfg, t.id, date);
            const invalid = !parsed[t.id].ok;
            const src = parsed[t.id].value;
            return (
              <li key={t.id} className="rounded-2xl p-3 ring-1" style={{ background: st.tint, borderColor: st.color, boxShadow: `inset 0 0 0 1px ${st.color}33` }}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white" style={{ background: st.color }}>
                    <Icon name={TYPE_ICON(t)} size={26} />
                  </span>
                  <label htmlFor={`v-${t.id}`} className="min-w-0 flex-1 text-[17px] font-bold text-ink">{t.name}</label>
                  <div className="flex w-full items-center gap-2 sm:w-auto">
                    <input
                      id={`v-${t.id}`}
                      inputMode="decimal"
                      className={`${inputCls} min-w-0 text-center text-2xl font-bold sm:w-44 ${invalid ? "ring-2 ring-bad" : ""}`}
                      value={vals[t.id] ?? ""}
                      disabled={!canEdit}
                      placeholder="ยังไม่กรอก"
                      onChange={(e) => {
                        // ใส่คอมมาคั่นหลักพันขณะพิมพ์ แล้ววางเคอร์เซอร์หลังตัวเลขที่เพิ่งพิมพ์ (ไม่ให้เด้งไปหน้าสุดจนเลขกลับหลัง)
                        const el = e.target;
                        const next = typeVolume(el.value, el.selectionStart ?? el.value.length);
                        caret.current = { id: t.id, pos: next.caret };
                        setVals((v) => ({ ...v, [t.id]: next.text }));
                      }}
                    />
                    <span className="w-14 shrink-0 text-[17px] font-semibold text-ink">{unitLabel(t.unit)}</span>
                  </div>
                </div>
                <p className="mt-1.5 pl-[3.75rem] text-[13px] text-muted">
                  {invalid ? (
                    <span className="font-semibold text-bad">ใส่ตัวเลข 0 ขึ้นไป</span>
                  ) : kids.length ? (
                    `ระบบแตกยอดให้ ${kids.length} งานด้านล่างอัตโนมัติ${users.length ? ` · ใช้คำนวณ: ${users.join(", ")}` : ""}`
                  ) : users.length ? (
                    `ใช้คำนวณ: ${users.join(", ")}`
                  ) : (
                    "ยังไม่ได้ผูกทักษะ (ไม่นำไปคำนวณ)"
                  )}
                </p>
                {kids.length > 0 && (
                  <ul className="mt-2 space-y-1.5 sm:pl-[3.75rem]" aria-label={`ยอดที่แตกจาก ${t.name}`}>
                    {kids.map(({ type, split }) => {
                      const out = src === null || invalid ? null : splitVolume(src, split);
                      const who = tasks.filter((k) => k.workload_type_id === type.id).map((k) => k.skill_name);
                      return (
                        <li key={type.id} className="flex flex-wrap items-baseline gap-x-2 rounded-xl bg-white/80 px-3 py-2 ring-1 ring-line">
                          <Icon name="arrow" size={16} className="shrink-0 self-center text-muted" />
                          <span className="min-w-0 flex-1 text-[15px] font-semibold text-ink">{type.name}</span>
                          <span className="text-[13px] text-muted">
                            {num(split.share_pct)}%{split.divisor !== 1 ? ` ÷ ${num(split.divisor)}` : ""}
                          </span>
                          <span className="text-[16px] font-bold text-ink">
                            {out === null ? "—" : num(out)} {unitLabel(type.unit)}
                          </span>
                          {who.length > 0 && <span className="w-full pl-6 text-[12px] text-muted">{who.join(", ")}</span>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        {canEdit && types.length > 0 && (
          <Button size="lg" className="mt-4 w-full" onClick={submit} disabled={busy || bad.length > 0}>
            <Icon name="check" size={22} /> {busy ? "กำลังบันทึก…" : dirty ? "บันทึก & คำนวณอัตโนมัติ" : "บันทึก & คำนวณอัตโนมัติ (ไม่มีการเปลี่ยนแปลง)"}
          </Button>
        )}
      </Card>

      <Card>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-brand">ผลคำนวณทันที</h2>
            <p className="text-[14px] text-muted">จำนวนคนที่ต้องการ ตามปริมาณงานและ Productivity Target{dirty ? " · ยังไม่บันทึก" : ""}</p>
          </div>
          <Link href="/pull/requirements" className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl px-2 text-[15px] font-semibold text-brand hover:bg-brand/6">
            วิธีคำนวณ <Icon name="next" size={18} />
          </Link>
        </div>
        {plan && <GroupSummary plan={plan} selected={wh} embedded title={`กำลังคน ${allCodes} พอไหม${dirty ? " (รวมยอดที่ยังไม่บันทึก)" : ""}`} />}
        {!plan && lack && lack.short > 0 && (
          <div className="mt-3">
            <Alert tone="error">
              <b>กำลังคนไม่พอ</b> · ต้องการ {lack.need} คน แต่จัดคนที่ว่างในกะนี้ลงได้ {lack.fill} คน · <b>ขาด {lack.short} คน</b>
              {lack.rows.some((x) => x.short > 0) && <> ({lack.rows.filter((x) => x.short > 0).map((x) => `${x.skill} ขาด ${x.short}`).join(", ")})</>}
              {" "}· พิจารณาขอคนจากคลังอื่น ปรับกะ หรือเลื่อนงาน
            </Alert>
          </div>
        )}
        <ul className="mt-3 space-y-2.5">
          {reqs.map((r) => {
            const st = skillStyle(r.skill_name);
            const l = lackOf.get(r.skill_name);
            return (
              <li key={r.skill_name} className={`flex flex-wrap items-center gap-3 rounded-2xl p-3 ring-1 ${l && l.short > 0 ? "ring-2 ring-bad" : "ring-line"}`} style={{ background: st.tint }}>
                <SkillIcon name={r.skill_name} size={44} />
                <span className="min-w-0 flex-1 text-[16px] leading-snug font-bold break-words text-ink">
                  {r.skill_name}
                  {l && (
                    <span className={`block text-[13px] font-semibold ${l.short > 0 ? "text-bad" : "text-muted"}`}>
                      {plan ? `${allCodes} ต้องการรวม ${l.need} · มีคนว่าง ${l.have} คน` : `มีคนว่าง ${l.have} คน`}{l.short > 0 ? ` · ไม่พอ ขาด ${l.short} คน` : ""}
                    </span>
                  )}
                </span>
                {r.complete ? (
                  <span className="flex shrink-0 items-baseline gap-1.5 border-l border-line pl-3">
                    <span className="text-[14px] text-muted">ต้องการ</span>
                    <span className="text-4xl leading-none font-bold text-ok">{r.required}</span>
                    <span className="font-semibold text-ink">คน</span>
                  </span>
                ) : (
                  <span className="shrink-0 rounded-lg bg-[#fff6d6] px-2 py-1 text-right text-[13px] font-semibold text-[#8a6500]">— {r.missing}</span>
                )}
              </li>
            );
          })}
          {reqs.length === 0 && <li className="py-6 text-center text-muted">ยังไม่ได้เปิดทักษะที่ดึงได้</li>}
        </ul>
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[#e6f4ec] p-4 ring-1 ring-[#bfe3cf]">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ok text-white"><Icon name="users" size={26} /></span>
          <span className="flex-1 text-xl font-bold text-ink">รวมต้องการ</span>
          <span className="text-5xl leading-none font-bold text-ok">{total ?? "—"}</span>
          <span className="text-lg font-semibold text-ink">คน</span>
        </div>
        {total === null && reqs.length > 0 && <p className="mt-2 text-[13px] text-muted">รวมจะแสดงเมื่อคำนวณได้ครบทุกทักษะ (ไม่ตีค่าที่ยังไม่รู้เป็น 0)</p>}
      </Card>
    </div>
  );
}

/** แผน 7 วัน: ดูว่าวัน/กะไหนกรอกยอดแล้ว และต้องการกี่คน กดเพื่อเลือก */
function PlanStrip({ cfg, wh, today, loads, selected, onPick }: { cfg: PullConfig; wh: string; today: string; loads: WorkloadRow[]; selected: { date: string; shift: PullShift }; onPick: (d: string, s: PullShift) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 1));
  return (
    <Card className="mt-4">
      <h2 className="text-lg font-bold text-brand">แผนยอดงาน 7 วัน</h2>
      <p className="text-[14px] text-muted">กดช่องเพื่อเปิดวัน/กะนั้น · ตัวเลข = คนที่ต้องการ</p>
      <div className="-mx-1 mt-3 overflow-x-auto px-1 pb-1">
        <table className="w-full min-w-[34rem] border-separate border-spacing-1.5 text-center">
          <thead>
            <tr>
              <th className="w-16" />
              {days.map((d) => (
                <th key={d} className={`text-[14px] font-semibold ${d === today ? "text-brand" : "text-muted"}`}>{d === today ? "วันนี้" : shortDay(d)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(["morning", "night"] as const).map((s) => (
              <tr key={s}>
                <th className="text-left text-[14px] font-semibold text-ink">{SHIFT_LABEL[s]}</th>
                {days.map((d) => {
                  const vols = volumesFor(loads, d, s);
                  const types = inputTypes(cfg, wh, d);
                  const filled = types.filter((t) => vols[t.id] !== undefined).length;
                  const total = filled ? totalRequired(skillRequirements(cfg, wh, requirementRows(cfg, wh, d, s, vols))) : null;
                  const on = selected.date === d && selected.shift === s;
                  const tone = !filled ? "bg-paper text-muted ring-line" : filled < types.length ? "bg-[#fff6d6] text-[#8a6500] ring-[#f2dc8f]" : "bg-[#e6f4ec] text-ok ring-[#bfe3cf]";
                  return (
                    <td key={d}>
                      <button
                        type="button"
                        onClick={() => onPick(d, s)}
                        aria-label={`${shortDay(d)} ${SHIFT_LABEL[s]}`}
                        aria-pressed={on}
                        className={`flex min-h-14 w-full flex-col items-center justify-center rounded-xl ring-1 ${tone} ${on ? "outline-3 outline-brand outline-offset-1" : ""}`}
                      >
                        <span className="text-xl leading-none font-bold">{total ?? (filled ? "—" : "·")}</span>
                        <span className="text-[11px] font-semibold">{!filled ? "ยังไม่กรอก" : filled < types.length ? `กรอก ${filled}/${types.length}` : "ครบ"}</span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
