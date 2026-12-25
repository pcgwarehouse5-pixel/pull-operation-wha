"use client";

// มีบันทึกการทำงานผิดพลาดที่ยังไม่รับทราบ: เด้งให้อ่านและกด "รับทราบ" (ไทย + พม่าพร้อมกัน)
// ขึ้นตอนเปิดแอป ตอนกลับมาที่แอป และเมื่อกระดิ่งมีเรื่องใหม่ (ภายในประมาณ 1 นาที) · ไม่บอกว่าใครเป็นคนลง
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/components/AuthProvider";
import { NOTES_NEW } from "@/components/NotificationBell";
import { Puinun } from "@/components/Puinun";
import { Alert, Button } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import { MISTAKES_CHANGED, ackMistakes, loadMyMistakes, unacked, type Mistake } from "@/lib/my-mistakes";
import { errText } from "@/lib/supabase";
import { useOptions } from "@/lib/useOptions";
import { Both, MistakeItem, say } from "./MistakeItem";

export function MistakePrompt() {
  const { modules, viewAs } = useApp();
  const pathname = usePathname();
  // โหมดดูแทนพนักงานกดรับทราบแทนไม่ได้ จึงไม่ขึ้น · หน้าร้านไม่มีข้อมูลชุดนี้
  if (viewAs || !modules.includes("pull") || pathname === "/change-password") return null;
  return <Prompt />;
}

function Prompt() {
  const { profile, demo } = useApp();
  const uid = profile.id;
  const [rows, setRows] = useState<Mistake[]>([]);

  const check = useCallback(
    (fresh: boolean) => loadMyMistakes(uid, demo, fresh).then((r) => setRows(unacked(r))).catch(() => {}), // เน็ตหลุด: รอบหน้าลองใหม่
    [uid, demo],
  );
  useEffect(() => {
    const reload = () => void check(true);
    const same = () => void check(false);
    const onVisible = () => document.visibilityState === "visible" && reload();
    same();
    window.addEventListener(NOTES_NEW, reload);
    window.addEventListener(MISTAKES_CHANGED, same);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(NOTES_NEW, reload);
      window.removeEventListener(MISTAKES_CHANGED, same);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check]);

  return rows.length ? <Dialog rows={rows} onLater={() => setRows([])} /> : null;
}

function Dialog({ rows, onLater }: { rows: Mistake[]; onLater: () => void }) {
  const { profile, demo } = useApp();
  const { t } = useI18n();
  const causes = useOptions(["mistake_cause"]).mistake_cause;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function ack() {
    setBusy(true);
    setErr("");
    try {
      await ackMistakes(profile.id, rows.map((r) => r.id), demo);
    } catch (e) {
      setErr(localizeError(errText(e), t));
    }
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-[75] flex items-end justify-center bg-[#0b1433]/65 sm:items-center sm:p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="mistake-title">
      <div className="flex max-h-[94dvh] w-full max-w-lg flex-col rounded-t-[28px] bg-paper sm:rounded-[28px]">
        <div className="flex items-end gap-2 rounded-t-[28px] bg-sky pr-4 pl-2">
          <Puinun pose="oops" height={96} className="-mb-px" />
          <h2 id="mistake-title" className="min-w-0 flex-1 py-3 text-[19px] leading-snug font-bold text-brand">
            <Both k="mk.popTitle" myClass="text-[17px] !leading-relaxed" />
          </h2>
        </div>
        <ul className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-4">
          {rows.map((m) => <li key={m.id}><MistakeItem m={m} causes={causes} /></li>)}
        </ul>
        <div className="border-t border-line p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <p className="mb-3 text-[13px] leading-relaxed text-muted"><Both k="mk.ackNote" /></p>
          {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
          <Button size="lg" className="w-full" onClick={ack} disabled={busy}>
            <span className="flex flex-wrap items-center justify-center gap-x-2">
              <span lang="th">{busy ? t("common.saving") : say("th", "mk.ack")}</span>
              {!busy && <span lang="my">· {say("my", "mk.ack")}</span>}
            </span>
          </Button>
          {/* บันทึกไม่ได้ (เช่น เน็ตหลุด) ต้องไม่ขังไว้ ยังลงเวลาได้ */}
          {err && <Button variant="ghost" className="mt-2 w-full" onClick={onLater}>{t("mk.later")}</Button>}
        </div>
      </div>
    </div>
  );
}
