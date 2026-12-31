"use client";

// Dashboard 1 · ภาพรวมการเข้างานและ OT ของแต่ละคลัง: วันนี้ และตั้งแต่ต้นเดือน (เดิมเป็นแท็บแรกของหน้ารายงาน)
import { useState, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { DashHero, DashPanel, MainTile, MeterTile, NumTile, SplitTile, type Mood } from "@/components/dash/DashKit";
import { Alert, Empty, Loading } from "@/components/ui";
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
  const { rows, err } = useRpc<Dash>("dashboard_summary", { p_date: day }, ["code", "warehouse_id"], () => (demo?.PREVIEW_DASHBOARD ?? []) as Dash[]);
  const total = (k: keyof Dash) => (rows ?? []).reduce((s, r) => s + Number(r[k]), 0);
  const n = (v: ReactNode) => (rows ? v : "–");
  const [people, scheduled, present, missing, pending, ot] = [total("headcount"), total("scheduled"), total("present"), total("absent") + total("waiting"), total("mtd_ot_pending"), total("mtd_ot_hours")];
  const pct = rows && scheduled ? Math.min(100, (present / scheduled) * 100) : null;
  const talk: { mood: Mood; say: string[] } = err
    ? { mood: "worry", say: [t("dash.failed")] }
    : !rows
      ? { mood: "ok", say: [t("dash.loading")] }
      : !scheduled
        ? { mood: "ok", say: ["วันนี้ไม่มีใครอยู่ในตารางกะ"] }
        : missing
          ? { mood: missing / scheduled > 0.1 ? "worry" : "ok", say: [`วันนี้มาแล้ว ${present} คน`, `ขาดหรือยังไม่เข้า ${missing} คน`] }
          : { mood: "good", say: [`วันนี้มาแล้ว ${present} คน`, "ยังไม่มีใครขาดงาน"] }; // กะที่ยังไม่ถึงเวลาไม่นับว่าขาด
  return (
    <AppShell title={t("nav.overview")} minRole="supervisor" wide>
      <DashHero
        cardKey="overview"
        sub={`วันนี้ ${shortDay(day)} · ยอดสะสมตั้งแต่ต้นเดือน${thaiMonthLabel(day.slice(0, 7))}`}
        scope={rows?.length === 1 ? rows[0].code : "ทุกคลัง"}
        alerts={pending ? [{ icon: "ot", label: "OT รออนุมัติ", value: `${pending} รายการ`, href: "/ot" }] : []}
        {...talk}
      >
        <MainTile full icon="users" title="พนักงานทั้งหมด" value={n(people)} unit="คน" />
        <MeterTile icon="check" title="มาทำงานวันนี้" value={n(present)} unit="คน" target={`ตามกะ ${n(scheduled)}`} pct={pct} />
        <SplitTile icon="alert" title="ต้องตามวันนี้" size="md" items={[
          { label: "สาย", value: n(total("late")), tone: total("late") ? "text-[#8a5a00]" : "" },
          { label: "ยังไม่มา", value: n(missing), tone: missing ? "text-bad" : "" },
          { label: "ลา", value: n(total("on_leave")) },
        ]} />
        <NumTile icon="ot" title="OT อนุมัติแล้ว" value={n(fmtHours(ot))} unit="ชม." note="ตั้งแต่ต้นเดือน" />
        <NumTile icon="chart" title="OT เฉลี่ยต่อคน" value={rows && people ? fmtHours(Math.round((ot / people) * 10) / 10) : "–"} unit="ชม./คน" note="ตั้งแต่ต้นเดือน" />
      </DashHero>
      {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
      {!rows ? (
        !err && <Loading />
      ) : !rows.length ? (
        <Empty>ไม่มีคลังที่ดูแล</Empty>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-2 min-[1800px]:grid-cols-3">
          {rows.map((r) => {
            const come = r.scheduled ? Math.min(100, (r.present / r.scheduled) * 100) : 0;
            return (
              <DashPanel key={r.warehouse_id} icon="warehouse" title={r.name} note={`${r.headcount} คน`}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <p className="text-[15px] font-bold">วันนี้</p>
                  <p className="num text-[14px] font-semibold">มาแล้ว {r.present} จาก {r.scheduled} คน</p>
                </div>
                <span aria-hidden="true" className="mb-2.5 block h-3 overflow-hidden rounded-full bg-[#d5dfee]"><span className="block h-full rounded-full bg-[#1f6fea]" style={{ width: `${come}%` }} /></span>
                <div className="mb-4 grid grid-cols-3 gap-2 text-center">
                  <Mini label="สาย" value={r.late} tone={r.late ? "text-[#8a5a00]" : ""} />
                  <Mini label="ขาด/ยังไม่เข้า" value={r.absent + r.waiting} tone={r.absent + r.waiting ? "text-bad" : ""} />
                  <Mini label="ลา" value={r.on_leave} />
                </div>
                <p className="mb-1.5 text-[15px] font-bold">ตั้งแต่ต้นเดือน</p>
                <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                  <Mini label="ขาด (คน-วัน)" value={r.mtd_absent} tone={r.mtd_absent ? "text-bad" : ""} />
                  <Mini label="ลา (วัน)" value={Number(r.mtd_leave_days)} />
                  <Mini label="OT (ชม.)" value={fmtHours(Number(r.mtd_ot_hours))} />
                  <Mini label="OT/คน (ชม.)" value={r.headcount ? fmtHours(Math.round((Number(r.mtd_ot_hours) / r.headcount) * 10) / 10) : "-"} />
                </div>
                {r.mtd_ot_pending > 0 && <p className="mt-2.5 text-[14px] text-[#6b4e00]">OT รออนุมัติ {r.mtd_ot_pending} รายการ ยังไม่นับในยอด</p>}
              </DashPanel>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}

function Mini({ label, value, tone = "" }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl bg-[#eef4ff] px-1 py-2">
      <p className={`num text-[22px] leading-tight font-bold ${tone}`}>{value}</p>
      <p className="text-[13px] leading-tight text-ink/80">{label}</p>
    </div>
  );
}
