"use client";

// มีใบเตือนที่ยังไม่เซ็นรับทราบ: เด้งให้อ่านทีละใบ · กด "ไว้ทีหลัง" ได้ ไม่ขวางการลงเวลา (เปิดแอปครั้งใหม่จะเด้งอีก)
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/components/AuthProvider";
import { NOTES_NEW } from "@/components/NotificationBell";
import { WARNINGS_CHANGED, loadMyWarnings, setWarningLater, unsigned, warningLater, type WarningLetter } from "@/lib/my-warnings";
import { WarningDialog } from "./WarningDialog";

export function WarningPrompt() {
  const { modules, viewAs } = useApp();
  const pathname = usePathname();
  if (viewAs || !modules.includes("pull") || pathname === "/change-password") return null;
  return <Prompt />;
}

function Prompt() {
  const { profile, demo } = useApp();
  const uid = profile.id;
  const [rows, setRows] = useState<WarningLetter[]>([]);
  const check = useCallback((fresh: boolean) => {
    if (warningLater(uid)) return;
    loadMyWarnings(uid, demo, fresh).then((r) => setRows(unsigned(r))).catch(() => {}); // เน็ตหลุด: รอบหน้าลองใหม่
  }, [uid, demo]);
  useEffect(() => {
    const reload = () => check(true);
    const same = () => check(false);
    same();
    window.addEventListener(NOTES_NEW, reload);
    window.addEventListener(WARNINGS_CHANGED, same);
    return () => {
      window.removeEventListener(NOTES_NEW, reload);
      window.removeEventListener(WARNINGS_CHANGED, same);
    };
  }, [check]);

  const first = rows[0];
  if (!first) return null;
  const close = () => {
    // ปิดหลังเซ็นสำเร็จ: WARNINGS_CHANGED อัปเดตรายการให้แล้ว · ปิดโดยไม่เซ็น = ไว้ทีหลังทั้งหมด
    void loadMyWarnings(uid, demo).then((r) => {
      if (unsigned(r).some((l) => l.id === first.id)) {
        setWarningLater(uid);
        setRows([]);
      }
    });
  };
  return <WarningDialog key={first.id} letter={first} onClose={close} />;
}
