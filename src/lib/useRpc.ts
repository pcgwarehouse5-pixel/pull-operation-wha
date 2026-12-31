"use client";

// ดึงข้อมูลสรุปจากฟังก์ชันในฐานข้อมูลจนครบทุกแถว (หน้ารายงานและ Dashboard ใช้ร่วมกัน) · โหมดดูดีไซน์ใช้ข้อมูลสมมติ
import { useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { fetchRpcAll } from "./fetch-pages";
import { errText, sb } from "./supabase";

/** order = คอลัมน์ที่ใช้เรียงแถว รวมกันแล้วต้องไม่ซ้ำ (ใช้ต่อหน้าเมื่อเกิน 1,000 แถว) */
export function useRpc<T>(fn: string, args: Record<string, unknown>, order: readonly string[], demoRows: () => T[]) {
  const { demo } = useApp();
  const [rows, setRows] = useState<T[] | null>(null);
  const [err, setErr] = useState("");
  const key = JSON.stringify(args);
  const cols = order.join(",");
  useEffect(() => {
    let live = true; // เปลี่ยนเดือน/คลังระหว่างโหลด: ทิ้งผลของรอบเก่า ไม่ให้ยอดผิดเดือนมาแสดงแทน
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ล้างของเดิมแล้วโหลดใหม่จาก Supabase ตอนเปลี่ยนเงื่อนไข
    setRows(null);
    setErr("");
    if (demo) {
      setRows(demoRows());
      return;
    }
    // ดึงไม่ครบทุกหน้า = แจ้งข้อผิดพลาด ไม่แสดงยอดบางส่วน
    fetchRpcAll<T>(sb(), fn, JSON.parse(key), cols.split(","))
      .then((list) => live && setRows(list))
      .catch((e) => {
        if (!live) return;
        setErr(errText(e));
        setRows([]);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- demoRows เป็นค่าคงที่ของแต่ละรายงาน
  }, [demo, fn, key, cols]);
  return { rows, err };
}
