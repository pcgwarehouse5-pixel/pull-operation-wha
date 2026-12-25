"use client";

// รายการความผิดพลาด 1 รายการ แสดงไทยและพม่าพร้อมกันเสมอ (ไม่ขึ้นกับภาษาที่เลือก)
import type { ReactNode } from "react";
import { makeFmt, useI18n } from "@/i18n";
import { my } from "@/i18n/my";
import { th, type MsgKey } from "@/i18n/th";
import type { Mistake } from "@/lib/my-mistakes";
import type { DropdownOption } from "@/lib/types";

const TH = makeFmt("th");
const MY = makeFmt("my");

/** ข้อความภาษาที่กำหนด ไม่ขึ้นกับภาษาของแอป */
export const say = (lang: "th" | "my", k: MsgKey) => (lang === "th" ? th : my)[k];

/** ข้อความเดียวกันสองภาษา: ไทยบรรทัดบน พม่าบรรทัดล่าง */
export function Both({ k, className = "", myClass = "" }: { k: MsgKey; className?: string; myClass?: string }) {
  return (
    <>
      <span className={`block ${className}`} lang="th">{th[k]}</span>
      <span className={`block ${className} ${myClass}`} lang="my">{my[k]}</span>
    </>
  );
}

export function MistakeItem({ m, causes, status }: { m: Mistake; causes: DropdownOption[] | undefined; status?: ReactNode }) {
  const { t } = useI18n();
  const burmese = causes?.find((o) => o.value === m.cause)?.extra.my;
  return (
    <div className="rounded-[18px] bg-white p-3.5 ring-1 ring-line">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[17px] leading-snug font-bold" lang="th">{m.cause}</p>
          <p className="mt-0.5 text-[16px] leading-relaxed font-semibold" lang="my">{burmese ? String(burmese) : my["mk.askLead"]}</p>
        </div>
        {status && <span className="shrink-0">{status}</span>}
      </div>
      <dl className="mt-2 grid gap-x-6 gap-y-1 border-t border-line pt-2 text-[14px] sm:flex sm:flex-wrap">
        <div className="flex gap-1.5">
          <dt className="shrink-0 text-muted">{t("mk.date")}</dt>
          <dd className="font-semibold"><span lang="th">{TH.date(m.incident_date)}</span> · <span lang="my">{MY.date(m.incident_date)}</span></dd>
        </div>
        {m.queue_no && (
          <div className="flex gap-1.5">
            <dt className="shrink-0 text-muted">{t("mk.queue")}</dt>
            <dd className="num font-semibold break-all">{m.queue_no}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
