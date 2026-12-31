"use client";

// คลังและเดือนที่เลือกในหน้ารายงาน: อยู่ใน layout จึงไม่หายเมื่อสลับไปรายงานอื่น
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { currentMonth } from "@/lib/shifts";

type Filter = { wh: string | null; setWh: (id: string) => void; ym: string; setYm: (ym: string) => void };
const Ctx = createContext<Filter | null>(null);

export function ReportFilter({ children }: { children: ReactNode }) {
  const [wh, setWh] = useState<string | null>(null); // null = คลังของฉัน
  const [ym, setYm] = useState(currentMonth);
  const value = useMemo(() => ({ wh, setWh, ym, setYm }), [wh, ym]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReportFilter(): Filter {
  const v = useContext(Ctx);
  if (!v) throw new Error("useReportFilter ต้องอยู่ใต้ /reports");
  return v;
}
