"use client";

// หน้าหลัก: งาน ECOM ที่หัวหน้ามอบหมายให้ฉัน ตั้งแต่วันนี้ถึง 14 วันข้างหน้า (ไม่มี = ไม่แสดง)
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { ecomOf } from "@/lib/my-data";
import { ECOM_COLOR, ecomTextKey } from "@/lib/shift-ecom";
import { addDays, todayIso } from "@/lib/shifts";
import { useI18n } from "@/i18n";

export function MyEcom() {
  const { profile: me, demo, viewAs } = useApp();
  const { t, fmt } = useI18n();
  const today = todayIso();
  const [list, setList] = useState<[string, string][]>([]);

  useEffect(() => {
    const dates = Array.from({ length: 14 }, (_, i) => addDays(today, i));
    if (demo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- โหมดดูดีไซน์
      setList(demo.previewEcom(dates).filter((x) => x.user_id === "preview-me").map((x) => [x.work_date, x.task]));
      return;
    }
    let live = true;
    ecomOf(viewAs, me.id, dates[0], dates[dates.length - 1]).then((m) => live && setList([...m]));
    return () => {
      live = false;
    };
  }, [demo, me.id, today, viewAs]);

  if (!list.length) return null;
  const text = (task: string) => {
    const k = ecomTextKey(task);
    return k ? t(k) : task;
  };
  return (
    <Link href="/my-shifts" className="mb-2.5 block rounded-[18px] px-4 py-3" style={{ background: ECOM_COLOR.bg }}>
      <p className="text-[14px] font-semibold text-ink">{t("ec.title")}</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {list.map(([d, task]) => (
          <li key={d} className={`font-bold ${d === today ? "text-[19px]" : "text-[16px]"}`} style={{ color: ECOM_COLOR.text }}>
            {d === today ? t("ec.today") : fmt.day(d)} · {text(task)}
          </li>
        ))}
      </ul>
    </Link>
  );
}
