"use client";

// ดึงข้อมูลสรุปจากฟังก์ชันในฐานข้อมูล (หน้ารายงานและ Dashboard ใช้ร่วมกัน) · โหมดดูดีไซน์ใช้ข้อมูลสมมติ
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { errText, sb } from "./supabase";

export function useRpc<T>(fn: string, args: Record<string, unknown>, demoRows: () => T[]) {
  const { demo } = useApp();
  const [rows, setRows] = useState<T[] | null>(null);
  const [err, setErr] = useState("");
  const key = JSON.stringify(args);
  const load = useCallback(async () => {
    setRows(null);
    setErr("");
    if (demo) return setRows(demoRows());
    const { data, error } = await sb().rpc(fn, JSON.parse(key));
    if (error) setErr(errText(error));
    setRows((data ?? []) as T[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- demoRows เป็นค่าคงที่ของแต่ละรายงาน
  }, [demo, fn, key]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปลี่ยนเงื่อนไข
    load();
  }, [load]);
  return { rows, err };
}
