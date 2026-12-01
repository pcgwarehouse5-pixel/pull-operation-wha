"use client";

// ตารางกะแบบ Excel: ลากเลือก / Shift+คลิก / ลูกศร / พิมพ์เวลา / Ctrl+C Ctrl+X Ctrl+V (วางจาก Excel ได้) /
// ลากจุดมุมเพื่อเติม / ลากขอบเพื่อย้าย (Ctrl = คัดลอก) / Delete / Ctrl+Z Ctrl+Y / คลิกขวา
// หมายเหตุรายช่องแบบ Excel: คลิกขวา → เพิ่ม/แก้หมายเหตุ (หรือ Shift+F2) · ช่องที่มีหมายเหตุมีมุมแดง ชี้เมาส์แล้วเห็นข้อความ
// กลุ่มตามตำแหน่ง: พับ/กาง และลากหัวกลุ่มเพื่อเรียงลำดับ · ลากจุด ⋮⋮ หน้าชื่อเพื่อเรียงคนในกลุ่ม (ใช้ได้ทั้งเมาส์และนิ้ว)
// บนจอสัมผัส: แตะช่องเพื่อเลือกกะจากรายการ (ลากคลุมช่วงชนกับการเลื่อนจอ)
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ecomColor } from "@/lib/shift-ecom";
import { ShiftMarkText, empName, type Emp } from "./common";
import { Icon } from "../Icon";
import { THAI_DAYS_SHORT, keyOf, monthsIn, thaiMonthLabel, thaiMonthShort, weekday, type Cell, type Change, type Grid, type ShiftDef } from "@/lib/shifts";
import {
  OT_DAY_COLOR, autoHolidayWork, cellCopyText, cellLines, fillPlan, fromTsv, inRange, moveItem, moveTarget, norm, otDayKind, parseCellText, pastePlan, size, toTsv,
  type Pos, type Range,
} from "@/lib/shift-grid";
import { LEAVE_PERIOD_TEXT, leaveCellText, leaveOnDay, visibleLength, type DayLeave } from "@/lib/shift-leave";

export type Group = { position: string; emps: Emp[] };

type Props = {
  groups: Group[];
  collapsed: Set<string>;
  onToggle: (position: string) => void;
  onReorder: (positions: string[]) => void;
  onReorderEmps?: (position: string, ids: string[]) => void; // ไม่ส่ง = เรียงรายชื่อไม่ได้ (ดูอย่างเดียว)
  dates: string[];
  grid: Grid;
  pending: Record<string, Cell | null>;
  defs: Map<string, ShiftDef>;
  activeDefs: ShiftDef[];
  holidayMap: Map<string, string>;
  brush: { code: string | null; holiday_work: Cell["holiday_work"] } | null;
  onChanges: (c: Change[]) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenCell: (e: Emp, date: string) => void;
  onMessage: (tone: "error" | "warning" | "success", text: string) => void;
  /** วันที่ขาดงาน (มีกะทำงาน ไม่ลงเวลาเข้า-ออก และไม่ได้ลา) · key = keyOf(user_id, date) */
  absent?: Set<string>;
  /** วันลาที่อนุมัติแล้ว · key = keyOf(user_id, date) */
  leaves: Map<string, DayLeave>;
  /** รหัสประเภทลา → ชื่อ */
  leaveLabels: Map<string, string>;
  /** หมายเหตุรายช่อง · key = keyOf(user_id, date) */
  notes?: Map<string, string>;
  /** บันทึกหมายเหตุ (ข้อความว่าง = ลบ) · ไม่ส่ง = ดูหมายเหตุได้อย่างเดียว */
  onNote?: (emp: Emp, date: string, note: string) => Promise<boolean>;
  /** งาน ECOM ที่มอบหมาย (รวมที่แก้ค้าง) · key = keyOf(user_id, date) → ข้อความ เช่น "เติมงาน ECOM" */
  ecom?: Map<string, string>;
  /** ช่อง ECOM ที่แก้ค้างยังไม่บันทึก */
  ecomPending?: Record<string, string | null>;
  /** โหมดมอบหมาย ECOM: แตะ/ลากคลุมช่อง = มอบหมายหรือยกเลิก (ไม่ส่ง = ไม่ได้อยู่ในโหมดนี้) */
  onEcom?: (cells: { emp: Emp; date: string }[]) => void;
};

type Drag = { kind: "select" } | { kind: "fill"; to: Pos } | { kind: "move"; grab: Pos; to: Pos; copy: boolean } | null;
type Rect = { left: number; top: number; width: number; height: number };
const noGroup = "ไม่ระบุตำแหน่ง";
const EMPTY_ROW: Record<string, Cell> = {};

const edgeOf = (dates: string[], c: number) => (c > 0 && dates[c].endsWith("-01") ? "border-l-[3px] border-l-brand" : "");

// คนทำงาน: มีกะทำงาน และไม่ได้ลาเต็มวัน (ลาครึ่งวันยังมาทำงานอีกครึ่ง จึงนับ)
function worksOn(id: string, d: string, cell: Cell | undefined, defs: Map<string, ShiftDef>, holidayMap: Map<string, string>, leaves: Map<string, DayLeave>) {
  const def = defs.get(cell?.shift_code ?? "");
  return !!def?.working && leaveOnDay(leaves, id, d, cell, def, holidayMap.has(d))?.period !== "full";
}

type DayCellsProps = {
  empId: string;
  r: number;
  dates: string[];
  row: Record<string, Cell>;
  changed: string; // วันที่แก้ค้างของแถวนี้ คั่นด้วยจุลภาค
  defs: Map<string, ShiftDef>;
  holidayMap: Map<string, string>;
  absent?: Set<string>;
  leaves: Map<string, DayLeave>;
  leaveLabels: Map<string, string>;
  noteDays: string; // วันที่มีหมายเหตุของแถวนี้ คั่นด้วยจุลภาค (ข้อความ → แถวที่ไม่เปลี่ยนไม่ต้องวาดใหม่)
  ecomDays: string; // วันที่มีงาน ECOM ของแถวนี้ (JSON ของ [วันที่, ข้อความ])
};

/** ช่องกะของพนักงาน 1 แถว: วาดใหม่เฉพาะเมื่อข้อมูลของแถวนี้เปลี่ยน (คลัง 138 คนจะได้ไม่ต้องวาดทั้งตารางทุกครั้งที่แก้ 1 ช่อง) */
const DayCells = memo(function DayCells({ empId, r, dates, row, changed, defs, holidayMap, absent, leaves, leaveLabels, noteDays, ecomDays }: DayCellsProps) {
  const changedDays = changed ? new Set(changed.split(",")) : null;
  const noted = noteDays ? new Set(noteDays.split(",")) : null;
  const ecom = ecomDays ? new Map<string, string>(JSON.parse(ecomDays)) : null;
  const workDays = dates.filter((d) => worksOn(empId, d, row[d], defs, holidayMap, leaves)).length;
  return (
    <>
      {dates.map((d, c) => {
        const cell = row[d];
        const def = cell ? defs.get(cell.shift_code) : undefined;
        const lines = cellLines(cell, def);
        const otDay = otDayKind(cell, def, holidayMap.has(d)); // มาทำงานวันหยุด = เขียวสว่าง ตัวแดง ทั้งช่อง
        const task = def?.working ? ecom?.get(d) : undefined; // งาน ECOM: พื้นฟ้าตัวแดง · OT = พื้นเขียวตัวน้ำเงิน
        const color = task ? ecomColor(otDay) : otDay ? OT_DAY_COLOR[otDay] : { bg: def?.bg ?? "#94a3b8", text: def?.text ?? "#fff" };
        const isChanged = !!changedDays?.has(d);
        const lv = leaveOnDay(leaves, empId, d, cell, def, holidayMap.has(d));
        const lvLabel = lv ? leaveLabels.get(lv.type) : undefined;
        const lvText = lv ? leaveCellText(lv.type, lvLabel, lv.period) : null;
        const lvLen = lvText ? visibleLength(lvText.main) : 0;
        const abs = !lv && !!cell && !isChanged && !!absent?.has(keyOf(empId, d));
        const tip = otDay === "HOL" ? `ทำงานวันหยุดประจำปี${holidayMap.get(d) ? ` (${holidayMap.get(d)})` : ""} · ได้ OT` : otDay === "OFF" ? "ทำงานวันหยุดประจำสัปดาห์ (OFF) · ได้ OT" : def?.noOt ? "วันหยุดที่บริษัทให้พิเศษ · มาทำงานไม่ได้ OT" : undefined;
        // ในช่องโชว์แค่เวลาเข้างาน เวลาเต็มดูได้จากคำอธิบายเมื่อชี้ที่ช่อง และจากรายการกะใต้ตาราง
        const timeTip = lines?.[1] ? `เข้างาน ${lines[0]} · เลิกงาน ${lines[1]}` : undefined;
        return (
          <td key={d} data-r={r} data-c={c} className={`h-[42px] min-w-[44px] border-r border-b border-line/70 p-[2px] ${edgeOf(dates, c)}`}>
            <div
              className={`relative flex h-full w-full flex-col items-center justify-center rounded-[5px] text-[11px] leading-[1.15] font-semibold ${cell || lv ? "" : "text-transparent"} ${isChanged ? "outline-2 -outline-offset-2 outline-ink outline-dashed" : ""}`}
              style={lv ? { background: "#fff", color: "#000", boxShadow: "inset 0 0 0 2px #000" } : abs ? { background: "#000", color: "#fff" } : cell ? { background: color.bg, color: color.text } : undefined}
              title={
                lv
                  ? [`ลา${lvLabel ?? lv.type} (${LEAVE_PERIOD_TEXT[lv.period]})`, lv.cancelling ? "พนักงานขอยกเลิก รออนุมัติ" : "อนุมัติแล้ว", timeTip].filter(Boolean).join(" · ")
                  : abs ? `ขาดงาน: ต้องเข้างาน ${lines?.[0] ?? "-"} น. ไม่ลงเวลาเข้า-ออก และไม่ได้ลา${tip ? ` · ${tip}` : ""}` : [timeTip, tip, task && `หมายเหตุ: ${task}`].filter(Boolean).join(" · ") || undefined
              }
            >
              {lvText ? (
                <>
                  {/* วันลา: พื้นขาว ตัวดำ กรอบดำ · บรรทัดบนบอกเต็มวัน/ครึ่งวัน บรรทัดล่างบอกประเภท */}
                  <span className="text-[10px] leading-[12px] font-semibold whitespace-nowrap">{lvText.top}</span>
                  <span className={`leading-[17px] font-bold whitespace-nowrap ${lvLen <= 3 ? "text-[16px]" : lvLen === 4 ? "text-[12px]" : "text-[10px]"}`}>{lvText.main}</span>
                </>
              ) : abs ? (
                <>
                  {/* ขาดงาน: ช่องดำ ตัวขาวเต็มช่อง + เวลาที่ต้องเข้างานตัวเล็ก */}
                  <span className="text-[17px] leading-[19px] font-bold" aria-label="ขาดงาน">ขาด</span>
                  <span className="num text-[10px] leading-[11px] font-medium">{lines?.[0]}</span>
                </>
              ) : task ? (
                <>
                  <ShiftMarkText code={cell!.shift_code} def={def} small />
                  <span className="text-[9.5px] leading-[11px] font-bold">ECOM</span>
                </>
              ) : cell ? (
                <ShiftMarkText code={cell.shift_code} def={def} />
              ) : (
                "·"
              )}
              {/* มีหมายเหตุ: มุมแดงขวาบนแบบ Excel (ชี้เมาส์เพื่ออ่าน) */}
              {noted?.has(d) && <span aria-label="มีหมายเหตุ" className="pointer-events-none absolute top-0 right-0 h-0 w-0 rounded-tr-[4px] border-t-[12px] border-l-[12px] border-t-[#e11d48] border-l-transparent" />}
            </div>
          </td>
        );
      })}
      <td className="border-b border-l border-line text-center text-[13px] font-semibold">{workDays}</td>
    </>
  );
});

export function ExcelGrid(p: Props) {
  const { groups, collapsed, dates, grid, pending, ecomPending, defs, holidayMap } = p;
  const scroller = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLInputElement>(null);
  const editOpen = useRef(false);
  const clip = useRef<{ tsv: string; cells: (Cell | null)[][] } | null>(null);
  const lastPointer = useRef<string>("mouse");

  // แถวที่มองเห็น (ไม่รวมกลุ่มที่พับ) — ตำแหน่งแถวในตารางใช้ลำดับนี้
  const rows = useMemo(() => groups.flatMap((g) => (collapsed.has(g.position) ? [] : g.emps)), [groups, collapsed]);
  const R = rows.length;
  const C = dates.length;

  // ดูหลายเดือน: แถบชื่อเดือนบนหัวตาราง + เส้นหนาคั่นตรงวันที่ 1 ของเดือนถัดไป
  const months = useMemo(
    () => monthsIn(dates).map((ym) => ({ ym, c0: dates.findIndex((d) => d.startsWith(ym)), n: dates.filter((d) => d.startsWith(ym)).length })),
    [dates],
  );
  const multi = months.length > 1;
  const edge = (c: number) => edgeOf(dates, c);

  const [anchor, setAnchor] = useState<Pos>({ r: 0, c: 0 });
  const [focus, setFocus] = useState<Pos>({ r: 0, c: 0 });
  const [drag, setDrag] = useState<Drag>(null);
  const [editing, setEditing] = useState<{ r: number; c: number; text: string } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  /* หมายเหตุ: กล่องที่ขึ้นตอนชี้เมาส์ · กล่องพิมพ์หมายเหตุ */
  const [hoverNote, setHoverNote] = useState<{ key: string; text: string; who: string; x: number; y: number; left: boolean } | null>(null);
  const [noteEdit, setNoteEdit] = useState<{ emp: Emp; date: string; text: string; had: boolean; x: number; y: number } | null>(null);
  const [noteBusy, setNoteBusy] = useState(false);
  const noteDaysByUser = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const k of p.notes?.keys() ?? []) {
      const [u, d] = k.split("|");
      const list = m.get(u);
      if (list) list.push(d);
      else m.set(u, [d]);
    }
    return new Map([...m].map(([u, ds]) => [u, ds.sort().join(",")]));
  }, [p.notes]);
  const ecomByUser = useMemo(() => {
    const m = new Map<string, [string, string][]>();
    for (const [k, task] of p.ecom ?? []) {
      const [u, d] = k.split("|");
      const list = m.get(u);
      if (list) list.push([d, task]);
      else m.set(u, [[d, task]]);
    }
    return new Map([...m].map(([u, list]) => [u, JSON.stringify(list.sort((a, b) => (a[0] < b[0] ? -1 : 1)))]));
  }, [p.ecom]);
  const [dragGroup, setDragGroup] = useState<string | null>(null);
  const [empDrag, setEmpDrag] = useState<{ group: string; id: string; over: string } | null>(null);
  const sel = useMemo(() => norm(anchor, focus), [anchor, focus]);

  const clamp = useCallback((q: Pos): Pos => ({ r: Math.max(0, Math.min(R - 1, q.r)), c: Math.max(0, Math.min(C - 1, q.c)) }), [R, C]);
  const cellAt = useCallback((r: number, c: number) => grid[rows[r]?.id]?.[dates[c]], [grid, rows, dates]);

  // ช่วงที่เลือกต้องอยู่ในตารางเสมอ (เช่น หลังพับกลุ่ม)
  useEffect(() => {
    if (!R) return;
    if (anchor.r >= R || focus.r >= R) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- จำนวนแถวเปลี่ยนเมื่อพับกลุ่ม
      setAnchor(clamp(anchor));
      setFocus(clamp(focus));
    }
  }, [R, anchor, focus, clamp]);

  // ---------- เปลี่ยนค่าในช่อง ----------
  const commit = useCallback(
    (list: [number, number, Cell | null][]) => {
      // เปลี่ยนเป็นกะทำงานในวันหยุด (OFF แดง / วันหยุดประจำปี) → ติดธง "ทำงานวันหยุด" ให้เอง = ได้ OT
      const changes: Change[] = list
        .filter(([r, c]) => rows[r] && dates[c])
        .map(([r, c, cell]) => ({
          user_id: rows[r].id,
          work_date: dates[c],
          cell: autoHolidayWork(grid[rows[r].id]?.[dates[c]], cell, defs, holidayMap.has(dates[c])),
        }));
      if (changes.length) p.onChanges(changes);
    },
    [rows, dates, p, grid, defs, holidayMap],
  );

  const forRange = (g: Range, f: (r: number, c: number) => Cell | null): [number, number, Cell | null][] => {
    const out: [number, number, Cell | null][] = [];
    for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) out.push([r, c, f(r, c)]);
    return out;
  };

  const clearSel = () => commit(forRange(sel, () => null));
  const fillSel = (code: string) => {
    const d = defs.get(code);
    commit(forRange(sel, () => ({ shift_code: code, holiday_work: null, is_volunteer: false })));
    if (d) p.onMessage("success", `ใส่ ${d.working ? `${d.label}` : d.label} แล้ว ${size(sel).h * size(sel).w} ช่อง`);
  };

  const copyMatrix = () => {
    const cells: (Cell | null)[][] = [];
    const text: string[][] = [];
    for (let r = sel.r0; r <= sel.r1; r++) {
      const cr: (Cell | null)[] = [];
      const tr: string[] = [];
      for (let c = sel.c0; c <= sel.c1; c++) {
        const cell = cellAt(r, c);
        cr.push(cell ?? null);
        tr.push(cellCopyText(cell, cell ? defs.get(cell.shift_code) : undefined));
      }
      cells.push(cr);
      text.push(tr);
    }
    const tsv = toTsv(text);
    clip.current = { tsv, cells };
    return tsv;
  };

  const pasteText = (text: string) => {
    let data: (Cell | null)[][];
    if (clip.current && text.replace(/\r\n?/g, "\n").trim() === clip.current.tsv.replace(/\r\n?/g, "\n").trim()) {
      data = clip.current.cells;
    } else {
      const errors: string[] = [];
      data = fromTsv(text).map((row) =>
        row.map((t) => {
          const res = parseCellText(t, p.activeDefs);
          if (!res.ok) {
            errors.push(res.error);
            return undefined as unknown as Cell | null;
          }
          return res.cell;
        }),
      );
      if (errors.length) p.onMessage("warning", `${errors[0]}${errors.length > 1 ? ` (และอีก ${errors.length - 1} ช่อง)` : ""} · ช่องที่อ่านไม่ได้ถูกข้าม`);
    }
    const plan = pastePlan(data, sel, R, C).filter(([, , v]) => v !== undefined);
    commit(plan);
    if (plan.length) {
      const last = plan[plan.length - 1];
      setFocus({ r: Math.max(sel.r1, last[0]), c: Math.max(sel.c1, last[1]) });
    }
  };

  // ---------- เมาส์ ----------
  // หาช่องจากองค์ประกอบใต้เมาส์ (ไม่โดนคอลัมน์ชื่อที่ติดซ้ายบังจุดคำนวณ)
  const posFromEvent = (e: { target: EventTarget | null; clientX: number; clientY: number }): Pos | null => {
    const t = e.target instanceof Element ? e.target : null;
    const el = (t?.closest("[data-r]") ?? document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-r]")) as HTMLElement | null;
    if (!el) return null;
    return { r: Number(el.dataset.r), c: Number(el.dataset.c) };
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const q = posFromEvent(e);
      // เลื่อนจออัตโนมัติเมื่อลากชิดขอบ
      const s = scroller.current;
      if (s) {
        const b = s.getBoundingClientRect();
        if (e.clientX > b.right - 30) s.scrollLeft += 18;
        else if (e.clientX < b.left + 190) s.scrollLeft -= 18;
        if (e.clientY > b.bottom - 30) s.scrollTop += 18;
        else if (e.clientY < b.top + 50) s.scrollTop -= 18;
      }
      if (!q) return;
      if (drag.kind === "select") setFocus(q);
      else if (drag.kind === "fill") setDrag({ ...drag, to: q });
      else setDrag({ ...drag, to: q, copy: e.ctrlKey || e.metaKey });
    };
    const up = () => {
      if (drag.kind === "fill") {
        const { area, from } = fillPlan(sel, drag.to);
        if (area) {
          commit(forRange(area, (r, c) => {
            const f = from(r, c);
            return cellAt(f.r, f.c) ?? null;
          }));
          setAnchor({ r: Math.min(sel.r0, area.r0), c: Math.min(sel.c0, area.c0) });
          setFocus({ r: Math.max(sel.r1, area.r1), c: Math.max(sel.c1, area.c1) });
        }
      } else if (drag.kind === "move") {
        const t = moveTarget(sel, drag.to.r - drag.grab.r, drag.to.c - drag.grab.c, R, C);
        if (t.r0 !== sel.r0 || t.c0 !== sel.c0) {
          const list: [number, number, Cell | null][] = [];
          if (!drag.copy) for (let r = sel.r0; r <= sel.r1; r++) for (let c = sel.c0; c <= sel.c1; c++) if (!inRange(t, r, c)) list.push([r, c, null]);
          list.push(...forRange(t, (r, c) => cellAt(sel.r0 + (r - t.r0), sel.c0 + (c - t.c0)) ?? null));
          commit(list);
          setAnchor({ r: t.r0, c: t.c0 });
          setFocus({ r: t.r1, c: t.c1 });
        }
      } else if (drag.kind === "select" && p.onEcom) {
        // โหมดมอบหมาย ECOM: คลิกหรือลากคลุมหลายช่อง
        p.onEcom(cellsIn(sel));
      } else if (drag.kind === "select" && p.brush) {
        // เลือกกะไว้ (โหมดทาสี) + ลากคลุม = ใส่กะทั้งช่วง
        const b = p.brush;
        commit(forRange(sel, () => (b.code ? { shift_code: b.code, holiday_work: defs.get(b.code)?.working ? b.holiday_work : null, is_volunteer: false } : null)));
      }
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ใช้ค่าล่าสุดของ sel/commit ตอนปล่อยเมาส์
  }, [drag, sel]);

  function cellsIn(s: { r0: number; r1: number; c0: number; c1: number }) {
    const list: { emp: Emp; date: string }[] = [];
    for (let r = s.r0; r <= s.r1; r++) for (let c = s.c0; c <= s.c1; c++) if (rows[r] && dates[c]) list.push({ emp: rows[r], date: dates[c] });
    return list;
  }

  function onCellPointerDown(e: React.PointerEvent) {
    lastPointer.current = e.pointerType;
    const q = posFromEvent(e);
    if (!q || e.button === 2) return;
    if (e.pointerType === "touch") return; // จอสัมผัส: ใช้การแตะ (click)
    e.preventDefault();
    setMenu(null);
    if (editing) finishEdit(true);
    scroller.current?.focus({ preventScroll: true });
    if (e.shiftKey) setFocus(q);
    else {
      setAnchor(q);
      setFocus(q);
    }
    setDrag({ kind: "select" });
  }

  function onCellClick(e: React.MouseEvent) {
    if (lastPointer.current !== "touch") return;
    const q = posFromEvent(e);
    if (!q) return;
    setAnchor(q);
    setFocus(q);
    if (p.onEcom) p.onEcom([{ emp: rows[q.r], date: dates[q.c] }]);
    else if (p.brush) {
      const b = p.brush;
      commit([[q.r, q.c, b.code ? { shift_code: b.code, holiday_work: defs.get(b.code)?.working ? b.holiday_work : null, is_volunteer: false } : null]]);
    } else p.onOpenCell(rows[q.r], dates[q.c]);
  }

  function onCellDoubleClick(e: React.MouseEvent) {
    const q = posFromEvent(e);
    if (q && !p.onEcom) p.onOpenCell(rows[q.r], dates[q.c]);
  }

  function onContext(e: React.MouseEvent) {
    const q = posFromEvent(e);
    if (!q) return;
    e.preventDefault();
    if (!inRange(sel, q.r, q.c)) {
      setAnchor(q);
      setFocus(q);
    }
    setMenu({ x: Math.min(e.clientX, window.innerWidth - 240), y: Math.min(e.clientY, window.innerHeight - 360) });
  }

  // ---------- คีย์บอร์ด ----------
  function startEdit(text?: string) {
    const cell = cellAt(focus.r, focus.c);
    editOpen.current = true;
    setEditing({ r: focus.r, c: focus.c, text: text ?? cellCopyText(cell, cell ? defs.get(cell.shift_code) : undefined) });
  }

  function finishEdit(save: boolean, move?: "down" | "right" | "left") {
    // กันจบซ้ำ: ตอนย้ายเคอร์เซอร์กลับตาราง ช่องพิมพ์จะ blur อีกครั้ง ถ้าไม่กันไว้ Esc จะกลายเป็นบันทึก
    if (!editing || !editOpen.current) return;
    editOpen.current = false;
    const ed = editing;
    setEditing(null);
    if (save) {
      const res = parseCellText(ed.text, p.activeDefs);
      if (!res.ok) p.onMessage("error", res.error);
      else commit([[ed.r, ed.c, res.cell]]);
    }
    if (move) {
      const q = clamp({ r: ed.r + (move === "down" ? 1 : 0), c: ed.c + (move === "right" ? 1 : move === "left" ? -1 : 0) });
      setAnchor(q);
      setFocus(q);
    }
    scroller.current?.focus({ preventScroll: true });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (editing || !R) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    const go = (dr: number, dc: number) => {
      e.preventDefault();
      const q = clamp({ r: focus.r + dr, c: focus.c + dc });
      setFocus(q);
      if (!e.shiftKey) setAnchor(q);
    };
    if (k === "ArrowDown") return go(1, 0);
    if (k === "ArrowUp") return go(-1, 0);
    if (k === "ArrowRight") return go(0, 1);
    if (k === "ArrowLeft") return go(0, -1);
    if (k === "Tab") return go(0, e.shiftKey ? -1 : 1);
    if (k === "Enter") {
      e.preventDefault();
      return go(e.shiftKey ? -1 : 1, 0);
    }
    if (k === "Delete" || k === "Backspace") {
      e.preventDefault();
      return clearSel();
    }
    if (k === "Escape") {
      setMenu(null);
      return setAnchor(focus);
    }
    if (k === "F2" && e.shiftKey) {
      e.preventDefault();
      return openNote(focus.r, focus.c);
    }
    if (k === "F2") {
      e.preventDefault();
      return startEdit();
    }
    if (ctrl && (k === "z" || k === "Z")) {
      e.preventDefault();
      return e.shiftKey ? p.onRedo() : p.onUndo();
    }
    if (ctrl && (k === "y" || k === "Y")) {
      e.preventDefault();
      return p.onRedo();
    }
    if (ctrl && (k === "a" || k === "A")) {
      e.preventDefault();
      setAnchor({ r: 0, c: 0 });
      return setFocus({ r: R - 1, c: C - 1 });
    }
    if (!ctrl && !e.altKey && k.length === 1) {
      e.preventDefault();
      startEdit(k);
    }
  }

  // คัดลอก/ตัด/วาง ผ่านคลิปบอร์ดของระบบ (ใช้กับ Excel ได้)
  function onCopy(e: React.ClipboardEvent) {
    if (editing) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", copyMatrix());
    p.onMessage("success", `คัดลอก ${size(sel).h * size(sel).w} ช่องแล้ว กด Ctrl+V เพื่อวาง (วางใน Excel ได้)`);
  }
  function onCut(e: React.ClipboardEvent) {
    if (editing) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", copyMatrix());
    clearSel();
  }
  function onPaste(e: React.ClipboardEvent) {
    if (editing) return;
    e.preventDefault();
    pasteText(e.clipboardData.getData("text/plain"));
  }

  async function menuCopy(cut: boolean) {
    const tsv = copyMatrix();
    try {
      await navigator.clipboard.writeText(tsv);
    } catch {}
    if (cut) clearSel();
    setMenu(null);
  }
  async function menuPaste() {
    setMenu(null);
    try {
      pasteText(await navigator.clipboard.readText());
    } catch {
      if (clip.current) pasteText(clip.current.tsv);
      else p.onMessage("warning", "เบราว์เซอร์ไม่ให้อ่านคลิปบอร์ด กด Ctrl+V แทน");
    }
  }

  /* ---------- หมายเหตุรายช่อง ---------- */
  function noteBox(r: number, c: number) {
    const el = wrap.current?.querySelector(`[data-r="${r}"][data-c="${c}"]`) as HTMLElement | null;
    const b = el?.getBoundingClientRect();
    const W = 288, H = 230;
    const x = b ? (b.right + 8 + W > document.documentElement.clientWidth ? Math.max(8, b.left - W - 8) : b.right + 8) : 40;
    const y = b ? Math.max(8, Math.min(b.top, window.innerHeight - H - 8)) : 80;
    return { x, y };
  }
  function openNote(r: number, c: number) {
    const emp = rows[r], date = dates[c];
    if (!emp || !date || !p.onNote) return;
    setMenu(null);
    setHoverNote(null);
    const had = p.notes?.get(keyOf(emp.id, date)) ?? "";
    setNoteEdit({ emp, date, text: had, had: !!had, ...noteBox(r, c) });
  }
  async function saveNote(text: string) {
    if (!noteEdit || !p.onNote) return;
    setNoteBusy(true);
    const ok = await p.onNote(noteEdit.emp, noteEdit.date, text);
    setNoteBusy(false);
    if (ok) {
      setNoteEdit(null);
      scroller.current?.focus({ preventScroll: true });
    }
  }
  /* ชี้เมาส์ที่ช่องที่มีหมายเหตุ → กล่องข้อความสีเหลืองข้างช่อง (แบบ Excel) */
  function onCellHover(e: React.MouseEvent) {
    if (drag || noteEdit || (!p.notes?.size && !p.ecom?.size)) return;
    const td = (e.target as Element).closest("td[data-r]") as HTMLElement | null;
    const r = Number(td?.dataset.r), c = Number(td?.dataset.c);
    const emp = td ? rows[r] : undefined;
    const date = td ? dates[c] : undefined;
    const key = emp && date ? keyOf(emp.id, date) : "";
    const task = emp && date && defs.get(grid[emp.id]?.[date]?.shift_code ?? "")?.working ? p.ecom?.get(key) : undefined;
    const text = key ? [task, p.notes?.get(key)].filter(Boolean).join("\n") : undefined;
    if (!text || !emp || !date || !td) {
      if (hoverNote) setHoverNote(null);
      return;
    }
    if (hoverNote?.key === key) return;
    const b = td.getBoundingClientRect();
    const left = b.right + 260 > document.documentElement.clientWidth;
    setHoverNote({ key, text, who: `${empName(emp)} · ${Number(date.slice(8))} ${thaiMonthShort(date.slice(0, 7))}`, x: left ? b.left - 6 : b.right + 6, y: b.top, left });
  }

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);

  // ช่องที่เลือกอยู่ต้องมองเห็นเสมอ
  useEffect(() => {
    const el = wrap.current?.querySelector(`[data-r="${focus.r}"][data-c="${focus.c}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [focus]);

  // เปิดแบบหลายเดือน: เลื่อนให้รอยต่อเดือนอยู่กลางจอ เห็นปลายเดือนนี้กับต้นเดือนหน้าพร้อมกัน
  const seam = months[1]?.c0;
  const firstDay = dates[0];
  useEffect(() => {
    const s = scroller.current;
    const th = seam === undefined ? null : s?.querySelector<HTMLElement>(`th[data-head="${seam}"]`);
    const name = s?.querySelector<HTMLElement>("th[data-corner]");
    if (!s || !th || !name) return;
    const x = th.getBoundingClientRect().left - s.getBoundingClientRect().left + s.scrollLeft;
    s.scrollLeft = Math.max(0, x - name.offsetWidth - (s.clientWidth - name.offsetWidth) / 2);
  }, [seam, firstDay]);

  // ---------- กรอบที่เลือก (วาดทับตาราง) ----------
  const [boxes, setBoxes] = useState<{ sel?: Rect; ghost?: Rect; cell?: Rect }>({});

  // ช่องพิมพ์โผล่หลังรู้ตำแหน่งช่องแล้ว (boxes.cell) จึงต้องรอจังหวะนั้นก่อนย้ายเคอร์เซอร์เข้าไป ไว้ท้ายข้อความ
  const editorShown = !!editing && !!boxes.cell;
  useEffect(() => {
    const el = editor.current;
    if (!editorShown || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editorShown]);

  const rectOf = useCallback((g: Range): Rect | undefined => {
    const w = wrap.current;
    const a = w?.querySelector(`[data-r="${g.r0}"][data-c="${g.c0}"]`) as HTMLElement | null;
    const b = w?.querySelector(`[data-r="${g.r1}"][data-c="${g.c1}"]`) as HTMLElement | null;
    if (!w || !a || !b) return undefined;
    const base = w.getBoundingClientRect();
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return { left: ra.left - base.left, top: ra.top - base.top, width: rb.right - ra.left, height: rb.bottom - ra.top };
  }, []);

  useLayoutEffect(() => {
    if (!R) return;
    let ghost: Rect | undefined;
    if (drag?.kind === "fill") {
      const { area } = fillPlan(sel, drag.to);
      ghost = area ? rectOf(area) : undefined;
    } else if (drag?.kind === "move") {
      ghost = rectOf(moveTarget(sel, drag.to.r - drag.grab.r, drag.to.c - drag.grab.c, R, C));
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ตำแหน่งกรอบอ่านจากตารางที่วาดแล้ว
    setBoxes({ sel: rectOf(sel), ghost, cell: editing ? rectOf({ r0: editing.r, c0: editing.c, r1: editing.r, c1: editing.c }) : undefined });
  }, [sel, drag, editing, rectOf, R, C, rows, grid]);

  // ---------- หัวกลุ่ม: ลากเรียงลำดับ ----------
  const order = groups.map((g) => g.position);
  const moveGroup = (from: string, to: string) => {
    if (from === to) return;
    const list = order.filter((x) => x !== from);
    list.splice(list.indexOf(to), 0, from);
    p.onReorder(list);
  };
  const shiftGroup = (pos: string, d: -1 | 1) => {
    const i = order.indexOf(pos);
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const list = [...order];
    [list[i], list[j]] = [list[j], list[i]];
    p.onReorder(list);
  };

  // ---------- รายชื่อในกลุ่ม: ลากจุด ⋮⋮ ขึ้น/ลง (pointer events จึงใช้ได้ทั้งเมาส์และจอสัมผัส) ----------
  const groupIds = (pos: string) => groups.find((g) => g.position === pos)?.emps.map((e) => e.id) ?? [];
  const dropEmp = (group: string, id: string, over: string) => {
    const ids = groupIds(group);
    const next = moveItem(ids, id, over);
    if (next !== ids) p.onReorderEmps?.(group, next);
  };
  const empHandle = (g: Group, e: Emp) => (
    <span
      role="button"
      tabIndex={0}
      className="-ml-1 flex w-6 shrink-0 cursor-grab touch-none items-center justify-center self-stretch rounded text-[15px] font-bold text-ink/45 select-none hover:bg-sky active:cursor-grabbing"
      title="ลากขึ้น/ลงเพื่อเรียงลำดับ (หรือกดปุ่มลูกศรขึ้น/ลง)"
      aria-label={`เลื่อนลำดับ ${empName(e)} (ลูกศรขึ้น/ลง)`}
      onPointerDown={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.currentTarget.setPointerCapture(ev.pointerId);
        setEmpDrag({ group: g.position, id: e.id, over: e.id });
      }}
      onPointerMove={(ev) => {
        if (!empDrag) return;
        // เลื่อนจออัตโนมัติเมื่อลากใกล้ขอบบน/ล่าง
        if (ev.clientY < 90) window.scrollBy(0, -12);
        else if (ev.clientY > window.innerHeight - 90) window.scrollBy(0, 12);
        const row = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("tr[data-emp]");
        if (row && row.dataset.group === empDrag.group && row.dataset.emp !== empDrag.over) setEmpDrag({ ...empDrag, over: row.dataset.emp! });
      }}
      onPointerUp={() => {
        if (empDrag) dropEmp(empDrag.group, empDrag.id, empDrag.over);
        setEmpDrag(null);
      }}
      onPointerCancel={() => setEmpDrag(null)}
      onKeyDown={(ev) => {
        if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
        ev.preventDefault();
        ev.stopPropagation();
        const ids = groupIds(g.position);
        const over = ids[ids.indexOf(e.id) + (ev.key === "ArrowUp" ? -1 : 1)];
        if (over) dropEmp(g.position, e.id, over);
      }}
    >
      ⋮⋮
    </span>
  );

  // ---------- ตัวตาราง (ไม่ขึ้นกับการเลือก จึงไม่วาดใหม่ตอนลากเมาส์) ----------
  // จำนวนคนทำงานต่อวัน แยกกลุ่มและรวม: คำนวณครั้งเดียวเมื่อข้อมูลเปลี่ยน (ไม่คิดใหม่ตอนเลือกช่อง)
  const counts = useMemo(() => {
    const byGroup = new Map<string, number[]>();
    const total = dates.map(() => 0);
    for (const g of groups) {
      const line = dates.map(() => 0);
      for (const e of g.emps) {
        const row = grid[e.id] ?? EMPTY_ROW;
        dates.forEach((d, c) => {
          if (worksOn(e.id, d, row[d], defs, holidayMap, p.leaves)) {
            line[c]++;
            total[c]++;
          }
        });
      }
      byGroup.set(g.position, line);
    }
    return { byGroup, total };
  }, [groups, dates, grid, defs, holidayMap, p.leaves]);

  // วันที่แก้ค้างของแต่ละคน: เทียบเป็นข้อความ แถวที่ไม่ถูกแก้จะไม่ถูกวาดใหม่
  const changedByUser = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const k of new Set([...Object.keys(pending), ...Object.keys(ecomPending ?? {})])) {
      const at = k.indexOf("|");
      const u = k.slice(0, at);
      if (!m.has(u)) m.set(u, []);
      m.get(u)!.push(k.slice(at + 1));
    }
    return new Map([...m].map(([u, list]) => [u, list.sort().join(",")]));
  }, [pending, ecomPending]);

  const body = useMemo(() => {
    let r = -1;
    const out: ReactNode[] = [];
    for (const g of groups) {
      const closed = collapsed.has(g.position);
      out.push(
        <tr key={`g-${g.position}`} className={dragGroup && dragGroup !== g.position ? "[&>th]:bg-sky" : ""}>
          <th
            scope="rowgroup"
            className="sticky left-0 z-10 border-y border-r border-line bg-[#eef2fa] px-1.5 py-1 text-left"
            draggable
            onDragStart={(e) => {
              setDragGroup(g.position);
              e.dataTransfer.setData("text/x-group", g.position);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => setDragGroup(null)}
            onDragOver={(e) => e.dataTransfer.types.includes("text/x-group") && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const from = e.dataTransfer.getData("text/x-group");
              if (from) moveGroup(from, g.position);
              setDragGroup(null);
            }}
          >
            <span className="flex items-center gap-1">
              <span className="cursor-grab px-0.5 text-muted select-none active:cursor-grabbing" title="ลากเพื่อเรียงลำดับกลุ่ม" aria-hidden="true">⋮⋮</span>
              <button type="button" onClick={() => p.onToggle(g.position)} className="flex min-w-0 flex-1 items-center gap-1 rounded text-left" aria-expanded={!closed}>
                <span className={`inline-block text-[10px] text-muted transition ${closed ? "" : "rotate-90"}`} aria-hidden="true">▶</span>
                <span className="truncate text-[13px] font-bold text-brand">{g.position || noGroup}</span>
                <span className="text-[12px] font-semibold text-muted">({g.emps.length})</span>
              </button>
              <button type="button" className="rounded px-0.5 text-[11px] text-muted hover:bg-white" onClick={() => shiftGroup(g.position, -1)} aria-label={`เลื่อนกลุ่ม ${g.position} ขึ้น`}>▲</button>
              <button type="button" className="rounded px-0.5 text-[11px] text-muted hover:bg-white" onClick={() => shiftGroup(g.position, 1)} aria-label={`เลื่อนกลุ่ม ${g.position} ลง`}>▼</button>
            </span>
          </th>
          {dates.map((d, c) => (
            <td key={d} className={`border-y border-line bg-[#eef2fa] text-center text-[11px] font-semibold text-muted ${edge(c)}`} title="คนทำงานในกลุ่มนี้">
              {counts.byGroup.get(g.position)?.[c] || ""}
            </td>
          ))}
          <td className="border-y border-l border-line bg-[#eef2fa]" />
        </tr>,
      );
      if (closed) continue;
      const ids = g.emps.map((e) => e.id);
      for (const e of g.emps) {
        r++;
        // เส้นบอกตำแหน่งที่จะวาง: ลากลง = ใต้แถว · ลากขึ้น = เหนือแถว
        const isOver = empDrag && empDrag.group === g.position && empDrag.over === e.id && empDrag.over !== empDrag.id;
        const dropLine = isOver
          ? ids.indexOf(empDrag.id) < ids.indexOf(e.id)
            ? "[&>*]:shadow-[inset_0_-3px_0_var(--color-brand)]"
            : "[&>*]:shadow-[inset_0_3px_0_var(--color-brand)]"
          : "";
        out.push(
          <tr key={e.id} data-emp={e.id} data-group={g.position} className={`${dropLine} ${empDrag?.id === e.id ? "opacity-50" : ""}`}>
            <th scope="row" className={`sticky left-0 z-10 max-w-36 border-b border-r border-line bg-white py-0.5 text-left font-normal sm:max-w-48 ${p.onReorderEmps ? "pr-2 pl-1" : "px-2"}`}>
              <span className="flex items-stretch gap-1">
              {p.onReorderEmps && empHandle(g, e)}
              <button
                type="button"
                className="block min-w-0 flex-1 text-left"
                onClick={() => {
                  const rr = rows.indexOf(e);
                  setAnchor({ r: rr, c: 0 });
                  setFocus({ r: rr, c: C - 1 });
                  scroller.current?.focus({ preventScroll: true });
                }}
                title="คลิกเพื่อเลือกทั้งแถว"
              >
                <span className="block truncate text-[13px] font-semibold">{empName(e)}</span>
                <span className="block truncate text-[11px] text-muted">
                  {e.employee_code}
                  {e.status === "resigned" ? " · ลาออก" : ""}
                </span>
              </button>
              </span>
            </th>
            <DayCells
              empId={e.id}
              r={r}
              dates={dates}
              row={grid[e.id] ?? EMPTY_ROW}
              changed={changedByUser.get(e.id) ?? ""}
              defs={defs}
              holidayMap={holidayMap}
              absent={p.absent}
              leaves={p.leaves}
              leaveLabels={p.leaveLabels}
              noteDays={noteDaysByUser.get(e.id) ?? ""}
              ecomDays={ecomByUser.get(e.id) ?? ""}
            />
          </tr>,
        );
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- วาดใหม่เมื่อข้อมูล/กลุ่มเปลี่ยนเท่านั้น
  }, [groups, collapsed, grid, changedByUser, counts, defs, dates, rows, dragGroup, empDrag, p.onReorderEmps, holidayMap, p.absent, p.leaves, p.leaveLabels, noteDaysByUser, ecomByUser]);

  const allEmps = useMemo(() => groups.flatMap((g) => g.emps), [groups]);
  const S = boxes.sel;
  const cornerHead = (
    <th data-corner rowSpan={multi ? 2 : 1} className="sticky top-0 left-0 z-30 min-w-36 border-r border-b border-line bg-white px-2 py-1.5 text-left font-semibold sm:min-w-48">
      พนักงาน ({allEmps.length})
    </th>
  );
  const totalHead = (
    <th rowSpan={multi ? 2 : 1} className="sticky top-0 z-20 min-w-14 border-b border-l border-line bg-white px-1 text-center text-[12px] font-semibold" title={multi ? "จำนวนวันทำงานรวมทุกวันที่แสดงอยู่" : undefined}>
      {multi ? "รวมช่วงนี้" : "วันทำงาน"}
    </th>
  );

  return (
    <div
      ref={scroller}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onCopy={onCopy}
      onCut={onCut}
      onPaste={onPaste}
      className="relative max-h-[72vh] overflow-auto rounded-[20px] bg-white ring-1 ring-line outline-none select-none focus-visible:ring-2 focus-visible:ring-brand"
      aria-label="ตารางกะ (ใช้แป้นลูกศร พิมพ์เวลา Ctrl+C Ctrl+V ได้เหมือน Excel)"
    >
      <div ref={wrap} className="relative inline-block min-w-full align-top">
        <table className="border-separate border-spacing-0 text-[13px]" onPointerDown={onCellPointerDown} onClick={onCellClick} onDoubleClick={onCellDoubleClick} onContextMenu={onContext} onMouseOver={onCellHover} onMouseLeave={() => setHoverNote(null)}>
          <thead>
            {multi && (
              <tr>
                {cornerHead}
                {months.map((m, i) => (
                  <th key={m.ym} colSpan={m.n} className={`sticky top-0 z-20 h-[26px] border-b border-line text-left text-white ${i % 2 ? "bg-ink" : "bg-brand"} ${edge(m.c0)}`}>
                    {/* ชื่อเดือนเลื่อนตามจอ จึงเห็นเสมอว่ากำลังดูเดือนไหน */}
                    <span className="sticky left-[calc(9rem+8px)] inline-block px-2 text-[13px] font-bold whitespace-nowrap sm:left-[calc(12rem+8px)]">
                      <span className="sm:hidden">{thaiMonthShort(m.ym)} {Number(m.ym.slice(0, 4)) + 543}</span>
                      <span className="hidden sm:inline">{thaiMonthLabel(m.ym)}</span>
                    </span>
                  </th>
                ))}
                {totalHead}
              </tr>
            )}
            <tr>
              {!multi && cornerHead}
              {dates.map((d, c) => {
                const wd = weekday(d);
                const hol = holidayMap.get(d);
                const on = c >= sel.c0 && c <= sel.c1;
                return (
                  <th
                    key={d}
                    data-head={c}
                    title={hol ?? "คลิกเพื่อเลือกทั้งวัน"}
                    onClick={() => {
                      if (!R) return;
                      setAnchor({ r: 0, c });
                      setFocus({ r: R - 1, c });
                      scroller.current?.focus({ preventScroll: true });
                    }}
                    className={`sticky ${multi ? "top-[26px]" : "top-0"} z-20 cursor-pointer border-b border-line px-0.5 py-1 text-center font-semibold ${edge(c)} ${on ? "!bg-sky text-brand" : ""} ${hol ? "bg-[#7c3aed] text-white" : wd === 0 || wd === 6 ? "bg-[#eef2fa]" : "bg-white"}`}
                  >
                    <span className="block text-[14px] leading-tight">{Number(d.slice(8))}</span>
                    <span className="block text-[11px] font-normal">{hol ? "วันหยุด" : THAI_DAYS_SHORT[wd]}</span>
                  </th>
                );
              })}
              {!multi && totalHead}
            </tr>
          </thead>
          <tbody>{body}</tbody>
          <tfoot>
            <tr>
              <th className="sticky bottom-0 left-0 z-30 border-t border-r border-line bg-[#f6f8fc] px-2 py-1.5 text-left text-[12px] font-semibold">คนทำงาน/วัน</th>
              {dates.map((d, c) => (
                <td key={d} className={`sticky bottom-0 z-20 border-t border-line bg-[#f6f8fc] text-center font-bold text-brand ${edge(c)}`}>{counts.total[c]}</td>
              ))}
              <td className="sticky bottom-0 z-20 border-t border-l border-line bg-[#f6f8fc]" />
            </tr>
          </tfoot>
        </table>

        {/* กรอบที่เลือก: ขอบลากย้าย + จุดมุมลากเติม */}
        {S && R > 0 && (
          <div className="pointer-events-none absolute z-[5] rounded-[3px] border-2 border-brand bg-brand/10" style={S}>
            {(["top", "bottom", "left", "right"] as const).map((side) => (
              <span
                key={side}
                className="pointer-events-auto absolute cursor-move"
                style={
                  side === "top" ? { left: 0, right: 0, top: -5, height: 7 }
                  : side === "bottom" ? { left: 0, right: 10, bottom: -5, height: 7 }
                  : side === "left" ? { top: 0, bottom: 0, left: -5, width: 7 }
                  : { top: 0, bottom: 10, right: -5, width: 7 }
                }
                title="ลากเพื่อย้าย (กด Ctrl ค้าง = คัดลอก)"
                onPointerDown={(e) => {
                  if (e.pointerType === "touch") return;
                  e.preventDefault();
                  e.stopPropagation();
                  const grab = posFromEvent(e) ?? { r: sel.r0, c: sel.c0 };
                  setDrag({ kind: "move", grab: clamp(grab), to: clamp(grab), copy: e.ctrlKey || e.metaKey });
                }}
              />
            ))}
            <span
              className="pointer-events-auto absolute -right-[5px] -bottom-[5px] h-[10px] w-[10px] cursor-crosshair border-2 border-white bg-brand"
              title="ลากเพื่อเติม (ซ้ำรูปแบบ)"
              onPointerDown={(e) => {
                if (e.pointerType === "touch") return;
                e.preventDefault();
                e.stopPropagation();
                setDrag({ kind: "fill", to: { r: sel.r1, c: sel.c1 } });
              }}
            />
          </div>
        )}
        {boxes.ghost && (
          <div className={`pointer-events-none absolute z-[6] rounded-[3px] border-2 border-dashed ${drag?.kind === "move" ? "border-ink bg-ink/5" : "border-brand"}`} style={boxes.ghost} />
        )}

        {/* ช่องพิมพ์แก้ */}
        {editing && boxes.cell && (
          <input
            ref={editor}
            list="shift-input-options"
            value={editing.text}
            onChange={(e) => setEditing({ ...editing, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                finishEdit(true, "down");
              } else if (e.key === "Tab") {
                e.preventDefault();
                finishEdit(true, e.shiftKey ? "left" : "right");
              } else if (e.key === "Escape") {
                e.preventDefault();
                finishEdit(false);
              }
            }}
            onBlur={() => finishEdit(true)}
            className="absolute z-[8] rounded-[4px] border-2 border-brand bg-white px-1 text-[13px] font-semibold text-ink shadow-lg outline-none"
            style={{ left: boxes.cell.left - 2, top: boxes.cell.top - 2, width: Math.max(150, boxes.cell.width + 4), height: boxes.cell.height + 4 }}
            aria-label="พิมพ์เวลาเข้างาน เช่น 8 หรือ 20 หรือรหัสกะ แล้วกด Enter"
          />
        )}
        <datalist id="shift-input-options">
          {p.activeDefs.map((d) => (
            <option key={d.code} value={cellCopyText({ shift_code: d.code, holiday_work: null, is_volunteer: false }, d)}>
              {d.code}
            </option>
          ))}
        </datalist>
      </div>

      {/* เมนูคลิกขวา */}
      {menu && (
        <div
          className="fixed z-50 w-56 overflow-hidden rounded-2xl bg-white py-1 text-[14px] shadow-[0_10px_30px_rgba(17,28,65,0.22)] ring-1 ring-line"
          style={{ left: menu.x, top: menu.y }}
          onPointerDown={(e) => e.stopPropagation()}
          role="menu"
        >
          <MenuItem onClick={() => menuCopy(false)} keys="Ctrl+C">คัดลอก</MenuItem>
          <MenuItem onClick={() => menuCopy(true)} keys="Ctrl+X">ตัด</MenuItem>
          <MenuItem onClick={menuPaste} keys="Ctrl+V">วาง</MenuItem>
          <MenuItem
            onClick={() => {
              clearSel();
              setMenu(null);
            }}
            keys="Delete"
          >
            ลบกะ
          </MenuItem>
          {sel.r0 === sel.r1 && sel.c0 === sel.c1 && (
            <MenuItem
              onClick={() => {
                setMenu(null);
                p.onOpenCell(rows[sel.r0], dates[sel.c0]);
              }}
            >
              เลือกจากรายการ / ทำงานวันหยุด
            </MenuItem>
          )}
          {sel.r0 === sel.r1 && sel.c0 === sel.c1 && p.onNote && rows[sel.r0] && dates[sel.c0] && (
            <>
              <MenuItem onClick={() => openNote(sel.r0, sel.c0)} keys="Shift+F2">
                📝 {p.notes?.get(keyOf(rows[sel.r0].id, dates[sel.c0])) ? "แก้หมายเหตุ" : "เพิ่มหมายเหตุ"}
              </MenuItem>
              {!!p.notes?.get(keyOf(rows[sel.r0].id, dates[sel.c0])) && (
                <MenuItem
                  onClick={() => {
                    setMenu(null);
                    void p.onNote?.(rows[sel.r0], dates[sel.c0], "");
                  }}
                >
                  <span className="text-bad">ลบหมายเหตุ</span>
                </MenuItem>
              )}
            </>
          )}
          <p className="mt-1 border-t border-line px-3 pt-1.5 pb-1 text-[12px] font-semibold text-muted">ใส่กะในช่องที่เลือก</p>
          <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto px-2 pb-2">
            {p.activeDefs.map((d) => (
              <button
                key={d.code}
                type="button"
                className="rounded-md px-1.5 py-0.5 text-[12px] font-semibold"
                style={{ background: d.bg, color: d.text }}
                onClick={() => {
                  fillSel(d.code);
                  setMenu(null);
                }}
                title={d.code}
              >
                {d.working && d.start !== null && d.end !== null ? cellLines({ shift_code: d.code, holiday_work: null, is_volunteer: false }, d)!.join("-") : d.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* หมายเหตุตอนชี้เมาส์ (แบบ Excel) */}
      {hoverNote && !menu && !noteEdit && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 max-w-[16rem] rounded-md border border-[#e0c341] bg-[#fff9c4] px-2.5 py-1.5 text-[13px] leading-snug text-ink shadow-[0_6px_18px_rgba(17,28,65,0.22)]"
          style={{ left: hoverNote.x, top: hoverNote.y, transform: hoverNote.left ? "translateX(-100%)" : undefined }}
        >
          <p className="text-[11px] font-bold text-[#8a6500]">📝 {hoverNote.who}</p>
          <p className="break-words whitespace-pre-wrap">{hoverNote.text}</p>
        </div>
      )}

      {/* กล่องพิมพ์หมายเหตุ · กันแป้นพิมพ์/คัดลอก-วางไม่ให้ไปทำงานกับตาราง */}
      {noteEdit && (
        <div
          role="dialog"
          aria-label={`หมายเหตุ ${empName(noteEdit.emp)} วันที่ ${Number(noteEdit.date.slice(8))}`}
          className="fixed z-50 w-72 rounded-xl border border-[#e0c341] bg-[#fff9c4] p-2.5 shadow-[0_10px_30px_rgba(17,28,65,0.25)]"
          style={{ left: noteEdit.x, top: noteEdit.y }}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              setNoteEdit(null);
              scroller.current?.focus({ preventScroll: true });
            }
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && noteEdit.text.trim()) void saveNote(noteEdit.text);
          }}
          onCopy={(e) => e.stopPropagation()}
          onCut={(e) => e.stopPropagation()}
          onPaste={(e) => e.stopPropagation()}
        >
          <p className="mb-1 text-[13px] font-bold text-[#6b4e00]">📝 หมายเหตุ · {empName(noteEdit.emp)} · {Number(noteEdit.date.slice(8))} {thaiMonthShort(noteEdit.date.slice(0, 7))}</p>
          <textarea
            autoFocus
            maxLength={300}
            value={noteEdit.text}
            onChange={(e) => setNoteEdit({ ...noteEdit, text: e.target.value })}
            placeholder="เช่น ขอสลับกะกับ… / ไปอบรม / รอเอกสาร"
            className="block h-24 w-full resize-none rounded-lg border border-[#e0c341] bg-white px-2 py-1.5 text-[14px] text-ink outline-none focus:ring-2 focus:ring-[#e0c341]"
            aria-label="ข้อความหมายเหตุ"
          />
          <div className="mt-1 flex items-center gap-1.5">
            <span className="text-[11px] text-[#8a6500]">{noteEdit.text.length}/300 · Ctrl+Enter บันทึก</span>
            <span className="flex-1" />
            {noteEdit.had && (
              <button type="button" disabled={noteBusy} onClick={() => void saveNote("")} className="min-h-9 rounded-lg px-2 text-[13px] font-semibold text-bad hover:bg-white/70">ลบ</button>
            )}
            <button
              type="button"
              disabled={noteBusy}
              onClick={() => {
                setNoteEdit(null);
                scroller.current?.focus({ preventScroll: true });
              }}
              className="min-h-9 rounded-lg px-2 text-[13px] font-semibold text-ink hover:bg-white/70"
            >
              ยกเลิก
            </button>
            <button type="button" disabled={noteBusy || !noteEdit.text.trim()} onClick={() => void saveNote(noteEdit.text)} className="min-h-9 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white disabled:opacity-50">
              {noteBusy ? "กำลังบันทึก…" : "บันทึก"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MenuItem({ children, onClick, keys }: { children: ReactNode; onClick: () => void; keys?: string }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-sky">
      <span>{children}</span>
      {keys && <span className="text-[12px] text-muted">{keys}</span>}
    </button>
  );
}

/** แถบช่วยจำปุ่มลัด (จอคอม) */
export function GridHelp() {
  const items: [string, string][] = [
    ["ลากเมาส์ / Shift+คลิก", "เลือกหลายช่อง"],
    ["พิมพ์ 8 หรือ 20 แล้ว Enter", "ใส่กะตามเวลาเข้างาน"],
    ["Ctrl+C / Ctrl+V", "คัดลอก-วาง (กับ Excel ได้)"],
    ["ลากจุดมุมขวาล่าง", "เติมซ้ำรูปแบบ"],
    ["ลากขอบกรอบ", "ย้าย (Ctrl = คัดลอก)"],
    ["Delete", "ลบ"],
    ["Ctrl+Z", "ย้อนกลับ"],
    ["ดับเบิลคลิก / คลิกขวา", "เลือกจากรายการ"],
    ["คลิกขวา → หมายเหตุ / Shift+F2", "ใส่หมายเหตุ (มุมแดง ชี้เพื่ออ่าน)"],
  ];
  return (
    <div className="mt-2 hidden flex-wrap gap-x-4 gap-y-1 px-1 text-[12.5px] text-muted lg:flex">
      <Icon name="tool" size={15} className="mt-0.5" />
      {items.map(([k, v]) => (
        <span key={k}>
          <kbd className="rounded bg-white px-1 font-sans font-semibold text-ink ring-1 ring-line">{k}</kbd> {v}
        </span>
      ))}
    </div>
  );
}
