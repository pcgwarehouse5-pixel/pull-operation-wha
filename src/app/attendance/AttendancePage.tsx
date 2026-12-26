"use client";

// ลงเวลา: กดเข้า/ออกงานด้วย GPS (ต้องอยู่ในรัศมีคลัง) ดูเวลาย้อนหลัง และขอแก้เวลา
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Badge, Button, Card, Empty, Loading } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { PageHelper, type Pose } from "@/components/Puinun";
import { CorrectionModal } from "@/components/attendance/CorrectionModal";
import { EcomLine, EcomTimeModal, useCanLogEcom, type EcomTarget } from "@/components/attendance/EcomTime";
import { MyOt } from "@/components/attendance/MyOt";
import { FirstTimeLocation, LocationHelp } from "@/components/attendance/LocationHelp";
import { problemFromCode, type GeoProblem } from "@/lib/geo-help";
import { sb } from "@/lib/supabase";
import { attendanceOf, ecomOf, forgetMyOt } from "@/lib/my-data";
import type { EcomRow } from "@/lib/ecom-time";
import { addDays, addMonths, currentMonth, monthDates, todayIso } from "@/lib/shifts";
import { CORRECTION_STATUS, STATUS, distanceM, hhmm, type AttendanceRow, type Correction } from "@/lib/attendance";
import { localizeError, useI18n, type T } from "@/i18n";
import { shiftText, useShiftDefs } from "@/lib/useShiftDefs";
import type { MsgKey } from "@/i18n/th";

type Punch = { kind: "in" | "out"; punched_at: string; work_date: string };
type Geo = { lat: number; lng: number; acc: number };
type Msg = { tone: "success" | "error" | "warning" | "info"; text: string };

type PermState = "granted" | "prompt" | "denied";
/** เครื่องนี้เคยหาตำแหน่งสำเร็จแล้ว (ไม่ต้องแสดงการ์ด "ครั้งแรก") */
const GEO_OK_KEY = "wha-geo-ok";

/** หาตำแหน่ง ถ้าไม่สำเร็จ error.code = 1 ไม่อนุญาต / 2 หาไม่ได้ (GPS ปิด) / 3 หมดเวลา / 0 เครื่องไม่รองรับ */
function locate(t: T): Promise<Geo> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Object.assign(new Error(t("att.geoNone")), { code: 0 }));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      (e) => reject(Object.assign(new Error(e.code === e.PERMISSION_DENIED ? t("att.geoDenied") : e.code === e.TIMEOUT ? t("att.geoTimeout") : t("att.geoFail")), { code: e.code })),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

/** นาฬิกาเวลาไทย (อัปเดตทุก 15 วินาที) */
function useClock() {
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const tick = () => setNow(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()));
    tick();
    const id = setInterval(tick, 15000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export default function AttendancePage({ openFix = false }: { openFix?: boolean }) {
  const { profile: me, warehouses, myWarehouseIds, demo, viewAs } = useApp();
  const { t, fmt } = useI18n();
  const shiftDefs = useShiftDefs();
  const clock = useClock();
  const [ym, setYm] = useState(currentMonth);
  const [rows, setRows] = useState<AttendanceRow[] | null>(null);
  const [punches, setPunches] = useState<Punch[]>([]);
  const [corrs, setCorrs] = useState<Correction[]>([]);
  const [geo, setGeo] = useState<Geo | null>(null);
  const [phase, setPhase] = useState<"idle" | "locating" | "saving">("idle");
  const [msg, setMsg] = useState<Msg | null>(null);
  const [fix, setFix] = useState<string | null>(null);
  const [geoProblem, setGeoProblem] = useState<GeoProblem | null>(null);
  const [perm, setPerm] = useState<PermState | null>(null);
  const [geoOkBefore, setGeoOkBefore] = useState(true);
  const [loadedAt, setLoadedAt] = useState(0);
  const [ecom, setEcom] = useState<EcomRow[]>([]);
  const [ecomFor, setEcomFor] = useState<EcomTarget | null>(null);
  const today = todayIso();
  const canEcom = useCanLogEcom()(me.warehouse_id, me.position); // คุมรับ-คุมจ่าย: ใส่เวลาที่ไปทำงาน Ecom ได้

  const myWh = useMemo(
    () => warehouses.filter((w) => w.is_active && (w.id === me.warehouse_id || myWarehouseIds.includes(w.id))),
    [warehouses, me.warehouse_id, myWarehouseIds],
  );
  const nearest = useCallback(
    (g: Geo) =>
      myWh
        .filter((w) => w.latitude !== null && w.longitude !== null)
        .map((w) => ({ w, d: distanceM(g.lat, g.lng, w.latitude!, w.longitude!) }))
        .sort((a, b) => a.d - b.d)[0] ?? null,
    [myWh],
  );
  const near = useMemo(() => (geo ? nearest(geo) : null), [geo, nearest]);

  const load = useCallback(async () => {
    const dates = monthDates(ym);
    const to = dates.at(-1)! < today ? dates.at(-1)! : today;
    if (demo) {
      setRows(demo.previewAttendance(dates, me.id, today).filter((r) => r.work_date <= to) as AttendanceRow[]);
      setCorrs(demo.previewCorrections(me.id));
      setPunches([{ kind: "in", punched_at: `${today}T07:52:00+07:00`, work_date: today }]);
      setLoadedAt(Date.now());
      return;
    }
    try {
      const [a, p, c] = await Promise.all([
        dates[0] <= today ? attendanceOf(viewAs, dates[0], to) : Promise.resolve({ data: [], error: null }),
        sb().from("attendance_punches").select("kind, punched_at, work_date").eq("user_id", me.id).order("punched_at", { ascending: false }).limit(6),
        sb().from("attendance_corrections").select("*").eq("user_id", me.id).order("created_at", { ascending: false }).limit(10),
      ]);
      if (a.error) throw a.error;
      setRows(((a.data ?? []) as AttendanceRow[]).slice().reverse());
      setPunches((p.data ?? []) as Punch[]);
      setLoadedAt(Date.now());
      setCorrs((c.data ?? []) as Correction[]);
    } catch (e) {
      setRows([]);
      setMsg({ tone: "error", text: localizeError((e as Error).message ?? String(e), t) });
    }
  }, [ym, today, demo, me.id, t, viewAs]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปิดหน้า/เปลี่ยนเดือน
    load();
  }, [load]);

  // เวลา Ecom ของเดือนที่ดูอยู่ (เฉพาะตำแหน่งที่ใช้)
  const loadEcom = useCallback(async () => {
    if (!canEcom) return;
    const dates = monthDates(ym);
    if (demo) return setEcom(demo.previewEcomTimes([me.id], [addDays(today, -1)]));
    const { data } = await sb().from("ecom_worktimes").select("user_id, work_date, start_at, end_at").eq("user_id", me.id).gte("work_date", dates[0]).lte("work_date", dates.at(-1)!).order("start_at");
    setEcom((data ?? []) as EcomRow[]);
  }, [canEcom, ym, demo, me.id, today]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปิดหน้า/เปลี่ยนเดือน
    loadEcom();
  }, [loadEcom]);

  // ถามเรื่อง Ecom หลังบันทึกเวลาออกแล้ว (มีงาน Ecom ที่หัวหน้ามอบหมายวันนั้น = ติ๊กไว้ให้)
  async function askEcom(date: string, firstIn: string | null | undefined, lastOut: string, justOut: string) {
    if (!canEcom || !firstIn) return;
    const [saved, assigned] = demo
      ? [[] as EcomRow[], false]
      : await Promise.all([
          sb().from("ecom_worktimes").select("user_id, work_date, start_at, end_at").eq("user_id", me.id).eq("work_date", date).order("start_at").then((r) => (r.data ?? []) as EcomRow[]),
          ecomOf(null, me.id, date, date).then((m) => m.size > 0, () => false),
        ]);
    setEcomFor({ date, firstIn, lastOut, saved, assigned, justOut });
  }

  // เปิดจากเมนู "ขอแก้เวลา" หรือลิงก์ "ลืมลงเวลา?" ในหน้าหลัก (/attendance/fix): เปิดฟอร์มของวันนี้ทันที
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- เปิดฟอร์มหลัง mount (วันที่ตามเครื่องผู้ใช้)
    if (openFix) setFix(todayIso());
  }, [openFix]);

  // สถานะสิทธิ์ตำแหน่ง: ถ้าเคยกด "ไม่อนุญาต" ไว้ แสดงวิธีแก้ทันทีที่เปิดหน้า (ไม่ต้องรอกดเข้างานก่อน)
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- อ่านค่าจากเครื่องหลัง mount
      setGeoOkBefore(localStorage.getItem(GEO_OK_KEY) === "1");
    } catch {}
    let status: PermissionStatus | null = null;
    let alive = true;
    const onChange = () => {
      if (!status) return;
      setPerm(status.state as PermState);
      if (status.state === "granted") setGeoProblem((p) => (p === "denied" ? null : p));
    };
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((s) => {
        if (!alive) return;
        status = s;
        setPerm(s.state as PermState);
        // กลับมาที่หน้านี้หลังไปเปิดสิทธิ์ในการตั้งค่าแล้ว: ซ่อนวิธีแก้เอง
        if (s.state === "denied") setGeoProblem("denied");
        else if (s.state === "granted") setGeoProblem((p) => (p === "denied" ? null : p));
        s.addEventListener("change", onChange);
      })
      .catch(() => {}); // เบราว์เซอร์เก่าไม่รองรับ: รู้ผลตอนกดปุ่มแทน
    return () => {
      alive = false;
      status?.removeEventListener("change", onChange);
    };
  }, []);

  // ปุ่มที่ควรกดต่อ: กดเข้าล่าสุดภายใน 20 ชม. = ควรกดออก
  const last = punches[0];
  const openIn = last && last.kind === "in" && loadedAt - new Date(last.punched_at).getTime() < 20 * 3600 * 1000 ? last : null;
  const todayRow = rows?.find((r) => r.work_date === (openIn?.work_date ?? today));
  const kindLabel = (k: "in" | "out") => t(k === "in" ? "att.in" : "att.out");

  async function check() {
    setMsg(null);
    setPhase("locating");
    try {
      const g = demo && myWh[0]?.latitude ? { lat: myWh[0].latitude!, lng: myWh[0].longitude!, acc: 12 } : await locate(t);
      setGeo(g);
      setGeoProblem(null);
      setGeoOkBefore(true);
      try {
        localStorage.setItem(GEO_OK_KEY, "1");
      } catch {}
      return g;
    } catch (e) {
      // แสดงวิธีแก้ตามเครื่องแทนข้อความสั้นๆ
      setGeoProblem(problemFromCode((e as { code?: number }).code));
      return null;
    } finally {
      setPhase("idle");
    }
  }

  async function punch(kind: "in" | "out") {
    const g = await check();
    if (!g) return;
    const n = nearest(g);
    if (!n) return setMsg({ tone: "error", text: t("err.noCoords") });
    if (n.d > n.w.checkin_radius_m) return setMsg({ tone: "error", text: t("att.outside", { wh: n.w.name, m: Math.round(n.d).toLocaleString(), r: n.w.checkin_radius_m }) });
    const firstIn = todayRow?.first_in ?? openIn?.punched_at;
    if (demo) {
      const text = `${t("common.demoNotSaved")} · ${kindLabel(kind)}`;
      setMsg({ tone: "success", text });
      if (kind === "out") askEcom(today, firstIn, `${today}T17:05:00+07:00`, text);
      return;
    }
    setPhase("saving");
    const { data, error } = await sb().rpc("punch", { p_kind: kind, p_lat: g.lat, p_lng: g.lng, p_accuracy: g.acc });
    setPhase("idle");
    if (error) return setMsg({ tone: "error", text: localizeError(error.message, t) });
    forgetMyOt();
    const r = data as { punched_at: string; work_date: string };
    const text = t("att.saved", { kind: kindLabel(kind), t: fmt.time(r.punched_at) });
    setMsg({ tone: "success", text });
    load();
    if (kind === "out") askEcom(r.work_date, firstIn, r.punched_at, text);
  }

  async function cancelCorrection(id: string) {
    if (!confirm(t("att.cancelFixConfirm"))) return;
    if (demo) return;
    const { error } = await sb().rpc("cancel_correction", { p_id: id });
    if (error) return setMsg({ tone: "error", text: localizeError(error.message, t) });
    load();
  }

  const locked = !!viewAs; // ดูในมุมมองพนักงาน: อ่านอย่างเดียว
  const busy = phase !== "idle" || locked;
  const pose: Pose = msg?.tone === "success" ? "happy" : msg?.tone === "error" ? "oops" : "run";
  const st = (s: AttendanceRow["status"]) => t(`status.${s}` as MsgKey);

  return (
    <AppShell title={t("att.title")} narrow>
      <PageHelper pose={pose} title={t("att.title")}>
        {t("att.helper")}
      </PageHelper>

      {/* นาฬิกา + กะวันนี้ + ปุ่มกด */}
      <Card className="mb-3 !p-0 overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
          <div className="min-w-0">
            <p className="text-[14px] text-muted">{fmt.day(today)}</p>
            <p className="num text-[44px] leading-none font-bold tracking-tight text-brand" aria-live="off">{clock || "--:--"}</p>
          </div>
          <div className="text-right">
            {todayRow && <Badge tone={STATUS[todayRow.status].tone}>{st(todayRow.status)}</Badge>}
            {/* กะวันนี้: แสดงเวลา (ไม่แสดงรหัสกะ ให้พนักงานอ่านง่าย) */}
            <p className="mt-1.5 text-[13px] text-muted">{todayRow?.shift_code ? t("home.shiftToday") : ""}</p>
            <p className="num text-[17px] font-bold text-ink">
              {todayRow?.shift_start ? `${fmt.time(todayRow.shift_start)}–${fmt.time(todayRow.shift_end)}` : todayRow?.shift_code ? shiftText(todayRow.shift_code, shiftDefs) : t("att.noShift")}
            </p>
          </div>
        </div>
        <p className="px-4 pt-2 text-[15px] sm:px-5">
          {openIn ? (
            <span className="font-semibold text-ok">{t("att.inAt", { t: fmt.time(openIn.punched_at) })}</span>
          ) : last ? (
            <span className="text-muted">{t("att.last", { kind: kindLabel(last.kind), t: fmt.time(last.punched_at), day: fmt.day(last.work_date) })}</span>
          ) : null}
        </p>

        <div className="mt-3 grid grid-cols-2 gap-3 px-4 sm:px-5">
          <Button size="lg" variant={openIn ? "secondary" : "primary"} disabled={busy} onClick={() => punch("in")} className="!min-h-[88px] flex-col !gap-1 !rounded-[18px]">
            <Icon name="pin" size={24} />
            <span className="text-[20px]">{t("att.in")}</span>
          </Button>
          <Button size="lg" variant={openIn ? "primary" : "secondary"} disabled={busy} onClick={() => punch("out")} className="!min-h-[88px] flex-col !gap-1 !rounded-[18px]">
            <Icon name="logout" size={24} />
            <span className="text-[20px]">{t("att.out")}</span>
          </Button>
        </div>

        {/* ลืมกด / กดไม่ได้: ปุ่มขอแก้เวลาให้เห็นชัด (เดิมอยู่ท้ายหน้า หาไม่เจอ) */}
        <div className="mt-3 px-4 sm:px-5">
          <button
            type="button"
            onClick={() => setFix(openIn?.work_date ?? today)}
            disabled={locked}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[16px] font-bold text-brand ring-2 ring-[#c9d6f2] hover:bg-sky disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="clock" size={20} /> {t("att.forgot")}
          </button>
        </div>

        {/* สถานะตำแหน่ง */}
        <div className="mt-4 flex items-center gap-2 border-t border-line bg-paper/60 px-4 py-3 text-[14px] sm:px-5">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${near ? (near.d <= near.w.checkin_radius_m ? "bg-ok" : "bg-bad") : "bg-[#a9b2c8]"}`} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {phase === "locating" ? (
              <span className="text-muted">{t("att.locating")}</span>
            ) : phase === "saving" ? (
              <span className="text-muted">{t("att.saving")}</span>
            ) : near ? (
              near.d <= near.w.checkin_radius_m ? (
                <span className="font-semibold text-ok">{t("att.inArea", { wh: near.w.name, m: Math.round(near.d) })}</span>
              ) : (
                <span className="font-semibold text-bad">{t("att.outArea", { wh: near.w.name, m: Math.round(near.d).toLocaleString(), r: near.w.checkin_radius_m })}</span>
              )
            ) : geo ? (
              <span className="text-bad">{t("att.noCoords")}</span>
            ) : (
              <span className="text-muted">{t(perm === "prompt" ? "geo.askLocation" : "att.askLocation")}</span>
            )}
            {geo && <span className="block text-[12px] text-muted">{t("att.accuracy", { m: Math.round(geo.acc) })}</span>}
          </span>
          <button type="button" className="shrink-0 rounded-lg px-2 py-1 font-semibold text-brand hover:bg-brand/5" onClick={check} disabled={busy}>
            {t("att.checkLocation")}
          </button>
        </div>
        {!geoProblem && (
          <button type="button" onClick={() => setGeoProblem(perm === "granted" ? "timeout" : "denied")} className="block w-full border-t border-line px-4 py-2.5 text-left text-[14px] font-semibold text-brand hover:bg-brand/5 sm:px-5">
            {t("geo.helpLink")}
          </button>
        )}
      </Card>

      {geoProblem ? (
        <LocationHelp problem={geoProblem} busy={busy} onRetry={check} onClose={() => setGeoProblem(null)} />
      ) : perm === "prompt" && !geoOkBefore && !geo ? (
        <FirstTimeLocation busy={busy} onAllow={check} />
      ) : null}

      {msg && <div className="mb-3"><Alert tone={msg.tone === "info" ? "info" : msg.tone}>{msg.text}</Alert></div>}

      {/* คำขอแก้เวลาที่รออนุมัติ */}
      {corrs.some((c) => c.status === "pending") && (
        <Card className="mb-3 !p-3.5">
          <p className="mb-1 font-semibold">{t("att.pendingFixes")}</p>
          <ul className="divide-y divide-line">
            {corrs
              .filter((c) => c.status === "pending")
              .map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{t("att.fixLine", { day: fmt.day(c.work_date), in: hhmm(c.check_in), out: hhmm(c.check_out) })}</p>
                    <p className="truncate text-[13px] text-muted">{c.reason}</p>
                  </div>
                  <Button size="sm" variant="ghost" disabled={locked} onClick={() => cancelCorrection(c.id)}>{t("att.cancelFix")}</Button>
                </li>
              ))}
          </ul>
        </Card>
      )}

      {/* ประวัติรายเดือน */}
      <div className="mt-5 mb-2 flex items-center gap-2">
        <h2 className="text-lg font-bold text-brand">{t("att.history")}</h2>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="secondary" size="sm" aria-label={t("common.prevMonth")} onClick={() => setYm(addMonths(ym, -1))}>
            <Icon name="back" size={18} />
          </Button>
          <span className="min-w-28 text-center font-semibold">{fmt.month(ym)}</span>
          <Button variant="secondary" size="sm" aria-label={t("common.nextMonth")} disabled={ym >= currentMonth()} onClick={() => setYm(addMonths(ym, 1))}>
            <Icon name="next" size={18} />
          </Button>
        </div>
      </div>
      {!rows ? (
        <Loading />
      ) : !rows.length ? (
        <Empty>{t("att.noData")}</Empty>
      ) : (
        <ul className="overflow-hidden rounded-[20px] bg-white ring-1 ring-line">
          {rows.map((r) => {
            const mine = ecom.filter((e) => e.work_date === r.work_date);
            const ecomEditable = canEcom && !!r.first_in && r.work_date >= addDays(today, -1); // เจ้าตัวแก้ได้วันนี้และเมื่อวาน (ตรงกับฐานข้อมูล)
            const fixable = ["no_out", "no_in", "absent", "waiting", "late", "early", "late_early"].includes(r.status) && !r.pending_correction;
            return (
              <li key={r.work_date} className="border-b border-line px-3.5 py-3 last:border-b-0">
                <div className="flex items-center gap-3">
                  <div className="w-[88px] shrink-0">
                    <p className="leading-tight font-semibold">{fmt.day(r.work_date)}</p>
                    <p className="num text-[13px] text-muted">{r.shift_code ? shiftText(r.shift_code, shiftDefs) : "-"}</p>
                  </div>
                  <div className="num min-w-0 flex-1 text-[15px]">
                    {t("att.inOut", { in: fmt.time(r.first_in), out: fmt.time(r.last_out) })}
                    <p className="text-[13px] text-muted">
                      {r.late_min > 0 && `${t("att.late", { n: r.late_min })} `}
                      {r.early_min > 0 && t("att.early", { n: r.early_min })}
                      {r.pending_correction && t("att.hasPendingFix")}
                    </p>
                  </div>
                  <Badge tone={STATUS[r.status].tone}>{st(r.status)}</Badge>
                </div>
                {mine.length > 0 && <p className="num mt-1.5 rounded-lg bg-sky px-2.5 py-1.5 text-[14px] font-semibold text-brand"><EcomLine rows={mine} /></p>}
                {(fixable || ecomEditable) && (
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    {ecomEditable && (
                      <Button size="sm" variant="secondary" disabled={locked} onClick={() => setEcomFor({ date: r.work_date, firstIn: r.first_in!, lastOut: r.last_out, saved: mine })}>
                        {t(mine.length ? "et.edit" : "et.addDay")}
                      </Button>
                    )}
                    {fixable && <Button size="sm" variant="secondary" disabled={locked} onClick={() => setFix(r.work_date)}>{t("att.requestFix")}</Button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3 text-center">
        <Button variant="ghost" size="sm" disabled={locked} onClick={() => setFix(today)}>{t("att.requestFixOther")}</Button>
      </div>
      <MyOt ym={ym} />
      {corrs.some((c) => c.status !== "pending") && (
        <details className="mt-3 rounded-[20px] bg-white p-3.5 ring-1 ring-line">
          <summary className="cursor-pointer font-semibold">{t("att.fixHistory")}</summary>
          <ul className="mt-2 divide-y divide-line">
            {corrs
              .filter((c) => c.status !== "pending")
              .map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-2 text-[14px]">
                  <span className="min-w-0 flex-1">
                    {t("att.fixLine", { day: fmt.day(c.work_date), in: hhmm(c.check_in), out: hhmm(c.check_out) })}
                    {c.decision_note && <span className="block text-muted">{t("att.note", { note: c.decision_note })}</span>}
                  </span>
                  <Badge tone={CORRECTION_STATUS[c.status].tone}>{t(`corr.${c.status}` as MsgKey)}</Badge>
                </li>
              ))}
          </ul>
        </details>
      )}

      {ecomFor && (
        <EcomTimeModal
          target={ecomFor}
          onClose={() => setEcomFor(null)}
          onDone={(text) => {
            setEcomFor(null);
            setMsg({ tone: "success", text: ecomFor.justOut ? `${ecomFor.justOut} · ${text}` : text });
            loadEcom();
          }}
        />
      )}
      {fix && (
        <CorrectionModal
          date={fix}
          onClose={() => setFix(null)}
          onDone={(text) => {
            setFix(null);
            setMsg({ tone: "success", text });
            load();
          }}
        />
      )}
    </AppShell>
  );
}
