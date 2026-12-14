"use client";

// ตารางกะของฉัน: ปฏิทินของตัวเอง + เพื่อนร่วมคลังรายวัน (เห็นเฉพาะเดือนที่ประกาศแล้ว)
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Badge, Button, Card, Empty, Loading } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { PageHelper } from "@/components/Puinun";
import { MyPullBookings } from "@/components/pull/MyPullBookings";
import { ShiftTimeChip, type Holiday } from "@/components/shifts/common";
import { fetchAll, sb } from "@/lib/supabase";
import { useOptions } from "@/lib/useOptions";
import { addMonths, currentMonth, fmtMinutes, monthDates, shiftDef, shiftTimeText, todayIso, weekday, type ShiftDef } from "@/lib/shifts";
import { OT_DAY_COLOR, otDayKind } from "@/lib/shift-grid";
import { ecomColor, ecomTextKey } from "@/lib/shift-ecom";
import { ecomOf } from "@/lib/my-data";
import { leaveCellText, leaveDayMap, leaveOnDay, type DayLeave, type LeaveSpan } from "@/lib/shift-leave";
import { localizeError, useI18n, type Fmt, type T } from "@/i18n";

type TeamRow = { user_id: string; first_name_th: string; nickname: string | null; position: string | null; work_date: string; shift_code: string; holiday_work: "OFF" | "HOL" | null };

export default function MyShiftsPage() {
  const { profile: me, demo, modules, viewAs } = useApp();
  const { t, fmt } = useI18n();
  const opts = useOptions(["shift_type", "leave_type"]);
  const defs = useMemo(() => new Map((opts.shift_type ?? []).map((o) => [o.value, shiftDef(o)])), [opts.shift_type]);
  const [ym, setYm] = useState(currentMonth);
  const dates = useMemo(() => monthDates(ym), [ym]);
  const [rows, setRows] = useState<TeamRow[] | null>(null);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [published, setPublished] = useState(false);
  const [ecom, setEcom] = useState<Map<string, string>>(new Map()); // งาน ECOM ที่หัวหน้ามอบหมาย
  const [leaves, setLeaves] = useState<Map<string, DayLeave>>(new Map()); // ใบลาที่อนุมัติแล้ว (ให้ตรงกับตารางผลัดของหัวหน้า)
  const leaveLabels = useMemo(
    () => new Map((demo ? demo.PREVIEW_LEAVE_TYPES : (opts.leave_type ?? [])).map((o) => [o.value, o.label])),
    [demo, opts.leave_type],
  );
  const [day, setDay] = useState(todayIso);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setRows(null);
    setErr("");
    const from = dates[0];
    const to = addMonths(ym, 1) + "-01";
    if (demo) {
      setRows(demo.previewTeam(dates, me.id));
      setHolidays(demo.PREVIEW_HOLIDAYS.filter((h) => h.holiday_date >= from && h.holiday_date < to));
      setPublished(true);
      setEcom(new Map(demo.previewEcom(dates).filter((x) => x.user_id === "preview-me").map((x) => [x.work_date, x.task])));
      setLeaves(leaveDayMap(demo.previewShiftLeaves(dates).filter((l) => l.user_id === "preview-me").map((l) => ({ ...l, user_id: me.id })), dates));
      return;
    }
    try {
      const [team, hol, st, ec] = await Promise.all([
        fetchAll<TeamRow>((f, tt) => sb().rpc("team_schedule", { p_month: from }).eq("user_id", me.id).range(f, tt)), // เฉพาะกะของฉัน
        sb().from("holidays").select("holiday_date, name").gte("holiday_date", from).lt("holiday_date", to).order("holiday_date"),
        // ประกาศแล้วหรือยัง: ดูตามตารางของฉัน (ปกติ หรือ หัวหน้าคลัง) · 1 เดือนมี 2 แถว (ตารางปกติ + ตารางหัวหน้าคลัง)
        me.warehouse_id ? sb().rpc("is_published_for", { p_user: me.id, p_date: from }) : Promise.resolve({ data: false }),
        ecomOf(viewAs, me.id, from, dates[dates.length - 1]),
      ]);
      setEcom(ec);
      // ใบลาของฉันที่อนุมัติแล้ว: โหลดแยก ถ้าโหลดไม่ได้ ตารางกะยังใช้ได้
      try {
        const lv = await fetchAll<LeaveSpan>((f, tt) =>
          sb()
            .from("leave_requests")
            .select("user_id, leave_type, start_date, end_date, period, status")
            .eq("user_id", me.id)
            .in("status", ["approved", "cancel_requested"])
            .lte("start_date", dates[dates.length - 1])
            .gte("end_date", from)
            .order("start_date")
            .order("id")
            .range(f, tt),
        );
        setLeaves(leaveDayMap(lv, dates));
      } catch {
        setLeaves(new Map());
      }
      // มุมมองพนักงาน: เดือนที่ยังไม่ประกาศ เจ้าตัวไม่เห็น จึงไม่แสดงเหมือนกัน
      setRows(viewAs && me.role === "employee" && st.data !== true ? [] : team);
      setHolidays((hol.data ?? []) as Holiday[]);
      setPublished(st.data === true);
    } catch (e) {
      setRows([]);
      setErr(localizeError((e as Error).message ?? String(e), t));
    }
  }, [dates, ym, demo, me, t, viewAs]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปลี่ยนเดือน
    load();
  }, [load]);

  const mine = useMemo(() => new Map((rows ?? []).filter((r) => r.user_id === me.id).map((r) => [r.work_date, r])), [rows, me.id]);
  const holidayMap = useMemo(() => new Map(holidays.map((h) => [h.holiday_date, h.name])), [holidays]);
  const selected = dates.includes(day) ? day : dates[0];
  // วันลาของฉัน: กติกาเดียวกับตารางผลัด (มีกะทำงาน = ลา · OFF/วันหยุดกลางใบลา = ไม่นับ)
  const leaveOf = useCallback(
    (d: string) => { const r = mine.get(d); return leaveOnDay(leaves, me.id, d, r && { ...r, is_volunteer: false }, r ? defs.get(r.shift_code) : undefined, holidayMap.has(d)); },
    [leaves, mine, me.id, defs, holidayMap],
  );
  const workDays = [...mine.values()].filter((r) => defs.get(r.shift_code)?.working && leaveOf(r.work_date)?.period !== "full").length;
  const lead = weekday(dates[0]); // ช่องว่างก่อนวันที่ 1 (ปฏิทินเริ่มวันอาทิตย์)
  const today = todayIso();

  return (
    <AppShell title={t("ms.title")} narrow>
      <PageHelper pose="point" title={t("ms.title")}>
        {t("ms.helper")}
      </PageHelper>
      {modules.includes("pull") && <MyPullBookings />}
      <div className="mb-3 flex items-center justify-center gap-2">
        <Button variant="secondary" size="sm" aria-label={t("common.prevMonth")} onClick={() => setYm(addMonths(ym, -1))}>
          <Icon name="back" size={18} />
        </Button>
        <span className="min-w-40 text-center text-xl font-bold text-brand">{fmt.month(ym)}</span>
        <Button variant="secondary" size="sm" aria-label={t("common.nextMonth")} onClick={() => setYm(addMonths(ym, 1))}>
          <Icon name="next" size={18} />
        </Button>
      </div>
      {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
      {!rows ? (
        <Loading />
      ) : !published ? (
        <Empty pose="please">{t("ms.notPublished", { month: fmt.month(ym) })}</Empty>
      ) : (
        <>
          <Card className="mb-3 !p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-semibold">{t("ms.mine")}</span>
              <Badge tone="blue">{t("ms.workDays", { n: workDays })}</Badge>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {fmt.days.map((d, i) => (
                <span key={d} className={`text-[13px] font-semibold ${i === 0 ? "text-bad" : "text-muted"}`}>{d}</span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`b${i}`} />
              ))}
              {dates.map((d) => {
                const r = mine.get(d);
                const def = r ? defs.get(r.shift_code) : undefined;
                const hol = holidayMap.get(d);
                const otDay = otDayKind(r, def, !!hol); // มาทำงานวันหยุด (ได้ OT): เขียวสว่าง ตัวแดง
                const task = def?.working ? ecom.get(d) : undefined; // งาน ECOM: ฟ้าตัวแดง · OT = เขียวตัวน้ำเงิน
                const color = task ? ecomColor(otDay) : otDay ? OT_DAY_COLOR[otDay] : { bg: def?.bg ?? "#94a3b8", text: def?.text ?? "#fff" };
                const lv = leaveOf(d);
                const lvLabel = lv ? leaveLabels.get(lv.type) : undefined;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDay(d)}
                    aria-pressed={d === selected}
                    aria-label={`${fmt.day(d)} ${lv ? `${t("lv.of", { type: lvLabel ?? lv.type })} ${t(`period.${lv.period}`)}` : r ? shiftTimeText(def) || def?.label || r.shift_code : t("ms.noShift")}${hol ? ` ${hol}` : ""}${task && !lv ? ` ${ecomTextKey(task) ? t(ecomTextKey(task)!) : task}` : ""}`}
                    className={`relative flex ${task && !lv ? "min-h-[74px]" : "min-h-14"} flex-col items-center justify-center rounded-[10px] text-[12px] transition ${d === selected ? "ring-[3px] ring-brand ring-offset-1" : ""} ${lv ? "" : hol && !r ? "bg-[#ede4fe]" : !r ? "bg-paper" : ""}`}
                    style={lv ? { background: "#fff", color: "#000", boxShadow: "inset 0 0 0 2px #000" } : r ? { background: color.bg, color: color.text } : undefined}
                  >
                    <span className={`num text-[15px] leading-none font-bold ${!r && hol && !lv ? "text-[#7c3aed]" : ""}`}>{Number(d.slice(8))}</span>
                    {lv ? (
                      <>
                        {/* วันลา (อนุมัติแล้ว): พื้นขาว ตัวดำ กรอบดำ เหมือนตารางผลัดของหัวหน้า */}
                        <span className="mt-0.5 text-[11px] leading-tight font-bold">{lv.period === "full" ? t("status.leave") : t("status.leave_half")}</span>
                        <span className="max-w-full truncate px-0.5 text-[11px] leading-tight font-semibold">{leaveCellText(lv.type, lvLabel, lv.period).main}</span>
                      </>
                    ) : r && def?.working && def.start !== null && def.end !== null ? (
                      <>
                        <span className="num mt-0.5 text-[11px] leading-tight font-semibold">{fmtMinutes(def.start)}</span>
                        <span className="num text-[11px] leading-tight opacity-90">{fmtMinutes(def.end)}</span>
                        {task && <span className="mt-0.5 text-[11px] leading-none font-bold">ECOM</span>}
                      </>
                    ) : (
                      <span className="mt-0.5 max-w-full truncate px-0.5 leading-none font-semibold">{r ? def?.label || r.shift_code : ""}</span>
                    )}
                    {d === today && <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-piping" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </Card>
          <DayDetail day={selected} rows={rows} meId={me.id} defs={defs} holiday={holidayMap.get(selected)} task={ecom.get(selected)} leave={leaveOf(selected)} leaveLabels={leaveLabels} t={t} fmt={fmt} />
        </>
      )}
    </AppShell>
  );
}

// รายละเอียดวันที่เลือก: เฉพาะกะของฉัน (ไม่แสดงเพื่อนร่วมคลัง)
function DayDetail({ day, rows, meId, defs, holiday, task, leave, leaveLabels, t, fmt }: { task?: string; leave: DayLeave | null; leaveLabels: Map<string, string>; day: string; rows: TeamRow[]; meId: string; defs: Map<string, ShiftDef>; holiday?: string; t: T; fmt: Fmt }) {
  const mine = rows.find((r) => r.work_date === day && r.user_id === meId);

  return (
    <div>
      <Card className="mb-3">
        <p className="text-[15px] text-muted">{fmt.date(day)}{holiday ? ` · ${holiday}` : ""}</p>
        {leave && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[10px] bg-white px-3 py-2 shadow-[inset_0_0_0_2px_#000]">
            <span className="text-[17px] font-bold text-black">
              {t("lv.of", { type: leaveLabels.get(leave.type) ?? leave.type })} · {t(`period.${leave.period}`)}
            </span>
            <Badge tone={leave.cancelling ? "amber" : "green"}>{leave.cancelling ? t("lvs.cancel_requested") : t("lvs.approved")}</Badge>
          </div>
        )}
        {mine ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <ShiftTimeChip big code={mine.shift_code} def={defs.get(mine.shift_code)} color={(() => {
              const k = otDayKind(mine, defs.get(mine.shift_code), !!holiday);
              if (task && defs.get(mine.shift_code)?.working) return ecomColor(k);
              return k ? OT_DAY_COLOR[k] : undefined;
            })()} />
            {(() => {
              const k = otDayKind(mine, defs.get(mine.shift_code), !!holiday);
              return k && <Badge tone="amber">{k === "HOL" ? t("ms.holWork") : t("ms.offWork")}</Badge>;
            })()}
            {task && defs.get(mine.shift_code)?.working && <p className="w-full text-[17px] font-bold text-[#c00000]">{t("ms.note")}: {ecomTextKey(task) ? t(ecomTextKey(task)!) : task}</p>}
          </div>
        ) : (
          <p className="mt-1 text-lg font-semibold">{t("ms.noShift")}</p>
        )}
      </Card>
    </div>
  );
}
