"use client";

// เวลาไปทำงาน Ecom ของคุมรับ-คุมจ่าย: ถามหลังลงเวลาออก (เวลาออกบันทึกแล้วก่อนถามเสมอ) และแก้ย้อนหลังได้
// Warehouse Ops ใช้หักออกจากชั่วโมงทำงานตอนคิด Performance · ไม่กระทบเวลาเข้า-ออก OT หรือค่าแรง
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../AuthProvider";
import { Icon } from "../Icon";
import { Alert, Button, Modal, inputCls } from "../ui";
import { sb } from "@/lib/supabase";
import { localizeError, useI18n } from "@/i18n";
import { todayIso } from "@/lib/shifts";
import { MAX_RANGES, canLogEcom, minutesOf, resolveEcom, toRange, type EcomRange, type EcomRow } from "@/lib/ecom-time";

/** คนนี้ไปทำงาน Ecom ได้ไหม (คลังและตำแหน่งตามค่าตั้งค่า shifts.ecom) · ระหว่างโหลด/อ่านไม่ได้ = ไม่แสดง */
export function useCanLogEcom(): (warehouseId: string | null, position: string | null) => boolean {
  const { warehouses, demo } = useApp();
  const [rule, setRule] = useState<unknown>(null);
  useEffect(() => {
    if (demo) return;
    let alive = true;
    sb()
      .from("app_settings").select("value").eq("key", "shifts.ecom").lte("effective_from", todayIso())
      .order("effective_from", { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => alive && setRule((data as { value?: unknown } | null)?.value ?? null));
    return () => { alive = false; };
  }, [demo]);
  return useMemo(() => {
    const r = demo ? demo.PREVIEW_ECOM_TIME_RULE : rule;
    return (wh, position) => canLogEcom(r, warehouses.find((w) => w.id === wh)?.code, position);
  }, [demo, rule, warehouses]);
}

/** "13:00–15:00, 16:00–16:30 (2 ชม. 30 น.)" */
export function EcomLine({ rows }: { rows: EcomRow[] }) {
  const { t } = useI18n();
  const n = minutesOf(rows);
  const list = [...rows].sort((a, b) => a.start_at.localeCompare(b.start_at)).map((r) => { const x = toRange(r); return `${x.from}–${x.to}`; });
  return <>{t("et.line", { times: list.join(", "), h: Math.floor(n / 60), m: Math.round(n % 60) })}</>;
}

export type EcomTarget = { date: string; firstIn: string; lastOut: string | null; saved: EcomRow[]; assigned?: boolean; justOut?: string; userId?: string; who?: string };

export function EcomTimeModal({ target, onClose, onDone }: { target: EcomTarget; onClose: () => void; onDone: (text: string) => void }) {
  const { demo, viewAs } = useApp();
  const { t, fmt } = useI18n();
  const { date, firstIn, lastOut, saved } = target;
  const [went, setWent] = useState(saved.length > 0 || !!target.assigned);
  const [ranges, setRanges] = useState<EcomRange[]>(() => (saved.length ? saved.map(toRange) : [{ from: "", to: "" }]));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [openedAt] = useState(() => Date.now()); // ยังไม่ลงเวลาออก = นับถึงตอนนี้
  const end = lastOut ?? openedAt;
  const total = went ? minutesOf(resolveEcom(ranges, date, firstIn, end).rows) : 0;
  const set = (i: number, patch: Partial<EcomRange>) => {
    setErr("");
    setRanges(ranges.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  };

  async function save() {
    const list = went ? ranges : [];
    const { error: bad } = resolveEcom(list, date, firstIn, end);
    if (bad) return setErr(t(`et.err.${bad}`, { in: fmt.time(firstIn), out: fmt.time(new Date(end).toISOString()) }));
    if (!list.length && !saved.length) return onClose(); // ไม่ได้ไป และไม่มีของเดิมให้ลบ
    if (demo) return onDone(t("common.demoNotSaved"));
    setBusy(true);
    const { error } = await sb().rpc("set_ecom_worktimes", { p_date: date, p_ranges: list, p_user: target.userId ?? null });
    setBusy(false);
    if (error) return setErr(localizeError(error.message, t));
    onDone(t(list.length ? "et.saved" : "et.cleared"));
  }

  return (
    <Modal title={target.who ? t("et.titleFor", { name: target.who }) : t("et.title")} onClose={onClose}>
      {target.justOut && <div className="-mt-1 mb-3"><Alert tone="success">{target.justOut}</Alert></div>}
      <p className="mb-3 text-[15px] text-muted">
        {t("et.window", { day: fmt.day(date), in: fmt.time(firstIn), out: lastOut ? fmt.time(lastOut) : t("et.now") })}
      </p>
      <label className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 ring-2 ${went ? "bg-sky ring-brand" : "bg-white ring-line"}`}>
        <input type="checkbox" className="h-7 w-7 shrink-0 accent-brand" checked={went} onChange={(e) => { setErr(""); setWent(e.target.checked); }} />
        <span className="text-[17px] font-bold text-ink">{t("et.tick")}</span>
      </label>
      {went && (
        <div className="mt-3 space-y-2.5">
          {ranges.map((r, i) => (
            <div key={i} className="flex items-end gap-2">
              {(["from", "to"] as const).map((k) => (
                <label key={k} className="min-w-0 flex-1">
                  <span className="mb-1 block text-[14px] font-semibold text-ink">{t(`et.${k}`)}</span>
                  <input type="time" className={`${inputCls} num !px-2.5`} value={r[k]} onChange={(e) => set(i, { [k]: e.target.value })} />
                </label>
              ))}
              {ranges.length > 1 && (
                <button type="button" aria-label={t("et.remove")} onClick={() => { setErr(""); setRanges(ranges.filter((_, k) => k !== i)); }} className="grid h-12 w-11 shrink-0 place-items-center rounded-xl text-bad hover:bg-bad/5">
                  <Icon name="close" size={22} />
                </button>
              )}
            </div>
          ))}
          <div className="flex min-h-11 items-center justify-between gap-2">
            {ranges.length < MAX_RANGES ? (
              <Button variant="ghost" size="sm" className="!px-1" onClick={() => setRanges([...ranges, { from: "", to: "" }])}>+ {t("et.add")}</Button>
            ) : <span />}
            {total > 0 && <span className="num text-right text-[15px] font-semibold text-brand">{t("et.total", { h: Math.floor(total / 60), m: Math.round(total % 60) })}</span>}
          </div>
        </div>
      )}
      <p className="mt-3 text-[13px] text-muted">{t("et.note")}</p>
      {err && <div className="mt-3"><Alert tone="error">{err}</Alert></div>}
      <div className="mt-4 flex gap-2">
        {!target.justOut && <Button variant="secondary" className="flex-1" onClick={onClose}>{t("common.cancel")}</Button>}
        <Button className="flex-1" onClick={save} disabled={busy || !!viewAs}>{t(busy ? "et.saving" : went ? "common.save" : "et.didNotGo")}</Button>
      </div>
    </Modal>
  );
}
