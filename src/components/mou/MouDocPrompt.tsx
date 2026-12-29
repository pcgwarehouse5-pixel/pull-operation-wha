"use client";

// เอกสารใกล้หมดอายุ (พนักงาน MOU): เด้งทุกครั้งที่เปิดแอป รวมสลับกลับมาหลังพักแอปไว้เกิน 5 นาที
// จะเด้งกี่วันและเมื่อไร ฐานข้อมูลเป็นคนตัดสิน (my_mou_docs · 0064) · ปิดได้ ไม่ขวางการลงเวลา
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/components/AuthProvider";
import { Puinun } from "@/components/Puinun";
import { Button } from "@/components/ui";
import { my } from "@/i18n/my";
import { th } from "@/i18n/th";
import { isMou, loadMyMouDocs, type MyMouDoc } from "@/lib/mou-docs";
import { MyDocItem, MyTh } from "./MyMouDocs";

const REOPEN_MS = 5 * 60_000;
// ปิดแล้วไม่เด้งซ้ำตอนเปลี่ยนหน้า จนกว่าจะเปิดแอปครั้งใหม่
const KEY = "wha-mou-docs-shown";
const shown = (uid: string) => {
  try {
    return sessionStorage.getItem(KEY) === uid;
  } catch {
    return false;
  }
};
const setShown = (uid: string | null) => {
  try {
    if (uid) sessionStorage.setItem(KEY, uid);
    else sessionStorage.removeItem(KEY);
  } catch {}
};

export function MouDocPrompt() {
  const { profile, viewAs } = useApp();
  const pathname = usePathname();
  if (viewAs || !isMou(profile) || pathname === "/change-password") return null;
  return <Prompt uid={profile.id} />;
}

function Prompt({ uid }: { uid: string }) {
  const { demo } = useApp();
  const [docs, setDocs] = useState<MyMouDoc[]>([]);

  useEffect(() => {
    let live = true;
    let hiddenAt = 0;
    const check = () => {
      if (shown(uid)) return;
      loadMyMouDocs(true, demo)
        .then((d) => live && setDocs(d.filter((x) => x.popup)))
        .catch(() => {}); // เน็ตหลุด: รอบหน้าลองใหม่
    };
    const onVisible = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > REOPEN_MS) {
        setShown(null);
        check();
      }
    };
    check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [uid, demo]);

  if (!docs.length) return null;
  const done = docs.every((d) => !d.popup);
  const close = () => {
    setShown(uid);
    setDocs([]);
  };
  return (
    <div className="fixed inset-0 z-[77] flex items-end justify-center bg-[#0b1433]/65 sm:items-center sm:p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="mou-doc-title">
      <div className="flex max-h-[94dvh] w-full max-w-lg flex-col rounded-t-[28px] bg-paper sm:rounded-[28px]">
        <div className="flex items-end gap-2 rounded-t-[28px] bg-sky pr-4 pl-2">
          <Puinun pose="docs" height={104} className="-mb-px" />
          <h2 id="mou-doc-title" className="min-w-0 flex-1 py-3 text-[19px] font-bold text-brand"><MyTh k="md.title" thClass="text-[15px] font-semibold" /></h2>
        </div>
        <ul className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-4">
          {docs.map((d) => (
            <li key={d.type}><MyDocItem d={d} onReplied={(n) => setDocs((x) => x.map((o) => (o.type === n.type ? n : o)))} /></li>
          ))}
        </ul>
        <div className="border-t border-line p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <Button size="lg" variant={done ? "primary" : "secondary"} className="w-full" onClick={close}>
            <span className="flex flex-wrap items-center justify-center gap-x-2">
              <span lang="my">{my[done ? "md.close" : "md.later"]}</span>
              <span lang="th" className="text-[14px] font-normal opacity-80">{th[done ? "md.close" : "md.later"]}</span>
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}
