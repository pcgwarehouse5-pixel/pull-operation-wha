"use client";

// Dashboard 1 · ภาพรวมการเข้างานและ OT ของแต่ละคลัง: วันนี้ และตั้งแต่ต้นเดือน (เดิมเป็นแท็บแรกของหน้ารายงาน)
import { useState, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { PageHelper } from "@/components/Puinun";
import { Alert, Badge, Card, Empty, Loading } from "@/components/ui";
import { useI18n } from "@/i18n";
import { shortDay } from "@/lib/format";
import { fmtHours } from "@/lib/ot";
import { thaiMonthLabel, todayIso } from "@/lib/shifts";
import { useRpc } from "@/lib/useRpc";

type Dash = { warehouse_id: string; code: string; name: string; headcount: number; scheduled: number; present: number; late: number; waiting: number; absent: number; on_leave: number; mtd_absent: number; mtd_leave_days: number; mtd_ot_hours: number; mtd_ot_pending: number };

export default function OverviewPage() {
  const { demo } = useApp();
  const { t } = useI18n();
  const [day] = useState(todayIso);
  const { rows, err } = useRpc<Dash>("dashboard_summary", { p_date: day }, () => (demo?.PREVIEW_DASHBOARD ?? []) as Dash[]);
  const total = (k: keyof Dash) => (rows ?? []).reduce((s, r) => s + Number(r[k]), 0);
  return (
    <AppShell title={t("nav.overview")} minRole="supervisor" wide>
      <PageHelper pose="team" title={t("nav.overview")}>{t("nav.overview.desc")}</PageHelper>
      <p className="mb-3 px-1 text-[15px] text-muted">วันนี้ {shortDay(day)} · ตั้งแต่ต้นเดือน {thaiMonthLabel(day.slice(0, 7))}</p>
      {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
      {!rows ? (
        <Loading />
      ) : !rows.length ? (
        <Empty>ไม่มีคลังที่ดูแล</Empty>
      ) : (
        <>
          {rows.length > 1 && (
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="พนักงานทั้งหมด" value={total("headcount")} />
              <Stat label="มาทำงานวันนี้" value={`${total("present")}/${total("scheduled")}`} tone="text-ok" />
              <Stat label="ขาด/ยังไม่เข้า" value={total("absent") + total("waiting")} tone={total("absent") + total("waiting") ? "text-bad" : "text-muted"} />
              <Stat label="OT อนุมัติแล้ว (ชม.)" value={fmtHours(total("mtd_ot_hours"))} tone="text-brand" />
            </div>
          )}
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {rows.map((r) => (
              <Card key={r.warehouse_id}>
                <div className="mb-3 flex items-center gap-2">
                  <p className="text-lg font-bold text-brand">{r.name}</p>
                  <Badge>{r.headcount} คน</Badge>
                </div>
                <p className="mb-1 text-[13px] font-semibold text-muted">วันนี้</p>
                <div className="mb-3 grid grid-cols-4 gap-2 text-center">
                  <Mini label="มาแล้ว" value={`${r.present}/${r.scheduled}`} tone="text-ok" />
                  <Mini label="สาย" value={r.late} tone={r.late ? "text-[#7a5410]" : ""} />
                  <Mini label="ขาด/ยังไม่เข้า" value={r.absent + r.waiting} tone={r.absent + r.waiting ? "text-bad" : ""} />
                  <Mini label="ลา" value={r.on_leave} />
                </div>
                <p className="mb-1 text-[13px] font-semibold text-muted">ตั้งแต่ต้นเดือน</p>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <Mini label="ขาด (คน-วัน)" value={r.mtd_absent} tone={r.mtd_absent ? "text-bad" : ""} />
                  <Mini label="ลา (วัน)" value={Number(r.mtd_leave_days)} />
                  <Mini label="OT (ชม.)" value={fmtHours(Number(r.mtd_ot_hours))} />
                  <Mini label="OT/คน" value={r.headcount ? fmtHours(Math.round((Number(r.mtd_ot_hours) / r.headcount) * 10) / 10) : "-"} />
                </div>
                {r.mtd_ot_pending > 0 && <p className="mt-2 text-[13px] text-[#7a5410]">OT รออนุมัติ {r.mtd_ot_pending} รายการ (ยังไม่นับในยอด)</p>}
              </Card>
            ))}
          </div>
        </>
      )}
    </AppShell>
  );
}

function Stat({ label, value, tone = "text-ink" }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="rounded-2xl bg-white px-3 py-2.5 text-center ring-1 ring-line">
      <p className={`text-2xl font-bold ${tone}`}>{value}</p>
      <p className="text-[13px] text-muted">{label}</p>
    </div>
  );
}
function Mini({ label, value, tone = "" }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl bg-paper px-1 py-2">
      <p className={`text-lg font-bold ${tone}`}>{value}</p>
      <p className="text-[12px] leading-tight text-muted">{label}</p>
    </div>
  );
}
