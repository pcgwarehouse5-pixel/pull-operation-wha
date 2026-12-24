"use client";

// เตือนให้เพิ่มลายเซ็น: ขึ้นทุกครั้งที่เปิดแอป (รวมสลับกลับมาหลังพักแอปไว้เกิน 5 นาที) จนกว่าจะบันทึก
// กด "ไว้ทีหลัง" ได้ เพื่อไม่ให้ขวางการลงเวลา · ผู้จัดการฝ่ายขึ้นไป (ไม่ลงเวลา) และโหมดดูในมุมมองพนักงาน ไม่ขึ้น
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/components/AuthProvider";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { Button } from "@/components/ui";
import { useI18n } from "@/i18n";
import { loadMySignature, setSignLater, signLater } from "@/lib/my-signature";
import { noTimekeeping } from "@/lib/types";
import { SignatureForm } from "./SignatureForm";

const REOPEN_MS = 5 * 60_000;

export function SignaturePrompt() {
  const { profile, viewAs, preview } = useApp();
  const { t } = useI18n();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const uid = profile.id;
  const skip = !!viewAs || noTimekeeping(profile.role) || pathname === "/change-password";

  useEffect(() => {
    if (skip) return;
    let live = true;
    let hiddenAt = 0;
    const check = () => {
      if (signLater(uid)) return;
      loadMySignature(uid, preview)
        .then((s) => live && setOpen(!s))
        .catch(() => {}); // เน็ตหลุด: ไม่ขวางการใช้งาน รอบหน้าถามใหม่
    };
    const onVisible = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > REOPEN_MS) {
        setSignLater(null);
        check();
      }
    };
    check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [skip, uid, preview]);

  if (skip || !open) return null;
  const later = () => {
    setSignLater(uid);
    setOpen(false);
  };
  return (
    // ไม่ปิดเมื่อแตะพื้นหลัง: มือหลุดกรอบตอนเซ็นแล้วหน้าต่างจะได้ไม่หาย
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[#0b1433]/65 sm:items-center sm:p-4 print:hidden" role="dialog" aria-modal="true" aria-label={t("sg.title")}>
      <div className="max-h-[94dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[28px] bg-paper p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-[28px] sm:p-5">
        <div className="mb-2 flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold text-brand">{t("sg.title")}</h2>
          <LanguageSwitch />
        </div>
        <p className="mb-3 text-[15px]">{t("sg.why")}</p>
        <SignatureForm
          onSaved={() => setOpen(false)}
          secondary={<Button size="lg" variant="ghost" className="w-full sm:w-auto" onClick={later}>{t("sg.later")}</Button>}
        />
      </div>
    </div>
  );
}
