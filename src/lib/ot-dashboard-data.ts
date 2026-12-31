"use client";

// ข้อมูลของ Dashboard OT: ดึงจาก warehouse_ot ทีละก้อนเล็ก (ครบทุกแถว) แล้วจำไว้ในหน่วยความจำ 5 นาที เพื่อให้หน้าภาพรวมกับหน้ารายตำแหน่งใช้ร่วมกัน
// ฐานข้อมูลตรวจสิทธิ์ทุกครั้ง: หัวหน้าเห็นเฉพาะคลังที่ดูแล · ไม่ดึงชื่อพนักงาน (PDPA) จนกว่าจะกดดูรายคน
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useApp } from "@/components/AuthProvider";
import { DEFAULT_LIMITS, otChunks, type OtDashRow, type OtLimits, type OtPerson, type PeriodKey } from "./ot-dashboard";
import { errText, fetchAll, sb } from "./supabase";
import { settingAt } from "./timesheet";
import { isGlobal, type Warehouse } from "./types";

// ---------- ตัวเลือกที่ใช้ร่วมกันทั้ง 2 หน้า ----------
export type OtView = {
  period: PeriodKey;
  custom: { from: string; to: string } | null;
  wh: string; // "" = ทุกคลัง
  position: string; // ตำแหน่งที่กรองในหน้าภาพรวม
  detail: string; // ตำแหน่งที่เปิดดูในหน้ารายตำแหน่ง
  focus: "" | "over" | "near" | "rising";
};
const START: OtView = { period: "month", custom: null, wh: "", position: "", detail: "", focus: "" };
let view = START;
const listeners = new Set<() => void>();
export function setOtView(patch: Partial<OtView>) {
  view = { ...view, ...patch };
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const useOtView = () => useSyncExternalStore(subscribe, () => view, () => START);

/** คลังที่คนนี้ดู OT ได้ (เหมือนหน้าอนุมัติ OT) */
export function useOtWarehouses(): Warehouse[] {
  const { profile: me, warehouses, myWarehouseIds } = useApp();
  return useMemo(() => warehouses.filter((w) => w.is_active && (isGlobal(me.role) || myWarehouseIds.includes(w.id))), [warehouses, me.role, myWarehouseIds]);
}

// ---------- แถว OT ----------
const COLS = "user_id,work_date,day_type,normal_hours,normal_rate,ot_hours,ot_rate,sun_ot_hours,sun_ot_rate,approval,first_in,employee_code,position,employment_type";
const KEEP_MS = 5 * 60_000;
const MAX_CALLS = 6; // เรียกฐานข้อมูลพร้อมกันไม่เกินนี้
type Entry = { at: number; rows: Promise<OtDashRow[]> };
const cache = new Map<string, Entry>();
let running = 0;
const queue: (() => void)[] = [];

async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (running >= MAX_CALLS) await new Promise<void>((go) => queue.push(go));
  else running += 1;
  try {
    return await job();
  } finally {
    const next = queue.shift();
    if (next) next(); // ส่งคิวต่อโดยไม่คืนที่ว่าง
    else running -= 1;
  }
}

function chunk(uid: string, wh: string, from: string, to: string): Entry {
  const key = `${uid}|${wh}|${from}|${to}`;
  const old = cache.get(key);
  if (old && Date.now() - old.at < KEEP_MS) return old;
  const rows = limited(() =>
    fetchAll<Omit<OtDashRow, "wh">>((f, t) => sb().rpc("warehouse_ot", { p_wh: wh, p_from: from, p_to: to }).select(COLS).order("user_id").order("work_date").range(f, t)),
  ).then((list) => list.map((r) => ({ ...r, wh })));
  const entry = { at: Date.now(), rows };
  cache.set(key, entry);
  rows.catch(() => cache.get(key) === entry && cache.delete(key)); // ดึงไม่สำเร็จ: ไม่จำไว้ กดโหลดใหม่ได้
  return entry;
}

/** แถว OT ของหลายคลังตั้งแต่ from ถึง to (รวมส่วนเกินของก้อนหัวท้าย ผู้ใช้ต้องกรองวันเอง) · null = กำลังโหลด */
export function useOtRows(whs: Warehouse[], from: string, to: string, today: string, stamp: number) {
  const { profile, demo } = useApp();
  const ids = whs.map((w) => w.id).join(",");
  const key = `${profile.id}|${ids}|${from}|${to}|${today}|${stamp}`;
  const [got, setGot] = useState<{ key: string; rows: OtDashRow[]; at: number; err: string } | null>(null);
  useEffect(() => {
    let live = true;
    if (!ids) return;
    const list = ids.split(",").flatMap((wh) => otChunks(from, to).filter((c) => c.from <= today).map((c) => ({ wh, from: c.from, to: c.to < today ? c.to : today })));
    const load = async () => {
      if (demo) return { rows: list.flatMap((c) => demo.previewOtRows(c.wh, c.from, c.to)), at: Date.now() };
      const entries = list.map((c) => chunk(profile.id, c.wh, c.from, c.to));
      const parts = await Promise.all(entries.map((e) => e.rows));
      return { rows: parts.flat(), at: Math.min(Date.now(), ...entries.map((e) => e.at)) };
    };
    load()
      .then((x) => live && setGot({ key, ...x, err: "" }))
      .catch((e) => live && setGot({ key, rows: [], at: 0, err: errText(e) }));
    return () => {
      live = false;
    };
  }, [key, ids, from, to, today, demo, profile.id]);
  const now = got?.key === key ? got : null;
  return { rows: now && !now.err ? now.rows : null, at: now?.at || null, err: now?.err ?? "" };
}

/** ล้างที่จำไว้ แล้วดึงใหม่ทั้งหมด */
export function useOtRefresh() {
  const [stamp, setStamp] = useState(0);
  const refresh = useCallback(() => {
    cache.clear();
    setStamp((s) => s + 1);
  }, []);
  return { stamp, refresh };
}

// ---------- ทะเบียนพนักงาน (ตัวหาร) และค่าตั้ง ----------
type Base = { people: OtPerson[]; limits: (date: string) => OtLimits; goLive: string | null };

/** คนที่ยังทำงานและอยู่ในตารางกะ (นับแบบเดียวกับ Dashboard 1) · เกณฑ์ต่อสัปดาห์ · วันเริ่มใช้ลงเวลาในแอป */
export function useOtBase(whs: Warehouse[], today: string, stamp: number) {
  const { demo } = useApp();
  const ids = whs.map((w) => w.id).join(",");
  const [base, setBase] = useState<Base | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    if (!ids) return;
    const load = async (): Promise<Base> => {
      if (demo) return { people: demo.previewOtPeople(ids.split(",")), limits: () => DEFAULT_LIMITS, goLive: null };
      type P = { id: string; warehouse_id: string; employee_code: string; position: string | null; employment_type: string | null; hire_date: string | null };
      const [people, sets] = await Promise.all([
        fetchAll<P>((f, t) =>
          sb().from("profiles").select("id,warehouse_id,employee_code,position,employment_type,hire_date").in("warehouse_id", ids.split(",")).eq("status", "active").eq("exclude_from_shift", false).order("id").range(f, t),
        ),
        sb().from("app_settings").select("key,effective_from,value").in("key", ["ot.week_limit_hours", "ot.week_near_hours", "attendance.go_live_date"]),
      ]);
      if (sets.error) throw sets.error;
      const rows = (sets.data ?? []) as { key: string; effective_from: string; value: unknown }[];
      const at = (key: string, date: string) => settingAt(rows.filter((r) => r.key === key), date);
      const live = at("attendance.go_live_date", today);
      return {
        people: people.map((p) => ({ id: p.id, wh: p.warehouse_id, code: p.employee_code, position: p.position, employment_type: p.employment_type, hire_date: p.hire_date })),
        limits: (date) => ({ limit: Number(at("ot.week_limit_hours", date)) || DEFAULT_LIMITS.limit, near: Number(at("ot.week_near_hours", date)) || DEFAULT_LIMITS.near }),
        goLive: typeof live === "string" ? live : null,
      };
    };
    load()
      .then((b) => {
        if (!live) return;
        setBase(b);
        setErr("");
      })
      .catch((e) => live && setErr(errText(e)));
    return () => {
      live = false;
    };
  }, [ids, today, stamp, demo]);
  return { base, err };
}

/** ชื่อพนักงาน 1 คน (ดึงเมื่อกดดูรายคนเท่านั้น) */
export async function loadOtName(id: string): Promise<string> {
  const { data } = await sb().from("profiles").select("first_name_th,last_name_th,nickname").eq("id", id).maybeSingle();
  if (!data) return "";
  return [data.first_name_th, data.last_name_th].filter(Boolean).join(" ") + (data.nickname ? ` (${data.nickname})` : "");
}
