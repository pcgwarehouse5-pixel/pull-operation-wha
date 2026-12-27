"use client";

// จัดผลัดหมุนเวียนทั้งเดือน (Checker Ecommerce): ไล่คิวหยุดวันอาทิตย์จากตารางจริงย้อนหลัง จัดให้ดูก่อน แล้วใส่ลงตารางเป็น "ยังไม่บันทึก"
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AuthProvider";
import { Alert, Button, Field, Loading, Modal, inputCls } from "../ui";
import { PeoplePicker, ShiftMarkText, type Emp, type Holiday } from "./common";
import { errText, fetchAll, sb } from "@/lib/supabase";
import { THAI_DAYS_SHORT, addMonths, keyOf, monthDates, shiftTimeText, thaiMonthLabel, thaiMonthShort, weekday, type Change, type Grid, type ShiftDef } from "@/lib/shifts";
import {
  LOOKBACK_MONTHS, MAX_PEOPLE, MAX_RUN, MIN_PEOPLE, ROLE_TEXT, afternoonCount, coverGap, isRotating, planRotation, rotationChanges, suggestRoles, sundayQueue, toKinds,
  type Days, type Kind, type RotationCodes, type RotationResult,
} from "@/lib/shift-rotation";

/** ตำแหน่งที่ใช้แพทเทิร์นนี้ได้ */
const ROTATION_POSITIONS = ["Checker Ecommerce"];
export const rotationEmps = (emps: Emp[]) => emps.filter((e) => ROTATION_POSITIONS.includes(e.position ?? ""));

type Role = "sun" | "mid" | "aft";
type Props = {
  wh: string;
  ym: string;
  dates: string[];
  emps: Emp[];
  grid: Grid;
  defs: Map<string, ShiftDef>;
  activeDefs: ShiftDef[];
  holidays: Holiday[];
  leaves: Set<string>;
  published: boolean;
  close: () => void;
  done: (c: Change[], onlyEmpty: boolean, text: string) => void;
};

export function RotationTool(p: Props) {
  const { demo } = useApp();
  const [emps] = useState(() => rotationEmps(p.emps));
  const [past, setPast] = useState<Grid | null>(null);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [roles, setRoles] = useState<Record<string, Role>>({}); // เฉพาะที่ผู้ใช้เปลี่ยนเอง
  const [keep, setKeep] = useState(true);
  const [rest, setRest] = useState(true);
  const byStart = (code: string, from: number, to: number) => p.activeDefs.find((d) => d.code === code)?.code ?? p.activeDefs.find((d) => d.working && d.start !== null && d.start >= from && d.start < to)?.code ?? "";
  const [codes, setCodes] = useState<RotationCodes>(() => ({ D: byStart("STD1", 0, 720), A: byStart("GN_3", 720, 960), N: byStart("GN_5", 960, 1440), R: "OFF", Y: "OFFC", H: "HOL" }));
  const [res, setRes] = useState<RotationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const first = p.dates[0];
  const from = `${addMonths(p.ym, -LOOKBACK_MONTHS)}-01`;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const months = Array.from({ length: LOOKBACK_MONTHS }, (_, i) => addMonths(p.ym, i - LOOKBACK_MONTHS));
        const rows = demo
          ? demo.previewShifts(months.flatMap(monthDates))
          : await fetchAll<{ user_id: string; work_date: string; shift_code: string }>((f, t) =>
              sb().from("shift_schedules").select("user_id, work_date, shift_code").in("user_id", emps.map((e) => e.id)).gte("work_date", from).lt("work_date", first).order("user_id").order("work_date").range(f, t),
            );
        if (!alive) return;
        const g: Grid = {};
        for (const r of rows) (g[r.user_id] ??= {})[r.work_date] = { shift_code: r.shift_code, holiday_work: null, is_volunteer: false };
        const kinds = toKinds(g, emps.map((e) => e.id), p.defs, codes);
        setPast(g);
        setPicked(emps.filter((e) => isRotating(kinds[e.id], first)).map((e) => e.id));
      } catch (e) {
        if (alive) setErr(errText(e));
      }
    })();
    return () => {
      alive = false;
    };
    // โหลดครั้งเดียวตอนเปิดหน้าต่าง
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const people = useMemo(() => emps.filter((e) => picked?.includes(e.id)).map((e) => ({ id: e.id, name: e.nickname || e.first_name_th })), [emps, picked]);
  const history = useMemo(() => toKinds(past ?? {}, people.map((x) => x.id), p.defs, codes), [past, people, p.defs, codes]);
  const current = useMemo(() => toKinds(p.grid, people.map((x) => x.id), p.defs, codes), [p.grid, people, p.defs, codes]);
  // เก็บได้เฉพาะช่องที่กรอกต่อเนื่องจากวันที่ 1
  const kept = useMemo(() => {
    const out: Record<string, Days> = {};
    for (const x of people) {
      out[x.id] = {};
      if (keep)
        for (const d of p.dates) {
          const k = current[x.id][d];
          if (!k) break;
          out[x.id][d] = k;
        }
    }
    return out;
  }, [people, keep, current, p.dates]);
  const inMonth = (g: Record<string, Days>) => people.reduce((s, x) => s + p.dates.filter((d) => g[x.id]?.[d]).length, 0);
  const nKept = inMonth(kept);
  const nOver = inMonth(current) - nKept;

  const queue = useMemo(() => sundayQueue(people, history, kept, first), [people, history, kept, first]);
  const okCount = people.length >= MIN_PEOPLE && people.length <= MAX_PEOPLE;
  const auto = useMemo(() => suggestRoles(queue), [queue]);
  const roleOf = (id: string): Role => roles[id] ?? (auto.sunday.includes(id) ? "sun" : auto.afternoon.includes(id) ? "aft" : "mid");
  const idsOf = (r: Role) => queue.filter((x) => roleOf(x.id) === r).map((x) => x.id);
  const needAft = afternoonCount(people.length);
  const rolesOk = idsOf("sun").length === 2 && idsOf("aft").length === needAft;
  const codesOk = !!codes.D && !!codes.A && !!codes.N && ["OFF", "OFFC", "HOL"].every((c) => p.defs.has(c));
  const holidayDates = p.holidays.map((h) => h.holiday_date);

  function run() {
    setErr("");
    setBusy(true);
    // เว้นให้ปุ่มขึ้น "กำลังจัด..." ก่อนเริ่มคำนวณ
    setTimeout(() => {
      try {
        setRes(planRotation({ people, dates: p.dates, sunday: idsOf("sun"), afternoon: idsOf("aft"), history, kept, leave: p.leaves, holidays: holidayDates, restOnHoliday: rest }));
      } catch (e) {
        setErr(errText(e));
      }
      setBusy(false);
    }, 30);
  }
  const change = (fn: () => void) => {
    fn();
    setRes(null);
    setErr("");
  };

  return (
    <Modal title={`จัดผลัดอัตโนมัติ Checker Ecommerce ${thaiMonthLabel(p.ym)}`} onClose={p.close} wide={!!res}>
      {!past || !picked ? (
        err ? <Alert tone="error">{err}</Alert> : <Loading text="กำลังอ่านตารางเดือนก่อน" />
      ) : res ? (
        <Preview res={res} dates={p.dates} codes={codes} defs={p.defs} holidays={holidayDates} leaves={p.leaves} />
      ) : (
        <div className="space-y-3">
          {p.published && <Alert tone="warning">เดือนนี้ประกาศแล้ว ถ้ากดบันทึก พนักงานจะเห็นตารางใหม่ทันที ถ้าอยากตรวจก่อน ให้กด &quot;กลับเป็นร่าง&quot; ก่อนบันทึก</Alert>}
          <PeoplePicker emps={emps} value={picked} onChange={(v) => change(() => (setPicked(v), setRoles({})))} />
          {!okCount ? (
            <Alert tone="warning">แพทเทิร์นนี้ใช้กับ {MIN_PEOPLE}–{MAX_PEOPLE} คน (เลือกไว้ {people.length} คน)</Alert>
          ) : (
            <div>
              <p className="text-[15px] font-semibold">คิวหยุดวันอาทิตย์</p>
              <p className="mb-2 text-[13px] text-muted">ใครได้รอบล่าสุดนานที่สุดไปก่อน (ดู {LOOKBACK_MONTHS} เดือนล่าสุด) เดือนละ 2 คน · เปลี่ยนเองได้</p>
              <ol className="space-y-2">
                {queue.map((r, i) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 ring-1 ring-line">
                    <span className="num w-5 text-[15px] font-bold text-muted">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{r.name}</span>
                      <span className="num block text-[13px] text-muted">
                        {r.isNew ? "ยังไม่มีประวัติ" : r.lastTurn ? `ได้รอบล่าสุดถึง ${Number(r.lastTurn.slice(8))} ${thaiMonthShort(r.lastTurn.slice(0, 7))}` : `ยังไม่ได้รอบใน ${LOOKBACK_MONTHS} เดือน`}
                        {!r.isNew && ` · หยุดอาทิตย์ ${r.off} ครั้ง`}
                      </span>
                    </span>
                    <select className={`${inputCls} sm:!w-56`} value={roleOf(r.id)} aria-label={`หน้าที่ของ ${r.name}`} onChange={(e) => change(() => setRoles({ ...roles, [r.id]: e.target.value as Role }))}>
                      <option value="sun">หยุดวันอาทิตย์</option>
                      <option value="mid">หยุดจันทร์–อังคาร</option>
                      <option value="aft">กะบ่ายทั้งเดือน</option>
                    </select>
                  </li>
                ))}
              </ol>
              {!rolesOk && <p className="mt-2 text-[14px] font-semibold text-bad">ต้องมีคนหยุดวันอาทิตย์ 2 คน และกะบ่าย {needAft} คน (ตอนนี้ {idsOf("sun").length} และ {idsOf("aft").length})</p>}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            {(["D", "A", "N"] as const).map((k) => (
              <Field key={k} label={{ D: "กะเช้า", A: "กะบ่าย", N: "กะดึก" }[k]}>
                <select className={inputCls} value={codes[k]} onChange={(e) => change(() => setCodes({ ...codes, [k]: e.target.value }))}>
                  {p.activeDefs.filter((d) => d.working).map((d) => (
                    <option key={d.code} value={d.code}>{shiftTimeText(d) || d.code}</option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
          {inMonth(current) > 0 && (
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="h-5 w-5 accent-brand" checked={keep} onChange={(e) => change(() => setKeep(e.target.checked))} />
              <span>
                เก็บกะที่กรอกไว้แล้วตั้งแต่วันที่ 1 แล้วจัดต่อ{keep ? ` (เก็บ ${nKept} ช่อง)` : ""}
                {nOver > 0 && <span className="block text-[13px] text-bad">จะจัดทับกะเดิม {nOver} ช่อง</span>}
              </span>
            </label>
          )}
          {p.holidays.length > 0 && (
            <Field label={`วันนักขัตฤกษ์ (${p.holidays.map((h) => `${Number(h.holiday_date.slice(8))} ${h.name}`).join(", ")})`}>
              <select className={inputCls} value={rest ? "rest" : "work"} onChange={(e) => change(() => setRest(e.target.value === "rest"))}>
                <option value="rest">ให้หยุดเท่าที่คนยังพอ คนที่เหลือมาทำงาน</option>
                <option value="work">มาทำงานตามแพทเทิร์นทุกคน</option>
              </select>
            </Field>
          )}
          {!codesOk && <Alert tone="error">ต้องมีรหัสกะเช้า บ่าย ดึก และรหัส OFF, OFFC, HOL ในหน้าตั้งค่า → รหัสกะ</Alert>}
          {err && <Alert tone="error">{err}</Alert>}
        </div>
      )}
      <div className="mt-5 flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={res ? () => setRes(null) : p.close}>{res ? "กลับไปแก้" : "ยกเลิก"}</Button>
        {res ? (
          <Button className="flex-1" onClick={() => p.done(rotationChanges(res, codes, kept, holidayDates), false, "จัดผลัดอัตโนมัติแล้ว")}>ใส่ลงตาราง</Button>
        ) : (
          <Button className="flex-1" onClick={run} disabled={busy || !past || !okCount || !rolesOk || !codesOk}>{busy ? "กำลังจัด..." : "จัดตาราง"}</Button>
        )}
      </div>
    </Modal>
  );
}

function Preview({ res, dates, codes, defs, holidays, leaves }: { res: RotationResult; dates: string[]; codes: RotationCodes; defs: Map<string, ShiftDef>; holidays: string[]; leaves: Set<string> }) {
  const top = useRef<HTMLDivElement>(null);
  // หน้าต่างอาจเลื่อนค้างอยู่ล่างสุดจากหน้าเลือก (ต้องมีปีกกา: scrollTo ของเบราว์เซอร์ใหม่คืนค่า Promise)
  useEffect(() => {
    top.current?.closest("[role=dialog]")?.firstElementChild?.scrollTo(0, 0);
  }, []);
  const mon = thaiMonthShort(dates[0].slice(0, 7));
  const n = (k: Kind, d: string) => res.plans.filter((x) => x.days[d] === k && !leaves.has(keyOf(x.id, d))).length;
  const settled = res.plans.map((x) => x.settled).filter((x): x is string => !!x).sort().at(-1);
  const checks = [
    `มีคนครบทุกวัน: เช้าอย่างน้อย 1 · ดึกอย่างน้อย 1 · วันที่ไม่มีบ่าย ดึกมี 2 คน`,
    `ไม่มีใครทำงานติดกันเกิน ${MAX_RUN} วัน และเปลี่ยนกะได้หลังวันหยุดเท่านั้น`,
    ...(new Set(res.plans.map((x) => x.yellow)).size === 1 ? [`หยุดเหลืองเท่ากันทุกคน คนละ ${res.plans[0].yellow} วัน`] : []),
  ];
  return (
    <div className="space-y-4" ref={top}>
      {res.gaps.length ? (
        <Alert tone="error">
          <p className="font-semibold">คนไม่ครบ {res.gaps.length} วัน ต้องแก้เองก่อนบันทึก</p>
          {res.gaps.map((g) => <p key={g.date}>{Number(g.date.slice(8))} {mon}: {g.text}</p>)}
        </Alert>
      ) : (
        <Alert tone="success">
          {checks.map((c) => <p key={c}>✓ {c}</p>)}
          {!res.warnings.length && <p>✓ ลงจากดึกเป็นเช้า ได้หยุดติดกัน 2 วันทุกครั้ง</p>}
        </Alert>
      )}
      {res.warnings.length > 0 && <Alert tone="warning">{res.warnings.map((w) => <p key={w}>{w}</p>)}</Alert>}
      <div className="overflow-x-auto rounded-xl ring-1 ring-line">
        <table className="border-collapse text-center">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-24 bg-white px-2 text-left text-[14px]">ชื่อ</th>
              {dates.map((d) => (
                <th key={d} className={`num h-11 min-w-9 text-[12px] leading-tight ${holidays.includes(d) ? "bg-[#7c3aed] text-white" : weekday(d) === 0 ? "bg-paper text-bad" : "bg-white"}`}>
                  {THAI_DAYS_SHORT[weekday(d)]}
                  <span className="block text-[14px]">{Number(d.slice(8))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {res.plans.map((x) => (
              <tr key={x.id}>
                <th className="sticky left-0 z-10 max-w-28 truncate bg-white px-2 text-left text-[14px] font-semibold">{x.name}</th>
                {dates.map((d) => {
                  const code = codes[x.days[d]];
                  const def = defs.get(code);
                  const away = leaves.has(keyOf(x.id, d));
                  return (
                    <td key={d} className="h-10 border border-white" style={{ background: away ? "#94a3b8" : def?.bg, color: away ? "#fff" : def?.text }}>
                      {away ? <span className="text-[12px] font-bold">ลา</span> : <ShiftMarkText code={code} def={def} small />}
                    </td>
                  );
                })}
              </tr>
            ))}
            {(["D", "A", "N"] as const).map((k) => (
              <tr key={k} className="text-[13px] text-muted">
                <th className="sticky left-0 z-10 bg-white px-2 text-left font-medium">{{ D: "คนเช้า", A: "คนบ่าย", N: "คนดึก" }[k]}</th>
                {dates.map((d) => (
                  <td key={d} className={`num h-7 ${coverGap(n("D", d), n("A", d), n("N", d)) ? "bg-[#fee2e2] font-bold text-bad" : ""}`}>{n(k, d)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {settled && settled > dates[0] && (
        <p className="text-[14px] text-muted">วันที่ 1–{Number(settled.slice(8)) - 1} {mon} เป็นช่วงเปลี่ยนวันหยุดจากเดือนก่อน ตั้งแต่วันที่ {Number(settled.slice(8))} ทุกคนเข้าแพทเทิร์นปกติ</p>
      )}
      <ul className="grid gap-2 sm:grid-cols-2">
        {res.plans.map((x) => (
          <li key={x.id} className="rounded-xl px-3 py-2 ring-1 ring-line">
            <p className="font-semibold">{x.name} <span className="text-[14px] font-medium text-muted">{ROLE_TEXT[x.role]}</span></p>
            <p className="num text-[14px]">
              หยุด {x.red + x.yellow + x.holiday} วัน (แดง {x.red} · เหลือง {x.yellow}{x.holiday ? ` · นักขัตฤกษ์ ${x.holiday}` : ""}) · ได้วันอาทิตย์ {x.sundays}
            </p>
            <p className="num text-[13px] text-muted">เช้า {x.D} · บ่าย {x.A} · ดึก {x.N} วัน</p>
          </li>
        ))}
      </ul>
      {res.notes.length > 0 && <Alert tone="info">{res.notes.map((w) => <p key={w}>{w}</p>)}</Alert>}
    </div>
  );
}
