"use client";

// ลายเซ็นของผู้ใช้ที่ล็อกอินอยู่: โหลดครั้งเดียวต่อการเปิดแอป (จำในหน่วยความจำ) · บันทึก/ลบผ่านฟังก์ชันในฐานข้อมูล
import { sb } from "./supabase";
import type { Signature } from "./signature";

let cache: { uid: string; sig: Promise<Signature | null> } | null = null;

export function loadMySignature(uid: string, demo: boolean): Promise<Signature | null> {
  if (cache?.uid === uid) return cache.sig;
  const sig = demo
    ? Promise.resolve(null)
    : (async () => {
        const { data, error } = await sb().from("employee_signatures").select("path,width,height").eq("user_id", uid).maybeSingle();
        if (error) throw error;
        return data as Signature | null;
      })();
  cache = { uid, sig };
  sig.catch(() => {
    if (cache?.sig === sig) cache = null; // โหลดไม่สำเร็จ: ครั้งหน้าลองใหม่
  });
  return sig;
}

export async function saveMySignature(uid: string, s: Signature, demo: boolean): Promise<void> {
  if (!demo) {
    const { error } = await sb().rpc("save_my_signature", { p_path: s.path, p_width: s.width, p_height: s.height });
    if (error) throw error;
  }
  cache = { uid, sig: Promise.resolve(s) };
}

export async function removeMySignature(uid: string, demo: boolean): Promise<void> {
  if (!demo) {
    const { error } = await sb().rpc("remove_my_signature");
    if (error) throw error;
  }
  cache = { uid, sig: Promise.resolve(null) };
}

// "ไว้ทีหลัง" = ไม่เตือนซ้ำจนกว่าจะเปิดแอปครั้งใหม่
const LATER_KEY = "wha-sign-later";
export function signLater(uid: string): boolean {
  try {
    return sessionStorage.getItem(LATER_KEY) === uid;
  } catch {
    return false;
  }
}
export function setSignLater(uid: string | null) {
  try {
    if (uid) sessionStorage.setItem(LATER_KEY, uid);
    else sessionStorage.removeItem(LATER_KEY);
  } catch {}
}
