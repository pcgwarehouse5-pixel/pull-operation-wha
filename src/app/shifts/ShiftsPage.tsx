"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { PageHelper } from "@/components/Puinun";
import { useApp } from "@/components/AuthProvider";
import { Alert, Badge, Button, Card, Empty, Loading, Modal, inputCls } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { DayColorLegend, EMP_COLS, empName, isLeadEmp, onRoster, ShiftChip, ShiftMarkText, type Emp, type Holiday } from "@/components/shifts/common";
import { ShiftTools, type ToolKey } from "@/components/shifts/ShiftTools";
import { ExcelGrid, GridHelp, type Group } from "@/components/shifts/ExcelGrid";
import { errText, fetchAll, sb } from "@/lib/supabase";
import { fetchPagesFast } from "@/lib/fetch-pages";
import { mergeMembers, otDayKind, sortByMembers } from "@/lib/shift-grid";
import { LEAVE_PERIOD_TEXT, leaveDayMap, leaveOnDay, pendingLeaveDays, type DayLeave, type LeaveSpan } from "@/lib/shift-leave";
import { absentSummary } from "@/lib/shift-absent";
import { ECOM_COLOR, ECOM_OT_COLOR, ecomBlock, ecomColor, ecomTurnOn, mergeEcom, parseEcomRule, type EcomRule } from "@/lib/shift-ecom";
import { AbsentSummary } from "@/components/shifts/AbsentSummary";
import { useOptions } from "@/lib/useOptions";
import { shortDay, thaiDateTime } from "@/lib/format";
import { isGlobal, isManagerRole } from "@/lib/types";
import {
  THAI_DAYS_SHORT, VIEW_SPANS, addDays, addMonths, cellOf, currentMonth, keepSameMap, keepSameRows, keepSameSet, mergeGrid, monthDates, monthsIn, shiftDef, shiftForUnit, shiftTimeText, spanDates, splitByMonth, stage,
  thaiMonthLabel, thaiMonthShort, keyOf, toRows, todayIso, weekday, type Cell, type Change, type Grid, type ShiftDef, type ViewSpan,
} from "@/lib/shifts";
import { CheckFilter } from "@/components/CheckFilter";
import { isFiltering, passes, type CheckSel } from "@/lib/check-filter";

type Row = { user_id: string; work_date: string; shift_code: string; holiday_work: Cell["holiday_work"]; is_volunteer: boolean };
type Status = { status: "draft" | "published"; published_at: string | null };
type Brush = { code: string | null; holiday_work: Cell["holiday_work"] };

const HW_LABEL = { OFF: "ทำงานวันหยุดประจำสัปดาห์", HOL: "ทำงานวันนักขัตฤกษ์" } as const;
const WH_KEY = "wha-shifts-wh";
const SPAN_KEY = "wha-shifts-span";

// scope "staff" = ตารางกะปกติ (ไม่รวมหัวหน้าคลัง) · "lead" = ตารางกะหัวหน้าคลัง (แก้ได้เฉพาะผู้จัดการ)
export default function ShiftsPage({ scope = "staff" }: { scope?: "staff" | "lead" }) {
  const { profile: me, warehouses, myWarehouseIds, demo, allUnits } = useApp();
  const lead = scope === "lead";
  const canEdit = !lead || isManagerRole(me.role);
  const audience = lead ? "หัวหน้าคลัง" : "พนักงาน";
  const title = lead ? "ตารางกะหัวหน้าคลัง" : "ตารางกะ";
  const opts = useOptions(["shift_type", "position", "leave_type"]);
  const visible = useMemo(
    () => warehouses.filter((w) => w.is_active && (isGlobal(me.role) || myWarehouseIds.includes(w.id))),
    [warehouses, me.role, myWarehouseIds],
  );
  const [wh, setWh] = useState(() => {
    let saved = "";
    try {
      saved = localStorage.getItem(WH_KEY) ?? "";
    } catch {}
    return visible.some((w) => w.id === saved) ? saved : (visible.find((w) => w.id === me.warehouse_id) ?? visible[0])?.id ?? "";
  });
  const [ym, setYm] = useState(currentMonth);
  const dates = useMemo(() => monthDates(ym), [ym]); // เดือนหลัก: เครื่องมือวางกะทำงานกับเดือนนี้
  // ช่วงที่แสดง: 1 เดือน / เดือนครึ่ง / 2 เดือน (จำไว้ในเครื่อง)
  const [span, setSpan] = useState<ViewSpan>(() => {
    try {
      const saved = localStorage.getItem(SPAN_KEY);
      return VIEW_SPANS.some((s) => s.key === saved) ? (saved as ViewSpan) : "1";
    } catch {
      return "1";
    }
  });
  const viewDates = useMemo(() => spanDates(ym, span), [ym, span]);
  const viewMonths = useMemo(() => monthsIn(viewDates), [viewDates]);
  const [emps, setEmps] = useState<Emp[] | null>(null);
  const [base, setBase] = useState<Grid>({});
  const [pending, setPending] = useState<Record<string, Cell | null>>({});
  const [statuses, setStatuses] = useState<Record<string, Status>>({}); // สถานะประกาศแยกรายเดือน
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [view, setView] = useState<"month" | "day">("month");
  const [day, setDay] = useState(() => todayIso());
  const [pos, setPos] = useState<CheckSel>(null); // ตำแหน่งที่ติ๊ก · null = ทั้งหมด
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(false);
  const [brush, setBrush] = useState<Brush | null>(null);
  const [cellEdit, setCellEdit] = useState<{ emp: Emp; date: string } | null>(null);
  const [tool, setTool] = useState<ToolKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error" | "warning"; text: string } | null>(null);
  const undoStack = useRef<Record<string, Cell | null>[]>([]);
  const redoStack = useRef<Record<string, Cell | null>[]>([]);
  const [groupOrder, setGroupOrder] = useState<string[]>([]);
  const [memberOrder, setMemberOrder] = useState<string[]>([]); // ลำดับรายชื่อในกลุ่ม (ลากเรียงได้ บันทึกต่อคลัง)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [source, setSource] = useState("manual"); // ที่มาของการแก้ล่าสุด (บันทึกในประวัติ)
  const [leadPositions, setLeadPositions] = useState<string[]>(["Supervisor"]);
  // ขาดงาน: วันที่มีกะทำงาน ไม่ลงเวลาเข้า-ออก และไม่ได้ลา (นับตั้งแต่ "วันเริ่มใช้ลงเวลาในแอป" ในหน้าตั้งค่า)
  const [absent, setAbsent] = useState<Set<string>>(new Set());
  const [liveDate, setLiveDate] = useState<string | null>(null);
  const absReq = useRef(0);
  const [absentOpen, setAbsentOpen] = useState(false); // หน้าสรุปคนขาด
  const [pendingFixes, setPendingFixes] = useState<Set<string>>(new Set()); // วันที่ขาดแต่มีคำขอแก้เวลารออนุมัติ
  const [pendingLeaves, setPendingLeaves] = useState<Map<string, string>>(new Map()); // วันที่ขาดแต่มีใบลารออนุมัติ
  // วันลาที่อนุมัติแล้ว: อ่านจากใบลาโดยตรง ไม่เขียนทับกะในตาราง ถ้ายกเลิกใบลา ช่องกลับเป็นกะเดิมเอง
  const [leaves, setLeaves] = useState<Map<string, DayLeave>>(new Map());
  const leaveReq = useRef(0);
  // หมายเหตุรายช่อง (คลิกขวา → หมายเหตุ) · key = keyOf(user_id, date)
  const [notes, setNotes] = useState<Map<string, string>>(new Map());
  const noteReq = useRef(0);
  // งาน ECOM (เฉพาะคลังและตำแหน่งในค่าตั้งค่า shifts.ecom): แตะช่องแล้วกดบันทึก · key = keyOf(user_id, date)
  const [ecomRule, setEcomRule] = useState<EcomRule | null>(null);
  const [ecomBase, setEcomBase] = useState<Map<string, string>>(new Map());
  const [ecomPending, setEcomPending] = useState<Record<string, string | null>>({});
  const [ecomMode, setEcomMode] = useState(false);
  const ecomReq = useRef(0);
  const leaveLabels = useMemo(
    () => new Map((demo ? demo.PREVIEW_LEAVE_TYPES : (opts.leave_type ?? [])).map((o) => [o.value, o.label])),
    [demo, opts.leave_type],
  );

  const defs = useMemo(() => new Map((opts.shift_type ?? []).map((o) => [o.value, shiftDef(o)])), [opts.shift_type]);
  // รหัสกะที่ระบุหน่วยงาน (extra.units เช่น กะของหน้าร้าน) ให้เลือกได้เฉพาะคลังของหน่วยงานนั้น
  const unitCode = allUnits.find((u) => u.id === warehouses.find((w) => w.id === wh)?.unit_id)?.code ?? "";
  const activeDefs = useMemo(
    () => (opts.shift_type ?? []).filter((o) => o.is_active && shiftForUnit(o, unitCode)).map(shiftDef),
    [opts.shift_type, unitCode],
  );
  const posOrder = useMemo(() => new Map((opts.position ?? []).map((o, i) => [o.value, i])), [opts.position]);
  const leaveKeys = useMemo(() => new Set([...leaves].filter(([, l]) => l.period === "full").map(([k]) => k)), [leaves]);
  const nEcom = Object.keys(ecomPending).length;
  const nChanges = Object.keys(pending).length + nEcom;

  // soft = กลับมาหน้าเดิม ช่วงเดิม: แสดงตารางทันที ไม่ทิ้งงานที่แก้ค้าง แล้วอัปเดตข้อมูลอยู่เบื้องหลัง
  const load = useCallback(async (soft = false) => {
    if (!wh) return;
    if (!soft) {
      setEmps(null);
      setPending({});
      setEcomPending({});
      undoStack.current = [];
      redoStack.current = [];
      setSource("manual");
      setMsg(null);
      setAbsent(new Set());
      setPendingFixes(new Set());
      setLeaves(new Map());
      setPendingLeaves(new Map());
    }
    const from = viewDates[0];
    const lastDay = viewDates[viewDates.length - 1];
    const to = addDays(lastDay, 1);
    const today = todayIso();
    const req = ++absReq.current;
    // วันขาดงานโหลดแยก: ถ้าโหลดไม่ได้ ตารางกะยังใช้ได้ตามปกติ
    (async () => {
      try {
        let rows: { user_id: string; work_date: string; pending_correction?: boolean }[] = [];
        let live: string | null = null;
        if (demo) {
          live = "2026-11-01";
          rows = demo.previewAbsent(viewDates, today);
        } else {
          const s = await sb().from("app_settings").select("value").eq("key", "attendance.go_live_date").lte("effective_from", today).order("effective_from", { ascending: false }).limit(1).maybeSingle();
          const v = (s.data as { value?: unknown } | null)?.value;
          live = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
          const last = lastDay < today ? lastDay : today;
          if (live && live <= last && from <= last) {
            rows = await fetchAll<{ user_id: string; work_date: string; pending_correction: boolean }>((f, t) =>
              sb()
                .rpc("warehouse_attendance", { p_wh: wh, p_from: live! > from ? live! : from, p_to: last })
                .select("user_id, work_date, pending_correction")
                .eq("status", "absent")
                .order("user_id")
                .order("work_date")
                .range(f, t),
            );
          }
        }
        if (req !== absReq.current) return;
        setLiveDate(live);
        const nextAbsent = new Set(rows.map((r) => keyOf(r.user_id, r.work_date)));
        const nextFixes = new Set(rows.filter((r) => r.pending_correction).map((r) => keyOf(r.user_id, r.work_date)));
        setAbsent((prev) => keepSameSet(prev, nextAbsent));
        setPendingFixes((prev) => keepSameSet(prev, nextFixes));
      } catch {
        if (req === absReq.current && !soft) setAbsent(new Set());
      }
    })();
    // หมายเหตุรายช่องโหลดแยก (ไม่ให้ตารางกะช้า) · โหมดตัวอย่างเก็บไว้ในหน้าจออย่างเดียว
    const ntReq = ++noteReq.current;
    if (!demo)
      (async () => {
        try {
          const list = await fetchPagesFast<{ user_id: string; work_date: string; note: string }>((f, t) =>
            sb()
              .from("shift_cell_notes")
              .select("user_id, work_date, note, profiles!inner()")
              .eq("profiles.warehouse_id", wh)
              .gte("work_date", from)
              .lt("work_date", to)
              .order("user_id")
              .order("work_date")
              .range(f, t),
          );
          if (ntReq === noteReq.current) setNotes((prev) => keepSameMap(prev, new Map(list.map((n) => [keyOf(n.user_id, n.work_date), n.note]))));
        } catch {
          if (ntReq === noteReq.current) setMsg({ tone: "warning", text: "โหลดหมายเหตุในตารางกะไม่สำเร็จ ลองรีเฟรชหน้า" });
        }
      })();
    // งาน ECOM โหลดแยก (ตารางกะปกติเท่านั้น)
    const ecReq = ++ecomReq.current;
    if (scope === "staff")
      (async () => {
        try {
          let rule: EcomRule;
          let list: { user_id: string; work_date: string; task: string }[];
          if (demo) {
            rule = parseEcomRule(demo.PREVIEW_ECOM_RULE);
            list = demo.previewEcom(viewDates);
          } else {
            const [s, l] = await Promise.all([
              sb().from("app_settings").select("value").eq("key", "shifts.ecom").lte("effective_from", today).order("effective_from", { ascending: false }).limit(1).maybeSingle(),
              fetchAll<{ user_id: string; work_date: string; task: string }>((f, t) =>
                sb()
                  .from("shift_ecom")
                  .select("user_id, work_date, task, profiles!inner()")
                  .eq("profiles.warehouse_id", wh)
                  .gte("work_date", from)
                  .lt("work_date", to)
                  .order("user_id")
                  .order("work_date")
                  .range(f, t),
              ),
            ]);
            rule = parseEcomRule((s.data as { value?: unknown } | null)?.value);
            list = l;
          }
          if (ecReq !== ecomReq.current) return;
          setEcomRule(rule);
          const next = new Map(list.map((x) => [keyOf(x.user_id, x.work_date), x.task]));
          setEcomBase((prev) => keepSameMap(prev, next));
        } catch {
          if (ecReq === ecomReq.current) setMsg({ tone: "warning", text: "โหลดงาน ECOM ไม่สำเร็จ ลองรีเฟรชหน้า" });
        }
      })();
    // วันลาโหลดแยก: ถ้าโหลดไม่ได้ ตารางกะยังใช้ได้ แต่ต้องบอกผู้ใช้ เพราะช่องจะไม่ขึ้นว่าลา
    const lvReq = ++leaveReq.current;
    (async () => {
      try {
        const list: LeaveSpan[] = demo
          ? demo.previewShiftLeaves(viewDates)
          : await fetchAll<LeaveSpan>((f, t) =>
              sb()
                .from("leave_requests")
                .select("user_id, leave_type, start_date, end_date, period, status, profiles!inner(warehouse_id)")
                .eq("profiles.warehouse_id", wh)
                .in("status", ["approved", "cancel_requested", "pending"])
                .lte("start_date", lastDay)
                .gte("end_date", from)
                .order("user_id")
                .order("start_date")
                .order("id")
                .range(f, t),
            );
        if (lvReq === leaveReq.current) {
          const nextLeaves = leaveDayMap(list, viewDates); // ใช้เฉพาะใบที่อนุมัติแล้ว
          const nextWaiting = pendingLeaveDays(list, viewDates);
          setLeaves((prev) => keepSameMap(prev, nextLeaves));
          setPendingLeaves((prev) => keepSameMap(prev, nextWaiting));
        }
      } catch {
        if (lvReq === leaveReq.current) setMsg({ tone: "warning", text: "โหลดข้อมูลวันลาไม่สำเร็จ ช่องวันลาอาจไม่แสดง ลองรีเฟรชหน้า" });
      }
    })();
    try {
      let people: Emp[];
      let rows: Row[];
      let st: Record<string, Status> = {};
      let hol: Holiday[];
      if (demo) {
        people = demo.previewRoster(wh);
        rows = demo.previewShifts(viewDates).filter((r) => people.some((p) => p.id === r.user_id));
        hol = demo.PREVIEW_HOLIDAYS.filter((h) => h.holiday_date >= from && h.holiday_date < to);
      } else {
        const [p, r, s, h, go, lp] = await Promise.all([
          fetchAll<Emp>((f, t) => sb().from("profiles").select(EMP_COLS).eq("warehouse_id", wh).order("employee_code").range(f, t)),
          // ดึงหลายหน้าพร้อมกัน · profiles!inner() ใช้กรองคลังอย่างเดียว ไม่ส่งข้อมูลซ้ำมาทุกแถว
          fetchPagesFast<Row>((f, t) =>
            sb()
              .from("shift_schedules")
              .select("user_id, work_date, shift_code, holiday_work, is_volunteer, profiles!inner()")
              .eq("profiles.warehouse_id", wh)
              .gte("work_date", from)
              .lt("work_date", to)
              .order("user_id")
              .order("work_date")
              .range(f, t),
          ),
          sb().from("schedule_months").select("month, status, published_at").eq("warehouse_id", wh).in("month", viewMonths.map((m) => `${m}-01`)).eq("scope", scope),
          sb().from("holidays").select("holiday_date, name").gte("holiday_date", from).lt("holiday_date", to).order("holiday_date"),
          sb().from("schedule_group_order").select("positions, members").eq("warehouse_id", wh).maybeSingle(),
          sb().from("app_settings").select("value").eq("key", "shifts.lead_positions").lte("effective_from", todayIso()).order("effective_from", { ascending: false }).limit(1).maybeSingle(),
        ]);
        const lpv = (lp.data as { value?: unknown } | null)?.value;
        setLeadPositions(Array.isArray(lpv) ? (lpv as string[]) : []);
        setGroupOrder(((go.data as { positions?: string[] } | null)?.positions ?? []) as string[]);
        setMemberOrder(((go.data as { members?: string[] } | null)?.members ?? []) as string[]);
        people = p;
        rows = r;
        st = Object.fromEntries(((s.data ?? []) as (Status & { month: string })[]).map((x) => [x.month.slice(0, 7), { status: x.status, published_at: x.published_at }]));
        hol = (h.data ?? []) as Holiday[];
      }
      const g: Grid = {};
      for (const r of rows) (g[r.user_id] ??= {})[r.work_date] = { shift_code: r.shift_code, holiday_work: r.holiday_work, is_volunteer: r.is_volunteer };
      setEmps(people);
      setBase((prev) => keepSameRows(prev, g));
      setStatuses(st);
      setHolidays((prev) => (JSON.stringify(prev) === JSON.stringify(hol) ? prev : hol));
    } catch (e) {
      // อัปเดตเบื้องหลังไม่สำเร็จ: ตารางที่เห็นอยู่ยังใช้ต่อได้
      if (soft) setMsg({ tone: "warning", text: "อัปเดตข้อมูลล่าสุดไม่สำเร็จ ลองรีเฟรชหน้า" });
      else {
        setEmps([]);
        setMsg({ tone: "error", text: errText(e) });
      }
    }
  }, [wh, viewDates, viewMonths, demo, scope]);
  const reload = useCallback(() => load(), [load]);

  const loadedKey = useRef("");
  useEffect(() => {
    const key = `${wh}|${scope}|${viewDates[0]}|${viewDates[viewDates.length - 1]}`;
    const soft = loadedKey.current === key;
    loadedKey.current = key;
    load(soft); // โหลดตอนเปลี่ยนคลัง/เดือน หรือกลับมาที่หน้านี้
  }, [load, wh, scope, viewDates]);

  // เตือนก่อนปิดหน้าถ้ายังไม่ได้บันทึก
  useEffect(() => {
    if (!nChanges) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [nChanges]);

  const grid = useMemo(() => mergeGrid(base, pending), [base, pending]);
  /* ใส่/แก้/ลบหมายเหตุของช่อง (บันทึกทันที ไม่ต้องกดบันทึกตารางกะ) */
  const saveNote = useCallback(
    async (emp: Emp, date: string, note: string) => {
      const text = note.trim();
      try {
        if (!demo) {
          const { error } = await sb().rpc("set_shift_cell_note", { p_user: emp.id, p_date: date, p_note: text });
          if (error) throw error;
        }
        setNotes((m) => {
          const n = new Map(m);
          if (text) n.set(keyOf(emp.id, date), text);
          else n.delete(keyOf(emp.id, date));
          return n;
        });
        setMsg({ tone: "success", text: `${text ? "บันทึก" : "ลบ"}หมายเหตุ ${empName(emp)} วันที่ ${shortDay(date)} แล้ว${demo ? " (โหมดตัวอย่าง ไม่ได้บันทึกจริง)" : ""}` });
        return true;
      } catch (e) {
        setMsg({ tone: "error", text: errText(e) });
        return false;
      }
    },
    [demo],
  );
  const holidayMap = useMemo(() => new Map(holidays.map((h) => [h.holiday_date, h.name])), [holidays]);
  const ecom = useMemo(() => mergeEcom(ecomBase, ecomPending), [ecomBase, ecomPending]);
  const whCode = visible.find((w) => w.id === wh)?.code ?? "";
  const ecomOn = !lead && canEdit && !!ecomRule?.warehouses.includes(whCode) && ecomRule.tasks.size > 0;
  const dayInMonth = viewDates.includes(day) ? day : viewDates[0];
  const multiMonth = viewMonths.length > 1;
  const isPublished = (m: string) => statuses[m]?.status === "published";
  const monthHolidays = useMemo(() => holidays.filter((h) => h.holiday_date.startsWith(ym)), [holidays, ym]); // เครื่องมือวางกะใช้เฉพาะเดือนหลัก
  const leaveFor = useCallback(
    (id: string, d: string) => {
      const cell = grid[id]?.[d];
      return leaveOnDay(leaves, id, d, cell, cell ? defs.get(cell.shift_code) : undefined, holidayMap.has(d));
    },
    [leaves, grid, defs, holidayMap],
  );

  /* แตะช่องในโหมดมอบหมาย ECOM: แตะซ้ำ = ยกเลิก · ลากคลุมได้หลายช่อง ช่องที่มอบหมายไม่ได้ถูกข้าม */
  function tapEcom(cells: { emp: Emp; date: string }[]) {
    if (!ecomRule) return;
    const today = todayIso();
    const ok: { key: string; task: string }[] = [];
    let why = "";
    for (const { emp, date } of cells) {
      const def = defs.get(grid[emp.id]?.[date]?.shift_code ?? "");
      const key = keyOf(emp.id, date);
      const block = ecomBlock({ position: emp.position, working: !!def?.working, date, onLeave: leaveFor(emp.id, date)?.period === "full" }, ecomRule, today);
      if (block) why = block;
      else ok.push({ key, task: ecomRule.tasks.get((emp.position ?? "").trim())! });
    }
    if (!ok.length) return setMsg({ tone: "warning", text: `มอบหมาย ECOM ไม่ได้: ${why}` });
    const on = ecomTurnOn(ok.map((x) => ecom.has(x.key)));
    setEcomPending((prev) => {
      const next = { ...prev };
      for (const { key, task } of ok) {
        const want = on ? (ecomBase.get(key) ?? task) : null;
        if ((ecomBase.get(key) ?? null) === want) delete next[key];
        else next[key] = want;
      }
      return next;
    });
    const skipped = cells.length - ok.length;
    setMsg(skipped ? { tone: "warning", text: `${on ? "มอบหมาย" : "ยกเลิก"} ECOM ${ok.length} ช่อง · ข้าม ${skipped} ช่อง (${why})` } : null);
  }
  const ecomInView = useMemo(() => {
    let n = 0;
    for (const [k] of ecom) {
      const [u, d] = k.split("|");
      if (defs.get(grid[u]?.[d]?.shift_code ?? "")?.working) n++;
    }
    return n;
  }, [ecom, grid, defs]);

  // คนที่แสดงในตาราง: ยังทำงานอยู่และไม่ได้ตั้ง "ไม่แสดงในตารางกะ" + คนที่มีกะในเดือนนี้อยู่แล้ว
  const roster = useMemo(
    () =>
      (emps ?? [])
        .filter((e) => isLeadEmp(e, leadPositions) === lead)
        .filter((e) => onRoster(e, viewDates[viewDates.length - 1], !!base[e.id]))
        .sort(
          (a, b) =>
            (posOrder.get(a.position ?? "") ?? 999) - (posOrder.get(b.position ?? "") ?? 999) ||
            (a.position ?? "").localeCompare(b.position ?? "", "th") ||
            a.employee_code.localeCompare(b.employee_code),
        ),
    [emps, base, posOrder, leadPositions, lead, viewDates],
  );
  const positions = useMemo(() => [...new Set(roster.map((e) => e.position ?? ""))].filter(Boolean), [roster]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return roster.filter(
      (e) => passes(pos, e.position, positions) && (!t || `${e.employee_code} ${e.first_name_th} ${e.last_name_th ?? ""} ${e.nickname ?? ""}`.toLowerCase().includes(t)),
    );
  }, [roster, pos, q, positions]);

  // สรุปคนขาด: นับตรงกับช่องสีดำในตาราง ตามตำแหน่ง/คำค้นที่เลือกอยู่
  const absentPeople = useMemo(
    () => absentSummary({ emps: shown, dates: viewDates, absent, grid, pending, defs, isOnLeave: (id, d) => !!leaveFor(id, d), pendingLeaves, pendingFixes }),
    [shown, viewDates, absent, grid, pending, defs, leaveFor, pendingLeaves, pendingFixes],
  );
  const absentInView = useMemo(() => absentPeople.reduce((n, p) => n + p.days.length, 0), [absentPeople]);

  const leaveInView = useMemo(() => {
    let n = 0;
    for (const e of shown) {
      for (const d of viewDates) {
        const l = leaveFor(e.id, d);
        if (l) n += l.period === "full" ? 1 : 0.5;
      }
    }
    return n;
  }, [shown, viewDates, leaveFor]);

  function changeScope(next: () => void) {
    if (nChanges && !confirm(`ยังไม่ได้บันทึก ${nChanges} ช่อง ต้องการทิ้งการแก้ไขหรือไม่?`)) return;
    next();
  }

  // ทุกการแก้เก็บสถานะก่อนหน้าไว้ (Ctrl+Z / Ctrl+Y)
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  const applyChanges = useCallback(
    (changes: Change[], onlyEmpty = false) => {
      const cur = pendingRef.current;
      const next = stage(cur, base, changes, onlyEmpty);
      undoStack.current.push(cur);
      if (undoStack.current.length > 100) undoStack.current.shift();
      redoStack.current = [];
      pendingRef.current = next;
      setPending(next);
    },
    [base],
  );
  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(pendingRef.current);
    pendingRef.current = prev;
    setPending(prev);
  }, []);
  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(pendingRef.current);
    pendingRef.current = next;
    setPending(next);
  }, []);

  // กลุ่มตามตำแหน่ง เรียงตามลำดับที่บันทึกไว้ของคลังนี้ (ที่ไม่มีในลำดับต่อท้ายตามลำดับตั้งค่า)
  const groups = useMemo<Group[]>(() => {
    const m = new Map<string, Emp[]>();
    for (const e of shown) {
      const k = e.position ?? "";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    }
    const keys = [...m.keys()].sort((a, b) => {
      const ia = groupOrder.indexOf(a);
      const ib = groupOrder.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 9999 : ia) - (ib === -1 ? 9999 : ib);
      return (posOrder.get(a) ?? 999) - (posOrder.get(b) ?? 999) || a.localeCompare(b, "th");
    });
    return keys.map((k) => ({ position: k, emps: sortByMembers(m.get(k)!, memberOrder) }));
  }, [shown, groupOrder, posOrder, memberOrder]);

  async function reorderGroups(list: string[]) {
    const full = [...list, ...groupOrder.filter((x) => !list.includes(x))];
    setGroupOrder(full);
    if (demo) return;
    const { error } = await sb().rpc("set_group_order", { p_wh: wh, p_positions: full });
    if (error) setMsg({ tone: "error", text: errText(error) });
  }

  // เรียงรายชื่อในกลุ่มใหม่ (ลากชื่อ) · ตอนค้นหา/กรองอยู่ กลุ่มอาจไม่ครบ จึงต่อท้ายด้วยคนที่ซ่อนอยู่ตามลำดับเดิม
  async function reorderEmps(position: string, ids: string[]) {
    const hidden = roster.filter((e) => (e.position ?? "") === position && !ids.includes(e.id));
    const full = mergeMembers(memberOrder, [...ids, ...sortByMembers(hidden, memberOrder).map((e) => e.id)]);
    setMemberOrder(full);
    if (demo) return;
    const { error } = await sb().rpc("set_member_order", { p_wh: wh, p_members: full });
    if (error) setMsg({ tone: "error", text: errText(error) });
  }

  async function save() {
    if (!nChanges) return;
    if (demo) {
      setBase(grid);
      setPending({});
      setEcomBase(ecom);
      setEcomPending({});
      return setMsg({ tone: "success", text: "โหมดดูดีไซน์: ไม่ได้บันทึกจริง" });
    }
    // บันทึกทีละเดือน: ประวัติและการย้อนกลับเก็บแยกรายเดือน
    const parts = splitByMonth(pending);
    setBusy(true);
    let total = 0;
    const saved: Record<string, Cell | null> = {};
    for (const part of parts) {
      const { data, error } = await sb().rpc("apply_shifts", { p_wh: wh, p_rows: toRows(part.pending), p_source: source });
      if (error) {
        setBusy(false);
        const reason = `${thaiMonthLabel(part.month)} บันทึกไม่สำเร็จ: ${errText(error)}`;
        if (!total) return setMsg({ tone: "error", text: reason });
        // เดือนก่อนหน้าบันทึกแล้ว: เก็บเฉพาะช่องที่ยังไม่สำเร็จไว้ให้กดบันทึกซ้ำ
        const rest = Object.fromEntries(Object.entries(pending).filter(([k]) => !(k in saved)));
        setBase(mergeGrid(base, saved));
        pendingRef.current = rest;
        setPending(rest);
        undoStack.current = [];
        redoStack.current = [];
        return setMsg({ tone: "error", text: `บันทึกแล้ว ${total} ช่อง แต่${reason} ช่องที่เหลือยังอยู่ กดบันทึกอีกครั้งได้` });
      }
      total += Number(data ?? 0);
      Object.assign(saved, part.pending);
    }
    // งาน ECOM บันทึกหลังกะ (ช่องต้องเป็นกะทำงานแล้ว) · ช่องที่เปลี่ยนเป็นวันหยุดในรอบเดียวกัน ระบบยกเลิกให้เอง
    let ecomSaved = 0;
    const ecomRows = Object.entries(ecomPending)
      .map(([k, v]) => ({ user_id: k.split("|")[0], work_date: k.split("|")[1], on: !!v }))
      .filter((r) => !r.on || defs.get(grid[r.user_id]?.[r.work_date]?.shift_code ?? "")?.working);
    for (let i = 0; i < ecomRows.length; i += 1000) {
      const { data, error } = await sb().rpc("set_shift_ecom", { p_wh: wh, p_rows: ecomRows.slice(i, i + 1000) });
      if (error) {
        setBusy(false);
        setBase(mergeGrid(base, saved));
        pendingRef.current = {};
        setPending({});
        undoStack.current = [];
        redoStack.current = [];
        return setMsg({ tone: "error", text: `${total ? `บันทึกกะแล้ว ${total} ช่อง แต่` : ""}บันทึกงาน ECOM ไม่สำเร็จ: ${errText(error)}` });
      }
      ecomSaved += Number(data ?? 0);
    }
    setBusy(false);
    const changed = [...new Set([...parts.map((x) => x.month), ...ecomRows.map((r) => r.work_date.slice(0, 7))])].sort();
    const live = changed.filter(isPublished).map(thaiMonthLabel);
    const draft = changed.filter((m) => !isPublished(m)).map(thaiMonthLabel);
    await load();
    setMsg({
      tone: "success",
      text: `บันทึกแล้ว ${[total || !ecomSaved ? `${total} ช่อง` : "", ecomSaved ? `งาน ECOM ${ecomSaved} ช่อง` : ""].filter(Boolean).join(" · ")}${live.length ? ` · ${live.join(", ")} ประกาศแล้ว ${audience}เห็นทันที` : ""}${multiMonth && draft.length ? ` · ${draft.join(", ")} ยังเป็นร่าง` : ""}`,
    });
  }

  async function setPublished(month: string, next: "published" | "draft") {
    const label = thaiMonthLabel(month);
    const partial = !viewDates.includes(monthDates(month).at(-1)!); // เดือนครึ่ง: เดือนถัดไปแสดงไม่ครบ แต่ประกาศมีผลทั้งเดือน
    const text =
      next === "published"
        ? `ประกาศ${title} ${label} ${partial ? "ทั้งเดือน รวมวันที่ยังไม่แสดงบนจอ " : ""}ให้${audience}ในคลังเห็น?`
        : `กลับเป็นร่าง? ${audience}จะไม่เห็น${title} ${label} ${partial ? "ทั้งเดือน " : ""}จนกว่าจะประกาศอีกครั้ง`;
    if (!confirm(text)) return;
    const value: Status = { status: next, published_at: next === "published" ? new Date().toISOString() : null };
    if (demo) return setStatuses((s) => ({ ...s, [month]: value }));
    setBusy(true);
    const { error } = await sb().rpc("set_schedule_status_scope", { p_wh: wh, p_month: `${month}-01`, p_status: next, p_scope: scope });
    setBusy(false);
    if (error) return setMsg({ tone: "error", text: errText(error) });
    setStatuses((s) => ({ ...s, [month]: value }));
    setMsg({ tone: "success", text: next === "published" ? `ประกาศแล้ว ${audience}เห็น${title} ${label} แล้ว` : `${label} กลับเป็นร่างแล้ว` });
  }

  function changeSpan(next: ViewSpan) {
    if (next === span) return;
    changeScope(() => {
      setSpan(next);
      try {
        localStorage.setItem(SPAN_KEY, next);
      } catch {}
    });
  }

  const rangeText = `${Number(viewDates[0].slice(8))} ${thaiMonthShort(viewMonths[0])} – ${Number(viewDates[viewDates.length - 1].slice(8))} ${thaiMonthShort(viewMonths[viewMonths.length - 1])} ${Number(viewDates[viewDates.length - 1].slice(0, 4)) + 543}`;
  const whName = visible.find((w) => w.id === wh)?.name ?? "";

  return (
    <AppShell title={title} minRole="supervisor" wide="full">
      <PageHelper pose="point" title={title}>
        {lead
          ? canEdit
            ? "ตารางกะของหัวหน้าคลังแยกจากตารางกะปกติ แก้และประกาศได้เฉพาะผู้จัดการ · ใช้เหมือน Excel ตรวจแล้วกด \"ประกาศ\" หัวหน้าคลังจึงจะเห็น"
            : "ดูอย่างเดียว: ตารางกะหัวหน้าคลังแก้และประกาศได้เฉพาะผู้จัดการแผนกขึ้นไป"
          : <>ใช้เหมือน Excel: ลากเลือกหลายช่อง พิมพ์เวลาเข้างาน เช่น 8 หรือ 20 · Ctrl+C / Ctrl+V · ลากจุดมุมเพื่อเติม ตรวจแล้วกด &quot;ประกาศ&quot; พนักงานจึงจะเห็น · หัวหน้าคลังอยู่ในเมนู &quot;ตารางกะหัวหน้าคลัง&quot;</>}
      </PageHelper>
      {!visible.length ? (
        <Empty>คุณยังไม่ได้ดูแลคลังใด</Empty>
      ) : (
        <>
          {/* เลือกคลัง เดือน และสถานะ */}
          <Card className="mb-3">
            <div className="flex flex-wrap items-center gap-2">
              {visible.length > 1 && (
                <select
                  className={`${inputCls} !w-auto`}
                  value={wh}
                  aria-label="คลัง"
                  onChange={(e) =>
                    changeScope(() => {
                      setWh(e.target.value);
                      try {
                        localStorage.setItem(WH_KEY, e.target.value);
                      } catch {}
                    })
                  }
                >
                  {visible.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              )}
              <div className="flex items-center gap-1">
                <Button variant="secondary" size="sm" aria-label="เดือนก่อน" onClick={() => changeScope(() => setYm(addMonths(ym, -1)))}>
                  <Icon name="back" size={18} />
                </Button>
                <span className="min-w-36 text-center text-lg font-bold text-brand">{thaiMonthLabel(ym)}</span>
                <Button variant="secondary" size="sm" aria-label="เดือนถัดไป" onClick={() => changeScope(() => setYm(addMonths(ym, 1)))}>
                  <Icon name="next" size={18} />
                </Button>
              </div>
              {/* ช่วงที่แสดง: ดูคาบเกี่ยวเดือน */}
              <div className="flex rounded-xl bg-white p-1 ring-1 ring-line" role="group" aria-label="ช่วงที่แสดง">
                {VIEW_SPANS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    aria-pressed={span === s.key}
                    className={`min-h-10 rounded-lg px-3 text-[14px] font-semibold whitespace-nowrap ${span === s.key ? "bg-brand text-white" : "text-ink"}`}
                    onClick={() => changeSpan(s.key)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {multiMonth && <span className="num text-[14px] font-semibold text-muted">{rangeText}</span>}
              {/* สถานะประกาศแยกรายเดือน */}
              <div className={multiMonth ? "mt-1 grid w-full gap-2 border-t border-line pt-3 lg:grid-cols-2" : "ml-auto flex flex-wrap items-center gap-2"}>
                {viewMonths.map((m) => {
                  const published = isPublished(m);
                  const at = statuses[m]?.published_at;
                  return (
                    <div key={m} className={multiMonth ? "flex flex-wrap items-center gap-2" : "contents"}>
                      {multiMonth && <b className="min-w-24 text-[15px] text-brand">{thaiMonthLabel(m)}</b>}
                      {published ? (
                        <Badge tone="green">ประกาศแล้ว{at ? ` · ${thaiDateTime(at)}` : ""}</Badge>
                      ) : (
                        <Badge tone="amber">ร่าง · {audience}ยังไม่เห็น</Badge>
                      )}
                      {canEdit ? (
                        <Button
                          size="sm"
                          variant={published ? "secondary" : "primary"}
                          className={multiMonth ? "ml-auto" : ""}
                          disabled={busy || !emps || nChanges > 0}
                          title={nChanges ? "บันทึกการแก้ไขก่อน" : ""}
                          aria-label={`${published ? "กลับเป็นร่าง" : "ประกาศ"} ${thaiMonthLabel(m)}`}
                          onClick={() => setPublished(m, published ? "draft" : "published")}
                        >
                          {published ? "กลับเป็นร่าง" : multiMonth ? "ประกาศ" : `ประกาศให้${audience}เห็น`}
                        </Button>
                      ) : (
                        <Badge>ดูอย่างเดียว</Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>

          {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}

          {/* มุมมอง ตัวกรอง เครื่องมือ */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl bg-white p-1 ring-1 ring-line" role="tablist" aria-label="มุมมอง">
              {(["month", "day"] as const).map((v) => (
                <button
                  key={v}
                  role="tab"
                  aria-selected={view === v}
                  className={`min-h-10 rounded-lg px-4 text-[15px] font-semibold ${view === v ? "bg-brand text-white" : "text-ink"}`}
                  onClick={() => setView(v)}
                >
                  {v === "month" ? "รายเดือน" : "รายวัน"}
                </button>
              ))}
            </div>
            <CheckFilter label="ตำแหน่ง" options={positions} value={pos} onChange={setPos} allText="ทุกตำแหน่ง" unit="ตำแหน่ง" />
            <input className={`${inputCls} !min-h-11 !w-40 flex-1 sm:!flex-none`} placeholder="ค้นหาชื่อ/รหัส" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" />
            {canEdit && (
            <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
                <Button
                  size="sm"
                  variant={editing ? "primary" : "secondary"}
                  className="flex-1 sm:flex-none"
                  onClick={() => {
                    setEditing(!editing);
                    setEcomMode(false);
                    setBrush(null);
                    setView("month");
                  }}
                >
                  {editing ? "เสร็จการแก้ไข" : "แก้ไขกะ"}
                </Button>
                {ecomOn && (
                  <Button
                    size="sm"
                    variant={ecomMode ? "primary" : "secondary"}
                    className="flex-1 sm:flex-none"
                    aria-pressed={ecomMode}
                    disabled={!emps}
                    onClick={() => {
                      setEcomMode(!ecomMode);
                      setEditing(false);
                      setBrush(null);
                      setView("month");
                    }}
                  >
                    {ecomMode ? "เสร็จมอบหมาย" : "มอบหมายงาน ECOM"}
                  </Button>
                )}
                <Button size="sm" variant="secondary" className="flex-1 sm:flex-none" disabled={!emps} onClick={() => setTool("menu")}>
                  <Icon name="tool" size={18} /> เครื่องมือ
                </Button>
            </div>
            )}
          </div>

          {/* โหมดมอบหมายงาน ECOM */}
          {ecomMode && ecomOn && (
            <Card className="mb-3 !p-3">
              <p className="text-[15px] font-semibold">แตะช่องเวลาเพื่อมอบหมายงาน ECOM · แตะซ้ำ = ยกเลิก · เสร็จแล้วกด &quot;บันทึก&quot;</p>
              <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-muted">
                {[...new Set(ecomRule!.tasks.values())].map((task) => (
                  <li key={task}>
                    <b className="text-ink">{[...ecomRule!.tasks].filter(([, v]) => v === task).map(([k]) => k).join(" / ")}</b> = {task}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[13px] text-muted">บนคอมลากคลุมหลายช่องได้ · ใช้ตัวกรองตำแหน่งด้านบนเพื่อดูเฉพาะบางตำแหน่ง · แตะได้เฉพาะกะทำงาน ตั้งแต่วันนี้เป็นต้นไป</p>
            </Card>
          )}

          {/* แปรงทาสี: เลือกกะแล้วแตะช่อง */}
          {editing && (
            <Card className="mb-3 !p-3">
              <p className="mb-2 text-[14px] text-muted">เลือกกะ แล้วแตะช่องในตาราง (บนคอมลากเมาส์ทาหลายช่องได้) · ไม่เลือกกะ = แตะช่องเพื่อแก้ทีละช่อง</p>
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {activeDefs.map((d) => (
                  <ShiftChip
                    key={d.code}
                    code={d.code}
                    def={d}
                    showLabel
                    selected={brush?.code === d.code}
                    title={shiftTimeText(d) || d.label}
                    onClick={() => setBrush(brush?.code === d.code ? null : { code: d.code, holiday_work: brush?.holiday_work ?? null })}
                  />
                ))}
                <button
                  type="button"
                  className={`min-h-11 rounded-xl bg-white px-3 text-[15px] font-bold whitespace-nowrap text-bad ring-1 ring-line ${brush && brush.code === null ? "ring-4 ring-ink/70 ring-offset-2" : ""}`}
                  onClick={() => setBrush(brush && brush.code === null ? null : { code: null, holiday_work: null })}
                  aria-pressed={!!brush && brush.code === null}
                >
                  ลบกะ
                </button>
              </div>
              {brush?.code && defs.get(brush.code)?.working && (
                <select
                  className={`${inputCls} mt-2 !min-h-10 !w-auto`}
                  value={brush.holiday_work ?? ""}
                  onChange={(e) => setBrush({ ...brush, holiday_work: (e.target.value || null) as Cell["holiday_work"] })}
                  aria-label="ประเภทวันทำงาน"
                >
                  <option value="">อัตโนมัติ (ตามวันหยุด/OFF แดงที่ทับ)</option>
                  <option value="OFF">{HW_LABEL.OFF}</option>
                  <option value="HOL">{HW_LABEL.HOL}</option>
                </select>
              )}
            </Card>
          )}

          {/* บรรทัดเดียวเหนือตาราง ให้เห็นตารางเร็วที่สุด · คำอธิบายสีเต็มอยู่ใต้ตาราง */}
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[13px] text-muted">
            <span>
              เลขในช่อง = <b className="text-ink">เวลาเข้างาน</b> <span className="num">(8 = 08:00 · 20 = 20:00 · 7:30 = 07:30)</span>
            </span>
            {absentInView > 0 && (
              <button
                type="button"
                onClick={() => setAbsentOpen(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-black px-3 text-[14px] font-bold whitespace-nowrap text-white hover:bg-ink"
              >
                ขาด {multiMonth ? "ช่วงนี้" : "เดือนนี้"} {absentPeople.length} คน {absentInView} วัน
                <span className="rounded bg-white px-1.5 py-0.5 text-[13px] text-black">ดูสรุป</span>
              </button>
            )}
            {ecomInView > 0 && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <span className="inline-flex h-6 items-center rounded-md px-1.5 text-[12px] font-bold" style={{ background: ECOM_COLOR.bg, color: ECOM_COLOR.text }}>ECOM</span>
                {multiMonth ? "ช่วงนี้" : "เดือนนี้"} {ecomInView} คน-วัน
              </span>
            )}
            {leaveInView > 0 && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <span className="inline-flex h-6 items-center rounded-md bg-white px-1.5 text-[12px] font-bold text-black ring-2 ring-black ring-inset">ลา</span>
                {multiMonth ? "ช่วงนี้" : "เดือนนี้"} {leaveInView} คน-วัน
              </span>
            )}
          </div>

          {!emps ? (
            <Loading />
          ) : !shown.length ? (
            <Empty>{roster.length ? "ไม่พบพนักงานตามตัวกรอง" : lead ? `ยังไม่มีหัวหน้าคลังใน${whName} (ตั้งตำแหน่งได้ที่หน้าตั้งค่า > ตารางกะ)` : `ยังไม่มีพนักงานใน${whName}`}</Empty>
          ) : view === "month" ? (
            <>
              <ExcelGrid
                groups={groups}
                collapsed={collapsed}
                onToggle={(g) => setCollapsed((c) => {
                  const n = new Set(c);
                  if (n.has(g)) n.delete(g);
                  else n.add(g);
                  return n;
                })}
                onReorder={canEdit ? reorderGroups : () => {}}
                onReorderEmps={canEdit ? reorderEmps : undefined}
                dates={viewDates}
                grid={grid}
                pending={pending}
                defs={defs}
                activeDefs={activeDefs}
                holidayMap={holidayMap}
                brush={editing && canEdit ? brush : null}
                onChanges={(c) => (canEdit ? applyChanges(c) : setMsg({ tone: "warning", text: "ดูอย่างเดียว · ตารางกะหัวหน้าคลังแก้ได้เฉพาะผู้จัดการ" }))}
                onUndo={undo}
                onRedo={redo}
                onOpenCell={(emp, date) => canEdit && setCellEdit({ emp, date })}
                onMessage={(tone, text) => setMsg({ tone, text })}
                notes={notes}
                onNote={canEdit ? saveNote : undefined}
                ecom={ecom}
                ecomPending={ecomPending}
                onEcom={ecomMode && ecomOn ? tapEcom : undefined}
                absent={absent}
                leaves={leaves}
                leaveLabels={leaveLabels}
              />
              <GridHelp />
            </>
          ) : (
            <DayView emps={shown} dates={viewDates} day={dayInMonth} setDay={setDay} grid={grid} defs={defs} holidayMap={holidayMap} absent={absent} leaveFor={leaveFor} leaveLabels={leaveLabels} ecom={ecom} />
          )}

          <Legend defs={activeDefs} grid={grid} />
          <DayColorLegend />
          {ecomOn && (
            <ul className="mt-1.5 flex flex-col gap-1.5 px-1 text-[13px] leading-snug text-muted" aria-label="ความหมายของสีงาน ECOM">
              {([[ECOM_COLOR, "ฟ้า ตัวแดง = มอบหมายงาน ECOM (หมายเหตุดูได้เมื่อชี้ที่ช่อง)"], [ECOM_OT_COLOR, "เขียวสว่าง ตัวน้ำเงิน = มาทำงานวันหยุด ได้ OT และมอบหมายงาน ECOM"]] as const).map(([c, d]) => (
                <li key={d} className="flex items-start gap-2">
                  <span className="num inline-flex h-7 w-10 shrink-0 flex-col items-center justify-center rounded-md text-[11px] leading-none font-bold" style={{ background: c.bg, color: c.text }}>8<span className="text-[8px]">ECOM</span></span>
                  <span className="min-w-0 pt-1">{d}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1.5 flex items-start gap-2 px-1 text-[13px] leading-snug text-muted">
            <span className="inline-flex h-7 w-10 shrink-0 items-center justify-center rounded-md bg-white text-[13px] font-bold text-black ring-2 ring-black ring-inset">ลา</span>
            <p className="min-w-0 pt-1">ลาที่อนุมัติแล้ว ในช่องบอกประเภท เช่น ป่วย กิจ พักร้อน · ลาเช้า/ลาบ่าย = ครึ่งวัน · ลาเต็มวันไม่นับในจำนวนคนทำงาน</p>
          </div>
          {liveDate && (
            <div className="mt-1.5 flex items-start gap-2 px-1 text-[13px] leading-snug text-muted">
              <span className="inline-flex h-7 w-10 shrink-0 items-center justify-center rounded-md bg-black text-[13px] font-bold text-white">ขาด</span>
              <p className="min-w-0 pt-1">
                มีกะทำงาน แต่ไม่ลงเวลาเข้า-ออก และไม่ได้ลา · ตัวเลขเล็ก = เวลาที่ต้องเข้างาน (นับตั้งแต่ {shortDay(liveDate)} {Number(liveDate.slice(0, 4)) + 543})
              </p>
            </div>
          )}

          {/* แถบบันทึก */}
          {nChanges > 0 && (
            <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 px-3 lg:bottom-4 lg:left-64">
              <div className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl">
                <span className="flex-1 text-[15px]">แก้ไขแล้ว {nChanges} ช่อง ยังไม่บันทึก</span>
                <Button size="sm" variant="ghost" className="!text-white" onClick={() => (setPending({}), setEcomPending({}), setSource("manual"), (undoStack.current = []), (redoStack.current = []))} disabled={busy}>
                  ยกเลิก
                </Button>
                <Button size="sm" onClick={save} disabled={busy}>
                  {busy ? "กำลังบันทึก..." : "บันทึก"}
                </Button>
              </div>
            </div>
          )}

          {nChanges > 0 && <div className="h-20" aria-hidden="true" />}

          {absentOpen && absentPeople.length > 0 && (
            <AbsentSummary
              people={absentPeople}
              rangeText={rangeText}
              sinceText={liveDate ? `${shortDay(liveDate)} ${Number(liveDate.slice(0, 4)) + 543}` : null}
              filtered={isFiltering(pos, positions) || !!q.trim()}
              leaveLabels={leaveLabels}
              onClose={() => setAbsentOpen(false)}
            />
          )}

          {cellEdit && (
            <CellModal
              emp={cellEdit.emp}
              date={cellEdit.date}
              cell={grid[cellEdit.emp.id]?.[cellEdit.date] ?? null}
              defs={activeDefs}
              allDefs={defs}
              holiday={holidayMap.get(cellEdit.date)}
              leaveText={(() => {
                const l = leaveFor(cellEdit.emp.id, cellEdit.date);
                return l ? `ลา${leaveLabels.get(l.type) ?? l.type} (${LEAVE_PERIOD_TEXT[l.period]})` : undefined;
              })()}
              onClose={() => setCellEdit(null)}
              onPick={(cell) => {
                applyChanges([{ user_id: cellEdit.emp.id, work_date: cellEdit.date, cell }]);
                setCellEdit(null);
              }}
            />
          )}

          {tool && (
            <ShiftTools
              tool={tool}
              setTool={setTool}
              wh={wh}
              whName={whName}
              ym={ym}
              dates={dates}
              emps={shown}
              allEmps={roster}
              base={base}
              grid={grid}
              defs={defs}
              activeDefs={activeDefs}
              holidays={monthHolidays}
              nChanges={nChanges}
              applyChanges={(c, onlyEmpty, src) => {
                applyChanges(c, onlyEmpty);
                setSource(src);
                setEditing(true);
                setView("month");
              }}
              reload={reload}
              setMsg={setMsg}
              scope={scope}
              leaves={leaveKeys}
              published={statuses[ym]?.status === "published"}
            />
          )}
        </>
      )}
    </AppShell>
  );
}

// ---------- มุมมองรายวัน (เหมาะกับมือถือ) ----------
function DayView({
  emps, dates, day, setDay, grid, defs, holidayMap, absent, leaveFor, leaveLabels, ecom,
}: {
  ecom: Map<string, string>;
  leaveFor: (id: string, d: string) => DayLeave | null;
  leaveLabels: Map<string, string>;
  emps: Emp[];
  dates: string[];
  day: string;
  setDay: (d: string) => void;
  grid: Grid;
  defs: Map<string, ShiftDef>;
  holidayMap: Map<string, string>;
  absent: Set<string>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector(`[data-day="${day}"]`)?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [day]);

  const groups = new Map<string, Emp[]>();
  for (const e of emps) {
    const code = grid[e.id]?.[day]?.shift_code ?? "";
    if (!groups.has(code)) groups.set(code, []);
    groups.get(code)!.push(e);
  }
  const order = [...groups.keys()].sort((a, b) => {
    const da = defs.get(a);
    const db = defs.get(b);
    if (!a || !b) return a ? -1 : 1;
    if (!!da?.working !== !!db?.working) return da?.working ? -1 : 1;
    return (da?.start ?? 9999) - (db?.start ?? 9999) || a.localeCompare(b);
  });
  const workingCount = emps.filter((e) => defs.get(grid[e.id]?.[day]?.shift_code ?? "")?.working && leaveFor(e.id, day)?.period !== "full").length;
  const absentCount = emps.filter((e) => !leaveFor(e.id, day) && absent.has(keyOf(e.id, day))).length;
  const leaveCount = emps.filter((e) => leaveFor(e.id, day)).length;

  return (
    <div>
      <div ref={ref} className="-mx-3 mb-3 overflow-x-auto px-3 pb-1">
        <div className="flex w-max gap-1.5">
          {dates.map((d, i) => {
            const wd = weekday(d);
            const hol = holidayMap.has(d);
            return (
              <Fragment key={d}>
                {i > 0 && d.endsWith("-01") && (
                  <span className="flex h-14 items-center rounded-xl bg-ink px-2 text-[13px] font-bold whitespace-nowrap text-white">{thaiMonthShort(d.slice(0, 7))}</span>
                )}
                <button
                  data-day={d}
                  type="button"
                  onClick={() => setDay(d)}
                  aria-pressed={d === day}
                  aria-label={`${Number(d.slice(8))} ${thaiMonthShort(d.slice(0, 7))}`}
                  className={`flex h-14 w-12 flex-col items-center justify-center rounded-xl text-[13px] ${d === day ? "bg-brand text-white" : hol ? "bg-[#fce6e7] text-bad" : "bg-white ring-1 ring-line"} ${wd === 0 && d !== day ? "text-bad" : ""}`}
                >
                  <span className="text-[17px] font-bold leading-none">{Number(d.slice(8))}</span>
                  <span>{THAI_DAYS_SHORT[wd]}</span>
                </button>
              </Fragment>
            );
          })}
        </div>
      </div>
      <p className="mb-2 px-1 font-semibold text-brand">
        ทำงาน {workingCount} คน{holidayMap.get(day) ? ` · ${holidayMap.get(day)}` : ""}
        {leaveCount > 0 && <span className="text-ink"> · ลา {leaveCount} คน</span>}
        {absentCount > 0 && <span className="text-bad"> · ขาดงาน {absentCount} คน</span>}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {order.map((code) => {
          const def = defs.get(code);
          const list = groups.get(code)!;
          return (
            <Card key={code || "none"} className="!p-3.5">
              <div className="mb-2 flex items-center gap-2">
                {code ? <ShiftChip code={code} def={def} /> : <Badge>ยังไม่มีกะ</Badge>}
                <span className="text-[14px] text-muted">{shiftTimeText(def)}</span>
                <span className="ml-auto text-lg font-bold">{list.length} คน</span>
              </div>
              <ul className="divide-y divide-line">
                {list.map((e) => {
                  const lv = leaveFor(e.id, day);
                  return (
                    <li key={e.id} className="flex items-center gap-2 py-1.5">
                      <span className="min-w-0 flex-1 truncate">{empName(e)}</span>
                      {!lv && def?.working && ecom.get(keyOf(e.id, day)) && (
                        <span className="shrink-0 rounded-md px-2 py-0.5 text-[13px] font-bold" style={(() => {
                          const c = ecomColor(otDayKind(grid[e.id]?.[day], def, holidayMap.has(day)));
                          return { background: c.bg, color: c.text };
                        })()}>{ecom.get(keyOf(e.id, day))}</span>
                      )}
                      {lv ? (
                        <span className="shrink-0 rounded-md bg-white px-2 py-0.5 text-[13px] font-bold text-black ring-2 ring-black ring-inset">
                          ลา{leaveLabels.get(lv.type) ?? lv.type}{lv.period !== "full" ? ` (${LEAVE_PERIOD_TEXT[lv.period]})` : ""}
                        </span>
                      ) : (
                        absent.has(keyOf(e.id, day)) && <span className="shrink-0 rounded-md bg-black px-2 py-0.5 text-[13px] font-bold text-white">ขาดงาน</span>
                      )}
                      {grid[e.id]?.[day]?.holiday_work && <Badge tone="amber">{HW_LABEL[grid[e.id][day].holiday_work!]}</Badge>}
                      <span className="text-[13px] text-muted">{e.position ?? "-"}</span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ---------- แก้ทีละช่อง ----------
function CellModal({
  emp, date, cell, defs, allDefs, holiday, leaveText, onClose, onPick,
}: {
  leaveText?: string;
  emp: Emp;
  date: string;
  cell: Cell | null;
  defs: ShiftDef[];
  allDefs: Map<string, ShiftDef>;
  holiday?: string;
  onClose: () => void;
  onPick: (c: Cell | null) => void;
}) {
  const [hw, setHw] = useState<Cell["holiday_work"]>(cell?.holiday_work ?? (holiday ? "HOL" : null));
  const label = `${Number(date.slice(8))} ${thaiMonthLabel(date.slice(0, 7))} (${THAI_DAYS_SHORT[weekday(date)]})`;
  return (
    <Modal title={empName(emp)} onClose={onClose}>
      <p className="-mt-2 mb-3 text-muted">
        {label}
        {holiday ? ` · ${holiday}` : ""}
        {cell ? ` · ตอนนี้: ${cell.shift_code}` : " · ยังไม่มีกะ"}
      </p>
      {leaveText && (
        <p className="mb-3 rounded-lg bg-white px-3 py-2 text-[14px] font-bold text-black ring-2 ring-black ring-inset">
          วันนี้{leaveText} อนุมัติแล้ว · การเปลี่ยนกะไม่ได้ยกเลิกใบลา
        </p>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {defs.map((d) => (
          <ShiftChip
            key={d.code}
            code={d.code}
            def={d}
            showLabel
            selected={cell?.shift_code === d.code}
            title={shiftTimeText(d) || d.label}
            onClick={() => onPick(cellOf(d.code, d.working ? hw : null))}
          />
        ))}
      </div>
      <fieldset className="mb-4">
        <legend className="mb-1.5 text-[15px] font-semibold">ถ้าเป็นกะทำงาน</legend>
        {([null, "OFF", "HOL"] as const).map((v) => (
          <label key={v ?? "n"} className="flex min-h-11 items-center gap-3">
            <input type="radio" className="h-5 w-5 accent-brand" name="hw" checked={hw === v} onChange={() => setHw(v)} />
            {v ? HW_LABEL[v] : "วันทำงานปกติ"}
          </label>
        ))}
        {cell && allDefs.get(cell.shift_code)?.working && hw !== cell.holiday_work && (
          <Button size="sm" variant="secondary" className="mt-1" onClick={() => onPick({ ...cell, holiday_work: hw })}>
            ใช้กับกะเดิม ({cell.shift_code})
          </Button>
        )}
      </fieldset>
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={onClose}>ปิด</Button>
        {cell && (
          <Button variant="danger" className="flex-1" onClick={() => onPick(null)}>ลบกะช่องนี้</Button>
        )}
      </div>
    </Modal>
  );
}

/** รายการกะใต้ตาราง: เลขในช่อง → เวลาเข้า-เลิกเต็ม · แสดงเฉพาะกะที่ใช้ในเดือนนี้ เรียงตามเวลาเข้างาน */
function Legend({ defs, grid }: { defs: ShiftDef[]; grid: Grid }) {
  const list = useMemo(() => {
    const used = new Set<string>();
    for (const row of Object.values(grid)) for (const c of Object.values(row)) used.add(c.shift_code);
    return (used.size ? defs.filter((d) => used.has(d.code)) : defs)
      .filter((d) => d.code !== "OFF" && d.code !== "OFFC") // 2 สีนี้มีคำอธิบายใน DayColorLegend แล้ว
      .slice()
      .sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999));
  }, [defs, grid]);
  if (!list.length) return null;
  return (
    <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 px-1 text-[13px] text-muted sm:grid-cols-3 lg:grid-cols-4" aria-label="กะที่ใช้ในเดือนนี้">
      {list.map((d) => {
        const main = shiftTimeText(d) || d.label;
        return (
          <li key={d.code} className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex h-7 w-10 shrink-0 items-center justify-center rounded-md" style={{ background: d.bg, color: d.text }}>
              <ShiftMarkText code={d.code} def={d} small />
            </span>
            <span className="min-w-0 truncate" title={`${d.code} ${main}`}>
              <b className="num text-ink">{main}</b>
              {d.code !== main && <span className="ml-1 text-[11px]">{d.code}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
