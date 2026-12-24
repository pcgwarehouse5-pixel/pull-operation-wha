"use client";

// อนุมัติใบลา (หัวหน้างานขึ้นไป): รออนุมัติ / ประวัติ (ค้นหา ช่วงวันลา ยกเลิกใบที่อนุมัติแล้ว) / ยื่นใบลาแทนพนักงาน
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { PageHelper } from "@/components/Puinun";
import { useApp } from "@/components/AuthProvider";
import { Alert, Button, Empty, Field, Loading, Modal, inputCls } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { CancelLeaveModal } from "@/components/leave/CancelLeaveModal";
import { LeaveForm } from "@/components/leave/LeaveForm";
import { LEAVE_ROW_GRID, LeaveQueueRow } from "@/components/leave/LeaveQueueRow";
import { RejectModal } from "@/components/attendance/RejectModal";
import { EMP_COLS, empName, type Emp } from "@/components/shifts/common";
import { errText, fetchAll, sb } from "@/lib/supabase";
import { inScope } from "@/lib/view-scope";
import { useOptions, labelOf } from "@/lib/useOptions";
import { isGlobal, type AppRole } from "@/lib/types";
import { useApprovalRights } from "@/lib/useApprovalRights";
import { addDays, todayIso } from "@/lib/shifts";
import { type LeaveApproval, type LeaveBalance, type LeaveRequest } from "@/lib/attendance";
import { cancelInfo, defaultHistoryRange, leaveDue, matchesLeave, sortLeaveQueue } from "@/lib/leave-queue";
import { shortDay, thaiDateTime } from "@/lib/format";

type Row = LeaveRequest & { profiles: { employee_code: string; first_name_th: string; last_name_th: string | null; nickname: string | null; position: string | null; warehouse_id?: string | null; role?: AppRole } };
type Msg = { tone: "success" | "error"; text: string };

export default function LeaveApprovalsPage() {
  const { profile: me, warehouses, myWarehouseIds, scope, demo, viewAs } = useApp();
  const opts = useOptions(["leave_type"]);
  const typeOpts = demo ? demo.PREVIEW_LEAVE_TYPES : opts.leave_type;
  const global = isGlobal(me.role);
  const visible = useMemo(() => warehouses.filter((w) => w.is_active && (global || myWarehouseIds.includes(w.id))), [warehouses, global, myWarehouseIds]);
  const [wh, setWh] = useState(global ? "" : ((visible.find((w) => w.id === me.warehouse_id) ?? visible[0])?.id ?? ""));
  const [tab, setTab] = useState<"pending" | "history">("pending");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [apps, setApps] = useState<LeaveApproval[]>([]);
  const [bal, setBal] = useState<Record<string, LeaveBalance[]>>({});
  const [reject, setReject] = useState<Row | null>(null);
  const [onBehalf, setOnBehalf] = useState<Emp | "pick" | null>(null);
  const [range, setRange] = useState(() => defaultHistoryRange(todayIso())); // ช่วงวันลาที่ดูในแท็บประวัติ
  const [q, setQ] = useState("");
  const [cancelling, setCancelling] = useState<Row | null>(null);
  const [cancelErr, setCancelErr] = useState<string | null>(null);
  const loadNo = useRef(0); // เปลี่ยนวันที่เร็วๆ: ใช้เฉพาะผลของครั้งล่าสุด
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  const rights = useApprovalRights((rows ?? []).map((r) => r.user_id));

  const load = useCallback(async () => {
    const no = ++loadNo.current;
    setRows(null);
    if (demo) {
      if (tab === "pending") return setRows(sortLeaveQueue(demo.previewLeaveQueue(me.id).filter((r) => r.status === "pending")));
      const h = demo.previewLeaveHistory(todayIso());
      setRows(h.rows.filter((r) => r.start_date <= range.to && r.end_date >= range.from));
      setApps(h.approvals);
      return;
    }
    try {
      const sel = "*, profiles!inner(employee_code, first_name_th, last_name_th, nickname, position, warehouse_id, role)";
      const all = await fetchAll<Row>((f, t) => {
        let q = sb().from("leave_requests").select(sel);
        if (wh) q = q.eq("profiles.warehouse_id", wh);
        q = tab === "pending" ? q.in("status", ["pending", "cancel_requested"]).order("start_date") : q.in("status", ["approved", "rejected", "cancelled"]).lte("start_date", range.to).gte("end_date", range.from).order("start_date", { ascending: false }).order("id");
        return q.range(f, t);
      });
      const list = all.filter((r) => inScope(scope, r.profiles.warehouse_id)); // ดูทีละหน่วยงาน
      // ประวัติการอนุมัติ: ขอทีละ 100 ใบ กันลิงก์ยาวเกิน
      const ids = list.map((x) => x.id);
      const parts = await Promise.all(
        Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100)).map((part) =>
          fetchAll<LeaveApproval>((f, t) => sb().from("leave_approvals").select("*").in("request_id", part).order("created_at").order("id").range(f, t)),
        ),
      );
      if (no !== loadNo.current) return;
      setApps(parts.flat());
      // รออนุมัติ: วันลาที่มาถึงก่อนขึ้นก่อน · ประวัติ: ล่าสุดก่อน
      setRows(tab === "pending" ? sortLeaveQueue(list) : list);
    } catch (e) {
      if (no !== loadNo.current) return;
      setRows([]);
      setMsg({ tone: "error", text: errText(e) });
    }
  }, [demo, me.id, tab, wh, scope, range]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปลี่ยนแท็บ/คลัง
    load();
  }, [load]);

  async function loadBalance(r: Row) {
    if (bal[r.id]) return;
    if (demo) return setBal((b) => ({ ...b, [r.id]: demo.PREVIEW_BALANCE }));
    const { data, error } = await sb().rpc("leave_balance", { p_year: Number(r.start_date.slice(0, 4)), p_user: r.user_id });
    if (error) return setMsg({ tone: "error", text: errText(error) });
    setBal((b) => ({ ...b, [r.id]: (data ?? []) as LeaveBalance[] }));
  }

  async function decide(r: Row, ok: boolean, note?: string) {
    const what = r.status === "cancel_requested" ? (ok ? "อนุมัติการยกเลิก" : "ไม่อนุมัติการยกเลิก") : ok ? "อนุมัติ" : "ไม่อนุมัติ";
    if (ok && !confirm(`${what}ใบลา${labelOf(typeOpts, r.leave_type)}ของ ${r.profiles.first_name_th} ${r.days} วัน?`)) return;
    if (demo) return setReject(null);
    setBusy(true);
    const { data, error } = await sb().rpc("decide_leave", { p_id: r.id, p_approve: ok, p_note: note ?? null });
    setBusy(false);
    if (error) return setMsg({ tone: "error", text: errText(error) });
    setReject(null);
    setMsg({ tone: "success", text: data === "pending" ? "อนุมัติขั้นนี้แล้ว รอผู้บริหารอนุมัติต่อ" : `${what}แล้ว` });
    load();
  }

  // หัวหน้ายกเลิกใบที่อนุมัติแล้ว: ฐานข้อมูลตรวจสิทธิ์ซ้ำ และเก็บชื่อผู้กด เวลา เหตุผล
  async function cancelApproved(r: Row, reason: string) {
    setBusy(true);
    setCancelErr(null);
    if (demo) {
      setRows((x) => (x ?? []).map((y) => (y.id === r.id ? { ...y, status: "cancelled" } : y)));
      setApps((x) => [...x, { id: `c-${r.id}`, request_id: r.id, step: 0, action: "cancel", actor_name: me.first_name_th, actor_role: me.role, note: reason, created_at: new Date().toISOString() }]);
    } else {
      const { error } = await sb().rpc("cancel_approved_leave", { p_id: r.id, p_reason: reason });
      if (error) {
        setBusy(false);
        return setCancelErr(errText(error));
      }
      load();
    }
    setBusy(false);
    setCancelling(null);
    setMsg({ tone: "success", text: `ยกเลิกใบลา${labelOf(typeOpts, r.leave_type)}ของ ${r.profiles.first_name_th} แล้ว และแจ้งพนักงานแล้ว` });
  }

  // สิทธิ์อนุมัติรายคนจากฐานข้อมูล (หน้าร้านใช้ลำดับตามตำแหน่ง) · ขั้นที่ 2 ต้องเป็นผู้ที่อนุมัติจบได้
  const right = (r: Row) => rights(r.user_id, r.profiles.role, global || myWarehouseIds.includes(r.profiles.warehouse_id ?? ""));
  const canAct = (r: Row) => r.user_id !== me.id && right(r).can && !(r.status === "pending" && r.steps_done >= 1 && !right(r).final);
  const waitText = (r: Row) =>
    r.user_id === me.id ? "ใบลาของคุณเอง ต้องให้คนอื่นอนุมัติ" : !right(r).can ? "รอผู้มีสิทธิ์ระดับสูงกว่าอนุมัติ" : "รอผู้จัดการแผนกขึ้นไปอนุมัติขั้นที่ 2";
  const today = todayIso();
  const shown = (rows ?? []).filter(
    (r) => tab === "pending" || matchesLeave(q, [r.profiles.employee_code, r.profiles.first_name_th, r.profiles.last_name_th, r.profiles.nickname, r.profiles.position, labelOf(typeOpts, r.leave_type)]),
  );
  const presets: [string, string, string][] = [
    ["เมื่อวาน–วันนี้", addDays(today, -1), today],
    ["7 วันก่อน", addDays(today, -7), today],
    ["30 วันก่อน", addDays(today, -30), today],
    ["วันนี้ไปอีก 60 วัน", today, addDays(today, 60)],
  ];
  const historyActions = (r: Row) => {
    if (r.status === "cancelled") {
      const c = cancelInfo(apps.filter((a) => a.request_id === r.id));
      if (!c) return undefined;
      return (
        <div className="text-[13px] leading-snug text-muted">
          <p>
            <b className="text-ink">{c.how === "request" ? "พนักงานขอยกเลิก · อนุมัติโดย" : "ยกเลิกโดย"} {c.by}</b> · <span className="num">{thaiDateTime(c.at)}</span>
          </p>
          {c.reason && <p className="break-words">“{c.reason}”</p>}
        </div>
      );
    }
    if (r.status !== "approved" || r.user_id === me.id || !right(r).can) return undefined;
    return (
      <Button size="sm" variant="secondary" className="w-full !text-bad xl:w-auto" disabled={busy || !!viewAs} onClick={() => { setCancelErr(null); setCancelling(r); }}>
        ยกเลิกใบลา
      </Button>
    );
  };
  const overdue = tab === "pending" ? (rows ?? []).filter((r) => r.end_date < today).length : 0;

  return (
    <AppShell title="อนุมัติใบลา" minRole="supervisor" wide>
      <PageHelper pose="docs" title="อนุมัติใบลา">
        อนุมัติหรือตีกลับใบลา ใบที่ลายาวตามจำนวนวันที่ตั้งไว้ต้องให้ผู้บริหารอนุมัติต่อ
      </PageHelper>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(visible.length > 1 || global) && (
          <select className={`${inputCls} !w-auto`} value={wh} onChange={(e) => setWh(e.target.value)} aria-label="คลัง">
            {global && <option value="">ทุกคลัง</option>}
            {visible.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        )}
        <div className="flex rounded-xl bg-white p-1 ring-1 ring-line" role="tablist">
          {([["pending", "รออนุมัติ"], ["history", "อนุมัติแล้ว / ประวัติ"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-10 rounded-lg px-4 text-[15px] font-semibold ${tab === k ? "bg-brand text-white" : "text-ink"}`}>
              {l}
            </button>
          ))}
        </div>
        <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setOnBehalf("pick")}>
          <Icon name="plus" size={18} /> ยื่นใบลาแทนพนักงาน
        </Button>
      </div>
      {tab === "history" && (
        <div className="mb-3 rounded-[20px] bg-white p-3 ring-1 ring-line">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-[170px_170px_minmax(0,1fr)]">
            <label className="min-w-0 text-[13px] font-semibold text-muted">
              วันลา ตั้งแต่
              <input type="date" className={`${inputCls} !px-2.5`} value={range.from} onChange={(e) => { const v = e.target.value; if (v) setRange((x) => ({ from: v, to: v > x.to ? v : x.to })); }} />
            </label>
            <label className="min-w-0 text-[13px] font-semibold text-muted">
              ถึง
              <input type="date" className={`${inputCls} !px-2.5`} value={range.to} onChange={(e) => { const v = e.target.value; if (v) setRange((x) => ({ from: v < x.from ? v : x.from, to: v })); }} />
            </label>
            <label className="col-span-2 min-w-0 text-[13px] font-semibold text-muted md:col-span-1">
              ค้นหา
              <input type="search" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ชื่อ / ชื่อเล่น / รหัส / ประเภทลา" />
            </label>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {presets.map(([l, from, to]) => (
              <button key={l} type="button" aria-pressed={range.from === from && range.to === to} onClick={() => setRange({ from, to })} className={`min-h-10 rounded-full px-3 text-[14px] font-semibold ring-1 ${range.from === from && range.to === to ? "bg-brand text-white ring-brand" : "bg-white text-ink ring-line"}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
      )}
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {!rows ? (
        <Loading />
      ) : !shown.length ? (
        <Empty>{tab === "pending" ? "ไม่มีใบลารออนุมัติ" : q.trim() && rows.length ? `ไม่พบ "${q.trim()}" ในช่วงวันที่นี้ ลองขยายช่วงวันลา` : "ไม่มีใบลาในช่วงวันที่นี้ ลองขยายช่วงวันลา"}</Empty>
      ) : (
        <>
          <p className="mb-2 px-1 text-[14px] text-muted">
            <b className="text-ink">{tab === "pending" ? `รออนุมัติ ${rows.length} ใบ` : shown.length < rows.length ? `พบ ${shown.length} จาก ${rows.length} ใบ` : `${rows.length} ใบ`}</b>
            {tab === "pending" ? " · เรียงจากวันลาที่ใกล้สุดก่อน" : " · วันลาล่าสุดอยู่บนสุด"}
            {overdue > 0 && <b className="text-bad"> · เลยวันลาแล้ว {overdue} ใบ</b>}
          </p>
          <div className="overflow-hidden rounded-[20px] bg-white ring-1 ring-line">
            <div className={`hidden gap-x-4 border-b border-line bg-[#eef2fa] py-2 pr-4 pl-5 text-[13px] font-bold text-brand xl:grid ${LEAVE_ROW_GRID}`} aria-hidden="true">
              <span>วันลา</span>
              <span>พนักงาน</span>
              <span>ประเภท</span>
              <span>เหตุผล</span>
              <span>{tab === "pending" ? "อนุมัติ" : "ยกเลิก"}</span>
            </div>
            <ul className="divide-y divide-line">
              {shown.map((r) => (
                <LeaveQueueRow
                  key={r.id}
                  r={r}
                  typeLabel={labelOf(typeOpts, r.leave_type)}
                  name={empName(r.profiles)}
                  sub={`${r.profiles.employee_code} · ${r.profiles.position ?? "-"}`}
                  due={tab === "pending" ? leaveDue(r.start_date, r.end_date, today) : null}
                  approvals={apps.filter((a) => a.request_id === r.id)}
                  balance={bal[r.id]}
                  onOpen={() => loadBalance(r)}
                  onError={(t) => setMsg({ tone: "error", text: t })}
                  actions={
                    tab === "pending" ? (
                      canAct(r) ? (
                        <div className="flex gap-2">
                          <Button size="sm" variant="secondary" className="flex-1" disabled={busy} onClick={() => setReject(r)}>
                            {r.status === "cancel_requested" ? "ไม่ให้ยกเลิก" : "ไม่อนุมัติ"}
                          </Button>
                          <Button size="sm" className="flex-1" disabled={busy} onClick={() => decide(r, true)}>
                            {r.status === "cancel_requested" ? "อนุมัติการยกเลิก" : r.steps_required > 1 && r.steps_done === 0 && !right(r).final ? "อนุมัติ (ส่งต่อผู้จัดการ)" : "อนุมัติ"}
                          </Button>
                        </div>
                      ) : (
                        <p className="text-[14px] text-muted">{waitText(r)}</p>
                      )
                    ) : historyActions(r)
                  }
                />
              ))}
            </ul>
          </div>
        </>
      )}

      {reject && (
        <RejectModal
          title={reject.status === "cancel_requested" ? "ไม่อนุมัติการยกเลิก" : "ไม่อนุมัติใบลา"}
          busy={busy}
          onClose={() => setReject(null)}
          onOk={(n) => decide(reject, false, n)}
        />
      )}
      {cancelling && (
        <CancelLeaveModal
          name={`${empName(cancelling.profiles)} · ${cancelling.profiles.employee_code}`}
          what={`ลา${labelOf(typeOpts, cancelling.leave_type)} ${cancelling.period === "hours" && cancelling.hours ? `${Number(cancelling.hours)} ชม.` : `${Number(cancelling.days)} วัน`}`}
          when={cancelling.start_date === cancelling.end_date ? shortDay(cancelling.start_date) : `${shortDay(cancelling.start_date)} – ${shortDay(cancelling.end_date)}`}
          started={cancelling.start_date <= today}
          busy={busy}
          error={cancelErr}
          onClose={() => setCancelling(null)}
          onOk={(reason) => cancelApproved(cancelling, reason)}
        />
      )}
      {onBehalf === "pick" && <PickEmployee wh={wh || visible[0]?.id || ""} onClose={() => setOnBehalf(null)} onPick={(e) => setOnBehalf(e)} />}
      {onBehalf && onBehalf !== "pick" && (
        <LeaveForm
          userId={onBehalf.id}
          who={empName(onBehalf)}
          onClose={() => setOnBehalf(null)}
          onDone={(text) => {
            setOnBehalf(null);
            setMsg({ tone: "success", text });
            load();
          }}
        />
      )}
    </AppShell>
  );
}

function PickEmployee({ wh, onClose, onPick }: { wh: string; onClose: () => void; onPick: (e: Emp) => void }) {
  const { profile: me, demo } = useApp();
  const [list, setList] = useState<Emp[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (demo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- โหมดดูดีไซน์
      setList(demo.previewRoster(demo.PREVIEW_WAREHOUSES[0].id));
      return;
    }
    fetchAll<Emp>((f, t) => sb().from("profiles").select(EMP_COLS).eq("warehouse_id", wh).eq("status", "active").order("employee_code").range(f, t)).then(setList, () => setList([]));
  }, [demo, wh]);
  const shown = (list ?? []).filter((e) => e.id !== me.id && (!q || `${e.employee_code} ${e.first_name_th} ${e.last_name_th ?? ""} ${e.nickname ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <Modal title="เลือกพนักงาน" onClose={onClose}>
      <Field label="ค้นหา">
        <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ชื่อ / รหัสพนักงาน" autoFocus />
      </Field>
      {!list ? (
        <Loading />
      ) : (
        <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto">
          {shown.slice(0, 100).map((e) => (
            <li key={e.id}>
              <button type="button" className="flex min-h-12 w-full items-center gap-2 px-1 text-left hover:bg-paper" onClick={() => onPick(e)}>
                <span className="min-w-0 flex-1 truncate font-semibold">{empName(e)}</span>
                <span className="text-[13px] text-muted">{e.employee_code} · {e.position ?? "-"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
