"use client";

// ใบเตือนของฉัน: ฐานข้อมูลนี้รู้แค่ "มีใบเตือนไหม" (migration 0063) · เนื้อหาขอจาก Warehouse Ops เฉพาะเมื่อมีใบเตือนจริง
import { ackMistakes } from "./my-mistakes";
import type { PreviewData } from "./preview";
import type { Signature } from "./signature";
import { api, sb } from "./supabase";

export type WarningLetter = {
  id: string; mistakeId: string | null; no: number; name: string; level: "verbal" | "written"; levelText: string; levelNo: number;
  hrCode: string; hrDetail: string; fact: string; body: string; points: number; date: string; time: string; issuedOn: string;
  issuedBy: string | null; issuedRole: string | null; ackedAt: string | null; paper: boolean; signature: Signature | null;
};

export const WARNINGS_CHANGED = "wha-warnings-changed";
type Demo = PreviewData | null;
let cache: { uid: string; rows: Promise<WarningLetter[]> } | null = null;

export function loadMyWarnings(uid: string, demo: Demo, fresh = false): Promise<WarningLetter[]> {
  if (cache?.uid === uid && (!fresh || demo)) return cache.rows;
  const rows = demo
    ? Promise.resolve(demo.PREVIEW_WARNINGS as WarningLetter[])
    : (async () => {
        const { data, error } = await sb().from("ops_warnings").select("id").eq("user_id", uid).limit(1);
        if (error) throw error;
        return data.length ? (await api<{ letters: WarningLetter[] }>("/api/warnings", "POST", { action: "view" })).letters : [];
      })();
  cache = { uid, rows };
  rows.catch(() => {
    if (cache?.rows === rows) cache = null; // โหลดไม่สำเร็จ: ครั้งหน้าลองใหม่
  });
  return rows;
}

/** แอป Warehouse Ops เปิดให้พนักงานคนนี้ใช้ใบเตือนแล้วหรือยัง (ถามเมื่อกดดูเท่านั้น) */
export async function warningsOpen(demo: Demo): Promise<boolean> {
  if (demo) return true;
  return (await api<{ open?: boolean }>("/api/warnings", "POST", { action: "view" })).open === true;
}

export async function acceptWarning(uid: string, letter: WarningLetter, sig: Signature, demo: Demo): Promise<void> {
  const before = await loadMyWarnings(uid, demo);
  if (!demo) await api("/api/warnings", "POST", { action: "ack", id: letter.id, ...sig });
  cache = { uid, rows: Promise.resolve(before.map((l) => (l.id === letter.id ? { ...l, ackedAt: new Date().toISOString(), signature: sig } : l))) };
  // เรื่องเดียวกันในรายการทำงานผิดพลาด: ไม่ต้องกดรับทราบซ้ำอีกรอบ (ไม่สำเร็จก็ไม่เป็นไร หน้าต่างเดิมจะถามเอง)
  if (letter.mistakeId) await ackMistakes(uid, [letter.mistakeId], demo).catch(() => {});
  window.dispatchEvent(new Event(WARNINGS_CHANGED));
}

export const unsigned = (rows: WarningLetter[]) => rows.filter((l) => !l.ackedAt);

// "ไว้ทีหลัง" = ไม่เด้งซ้ำจนกว่าจะเปิดแอปครั้งใหม่
const LATER_KEY = "wha-warning-later";
export function warningLater(uid: string): boolean {
  try {
    return sessionStorage.getItem(LATER_KEY) === uid;
  } catch {
    return false;
  }
}
export function setWarningLater(uid: string) {
  try {
    sessionStorage.setItem(LATER_KEY, uid);
  } catch {}
}
