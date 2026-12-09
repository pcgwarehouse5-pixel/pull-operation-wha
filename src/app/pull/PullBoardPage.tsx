"use client";

// หน้าสรุปกำลังพลที่ต้องการ (ไฟล์ "Pull-Operation Operation & Dashboard" หน้า 1)
// กดการ์ดตำแหน่ง → ไปหน้าดึงกำลังคนทีละตำแหน่ง
// เลือกคลัง "ทุกคลัง" = รวมทุกคลังที่ดูแล (ตำแหน่งชื่อเดียวกันรวมเป็นใบเดียว แล้วกดชื่อคลังในการ์ดเพื่อไปดึงคน)
// ใช้คนร่วมกันทั้งหน่วยงาน (WH5 + WH32): การ์ดสรุปบอกว่าแต่ละคลังต้องการกี่คน คนรวมพอไหม และแนวทางดึงคน
// หัวหน้าเลือกดูบอร์ดของอีกคลังในหน่วยงานเดียวกันได้ (ดูอย่างเดียว จองได้เฉพาะคลังที่ตัวเองดูแล)
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Loading } from "@/components/ui";
import { Icon, type IconName } from "@/components/Icon";
import { BoardBar, ProgressBar, SkillIcon } from "@/components/pull/PullUI";
import { usePullSelection } from "@/components/pull/usePullSelection";
import { usePullBoardAll } from "@/components/pull/usePullBoard";
import { usePullWarehouses } from "@/components/pull/usePullWarehouses";
import { GroupSummary } from "@/components/pull/GroupSummary";
import { LeftoverStaff } from "@/components/pull/LeftoverStaff";
import { todayIso } from "@/lib/shifts";
import { shortDay } from "@/lib/format";
import { addDays } from "@/lib/pull-data";
import { SHIFT_LABEL, mergeBoards, skillStyle, staffShortage, summarize, type SkillSummary } from "@/lib/pull";
import { groupPlan, poolFor, pullAdvice } from "@/lib/pull-group";

const ALL_KEY = "wha-pull-board-all";

export default function PullBoardPage() {
  const { profile } = useApp();
  const today = todayIso();
  const { whs, canBook, peersOf } = usePullWarehouses();
  const sel = usePullSelection(whs, profile.warehouse_id);
  const router = useRouter();
  const [allPick, setAllPick] = useState(() => {
    try {
      return typeof window !== "undefined" && sessionStorage.getItem(ALL_KEY) === "1";
    } catch {
      return false;
    }
  });
  // คลังในหน่วยงานเดียวกับคลังที่เลือก ที่เปิดเมนู Pull (คลังกลางเป็นชุดเดียวกัน ใช้คนร่วมกัน) · ไม่รวมหน่วยงานอื่น เช่น หน้าร้าน
  const groupWhs = useMemo(() => peersOf(sel.wh), [peersOf, sel.wh]);
  const multi = allPick && groupWhs.length > 1;
  // โหลดทุกคลังในกลุ่มเสมอ (คลังที่เลือกอยู่ลำดับแรก) เพื่อทำการ์ดสรุป 2 คลังและแนวทางดึงคน
  const allIds = useMemo(() => (sel.wh ? [sel.wh, ...groupWhs.map((w) => w.id).filter((id) => id !== sel.wh)] : []), [sel.wh, groupWhs]);
  const all = usePullBoardAll(allIds, sel.date, sel.shift);
  const whCode = whs.find((w) => w.id === sel.wh)?.code ?? "";
  const { err, at, reload } = all;
  const data = useMemo(() => {
    if (!all.data) return null;
    if (multi) return { ...mergeBoards(all.data.boards, all.data.pool), ecom: all.data.ecom };
    const b = all.data.boards.find((x) => x.wh === sel.wh);
    return b ? { reqs: b.reqs, bookings: b.bookings, pool: poolFor(all.data.pool, sel.wh), ecom: all.data.ecom } : null;
  }, [multi, all.data, sel.wh]);
  /** ทุกคลัง: ยอดของแต่ละคลังต่อตำแหน่ง (แสดงในการ์ด กดเพื่อไปดึงคนเข้าคลังนั้น) */
  const perWh = useMemo(() => {
    if (!multi || !all.data) return null;
    const pool = all.data.pool;
    return all.data.boards.map((b) => ({ wh: b.wh, code: whs.find((w) => w.id === b.wh)?.code ?? "", rows: new Map(summarize(b.reqs, poolFor(pool, b.wh), b.bookings).rows.map((r) => [r.skill, r])) }));
  }, [multi, all.data, whs]);
  /** การ์ดสรุปกำลังคนทุกคลัง + แนวทางดึงคนของคลังที่เลือก */
  const group = useMemo(() => {
    if (!all.data || all.data.boards.length < 2) return null;
    const boards = all.data.boards.map((b) => ({ ...b, code: groupWhs.find((w) => w.id === b.wh)?.code ?? "" }));
    return { plan: groupPlan(boards, all.data.pool), advice: pullAdvice(boards, all.data.pool, sel.wh) };
  }, [all.data, sel.wh, groupWhs]);

  const pickWh = (v: string) => {
    const on = v === "all";
    setAllPick(on);
    try {
      sessionStorage.setItem(ALL_KEY, on ? "1" : "0");
    } catch {
      // ไม่จำก็ใช้งานได้
    }
    if (!on) sel.setWh(v);
  };
  const openSkill = (wh: string, skill: string) => {
    sel.setWh(wh);
    router.push(`/pull/skill/${encodeURIComponent(skill)}`);
  };

  const bar = (
    <BoardBar
      title="Pull Operation · สรุปกำลังพลที่ต้องการ"
      sub={multi
        ? `ทุกคลัง (${groupWhs.map((w) => w.code).join(" + ")}) · ${shortDay(sel.date)} · ${sel.shiftLabel(sel.shift)} · กดชื่อคลังในการ์ดเพื่อดึงคน`
        : `${whCode}${canBook(sel.wh) ? "" : " (ดูอย่างเดียว)"} · ${shortDay(sel.date)} · ${sel.shiftLabel(sel.shift)} · กดการ์ดตำแหน่งเพื่อ${canBook(sel.wh) ? "ดึงคน" : "ดูการจอง"}`}
      whs={whs} wh={multi ? "all" : sel.wh} setWh={pickWh} allOption={groupWhs.length > 1} date={sel.date} setDate={sel.setDate} shift={sel.shift} setShift={sel.setShift}
      max={addDays(today, 60)} onRefresh={reload} at={at} meetings={sel.meetings}
    />
  );
  if (!sel.wh) return <AppShell title="สรุปกำลังพล" minRole="supervisor" wide>{bar}<Alert tone="warning">คุณยังไม่มีคลังที่ดูแล</Alert></AppShell>;

  const s = data ? summarize(data.reqs, data.pool, data.bookings) : null;
  // มีหลายคลังในหน่วยงาน: พอไม่พอดูจากคนทุกคลังรวมกัน (การ์ดสรุปด้านบน) · คลังเดียว: ดูเฉพาะคลังนี้
  const lack = group ? group.plan.lack : data ? staffShortage(data.reqs, data.pool) : null;
  const groupCodes = group ? group.plan.perWh.map((w) => w.code).join(" + ") : "";
  const lackOf = new Map((lack?.rows ?? []).map((r) => [r.skill, r]));
  const missingAll = !!data && data.reqs.length > 0 && data.reqs.every((q) => q.missing === "ยังไม่กรอกยอดงาน");

  return (
    <AppShell title="สรุปกำลังพล" minRole="supervisor" wide>
      {bar}
      {err && <div className="mb-4"><Alert tone="error">{err}</Alert></div>}
      {!data || !s ? (
        <Loading />
      ) : (
        <>
          {!multi && !canBook(sel.wh) && (
            <div className="mb-4"><Alert tone="info"><b>ดูอย่างเดียว</b> · กำลังดูบอร์ดและการจองของ {whCode} (คลังในหน่วยงานเดียวกัน) · จองคนได้เฉพาะคลังที่คุณดูแล</Alert></div>
          )}
          {group && <GroupSummary plan={group.plan} selected={multi ? undefined : sel.wh} advice={multi ? undefined : group.advice} />}
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi icon="users" color="#2563eb" label="กำลังคนทั้งหมด" value={s.total}
              hint={`จองแล้ว ${s.booked} + คนคงเหลือ ${s.left}${!multi && s.elsewhere > 0 ? ` · ไม่นับ ${s.elsewhere} คนที่คลังอื่นจองไปแล้ว` : ""}`} />
            <Kpi icon="leave" color="#0ea5e9" label="ต้องการทั้งหมด" value={s.need} hint={s.need === null ? "ยังคำนวณไม่ครบ" : undefined} />
            <Kpi icon="check" color="#1e8e5a" label="จองแล้วทั้งหมด" value={s.booked} />
            <Kpi icon="clock" color="#e5484d" label="รอจองทั้งหมด" value={s.waiting} tint="#fdecec" />
            <Kpi icon="users" color="#f59e0b" label="คนคงเหลือ" value={s.left} tint="#fdf3e1" hint="ยังว่าง พร้อมดึง · เฉพาะตำแหน่งบนบอร์ด" wide />
          </div>

          {missingAll && (
            <div className="mb-4">
              <Alert tone="warning">
                ยังไม่ได้กรอกยอดงานของ {shortDay(sel.date)} {SHIFT_LABEL[sel.shift]} จึงยังไม่มีจำนวนที่ต้องการ (ยังดึงคนได้){" "}
                <Link href="/pull/workload" className="font-semibold underline">กรอกปริมาณงาน</Link>
              </Alert>
            </div>
          )}
          {!group && lack && lack.short > 0 && (
            <div className="mb-4">
              <Alert tone="error">
                <b>กำลังคนไม่พอ</b> · ต้องการ {lack.need} คน แต่คนที่พร้อมในกะนี้ (รวมที่จองแล้ว) จัดลงได้ {lack.fill} คน · <b>ขาด {lack.short} คน</b>
                {lack.rows.some((x) => x.short > 0) && <> ({lack.rows.filter((x) => x.short > 0).map((x) => `${x.skill} ขาด ${x.short}`).join(", ")})</>}
              </Alert>
            </div>
          )}
          {data.reqs.length === 0 && (
            <div className="mb-4"><Alert tone="warning">คลังนี้ยังไม่ได้เปิดทักษะที่ดึงได้ (แอดมินตั้งที่ ตั้งค่า Pull)</Alert></div>
          )}

          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
            {s.rows.map((r) => {
              const st = skillStyle(r.skill);
              const short = r.need !== null && r.booked < r.need;
              const q = data.reqs.find((x) => x.skill_name === r.skill);
              const ring = short ? "ring-[#f5b5b7]" : r.need !== null ? "ring-[#bfe3cf]" : "ring-line";
              const head = (
                <div className="flex items-center gap-3 px-4 py-3" style={{ background: `linear-gradient(90deg, ${st.tint}, #ffffff)` }}>
                  <SkillIcon name={r.skill} size={48} />
                  <span className="min-w-0 flex-1 text-xl leading-snug font-bold break-words text-ink">{r.skill}</span>
                  {!multi && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-brand shadow-sm"><Icon name="next" size={20} /></span>}
                </div>
              );
              const body = (
                <>
                    <div className="grid grid-cols-4 divide-x divide-line px-2 pt-2 text-center">
                      <Stat label="ต้องการ" value={r.need} color="text-brand" />
                      <Stat label="จองแล้ว" value={r.booked} color="text-ok" />
                      <Stat label="รอจอง" value={r.waiting} color="text-[#e5484d]" />
                      <Stat label="คนเหลือ" value={r.left} color="text-[#2563eb]" />
                    </div>
                    <div className="px-4 pt-2 pb-3">
                      <ProgressBar booked={r.booked} need={r.need} />
                      {r.need === null && q?.missing && <p className="mt-1 text-[13px] font-semibold text-[#8a6500]">{q.missing}</p>}
                      {(lackOf.get(r.skill)?.short ?? 0) > 0 && (
                        <p className="mt-1.5 flex items-center gap-1 text-[14px] font-bold text-bad"><Icon name="alert" size={18} /> {group ? `ภาพรวม ${groupCodes} ขาด` : "กำลังคนไม่พอ ขาด"} {lackOf.get(r.skill)!.short} คน</p>
                      )}
                    </div>
                </>
              );
              if (!multi) {
                return (
                  <li key={r.skill}>
                    <Link href={`/pull/skill/${encodeURIComponent(r.skill)}`} className={`block overflow-hidden rounded-[20px] bg-white ring-1 transition hover:-translate-y-0.5 hover:shadow-md ${ring}`}>
                      {head}
                      {body}
                    </Link>
                  </li>
                );
              }
              const parts = (perWh ?? []).flatMap((w) => {
                const x = w.rows.get(r.skill);
                return x ? [{ wh: w.wh, code: w.code, x }] : [];
              });
              return (
                <li key={r.skill} className={`overflow-hidden rounded-[20px] bg-white ring-1 ${ring}`}>
                  {head}
                  {body}
                  <div className="flex flex-wrap gap-2 border-t border-line px-4 py-2.5">
                    {parts.map((p) => (
                      <WhChip key={p.wh} code={p.code} skill={r.skill} x={p.x} onClick={() => openSkill(p.wh, r.skill)} />
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>

          {data.ecom === null && <div className="mt-4"><Alert tone="warning">โหลดแผน ECOM ไม่สำเร็จ ตอนนี้จึงยังไม่ขึ้นเตือน · กดปุ่มรีเฟรชด้านบนอีกครั้ง</Alert></div>}
          <LeftoverStaff key={`${sel.date}-${sel.shift}`} pool={data.pool} skills={data.reqs.map((q) => q.skill_name)} ecom={data.ecom} date={sel.date} shift={sel.shift} canEditDate={sel.date >= today} />
        </>
      )}
    </AppShell>
  );
}

/** ปุ่มคลังในการ์ด (ภาพรวมทุกคลัง): จองแล้ว/ต้องการของคลังนั้น · กดไปดึงคนเข้าคลังนั้น */
function WhChip({ code, skill, x, onClick }: { code: string; skill: string; x: SkillSummary; onClick: () => void }) {
  const short = x.need !== null && x.booked < x.need;
  return (
    <button type="button" onClick={onClick} aria-label={`ดึงคน ${skill} เข้า ${code} · จองแล้ว ${x.booked} จาก ${x.need ?? "ยังไม่รู้"}`}
      className={`flex min-h-11 items-center gap-1.5 rounded-xl px-3 font-semibold ring-1 transition hover:shadow-sm ${short ? "bg-[#fdecec] text-[#c0262d] ring-[#f5b5b7]" : "bg-[#eaf7f0] text-[#166a43] ring-[#bfe3cf]"}`}>
      <span>{code}</span>
      <span className="tabular-nums">{x.booked}/{x.need ?? "—"}</span>
      <Icon name="next" size={16} />
    </button>
  );
}

function Kpi({ icon, color, label, value, tint, hint, wide }: { icon: IconName; color: string; label: string; value: number | null; tint?: string; hint?: string; wide?: boolean }) {
  return (
    <div className={`flex items-center gap-3 rounded-[20px] p-4 ring-1 ring-line ${wide ? "col-span-2 lg:col-span-1" : ""}`} style={{ background: tint ?? "#ffffff" }}>
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white" style={{ background: color }}><Icon name={icon} size={28} /></span>
      <div className="min-w-0">
        <p className="text-[15px] font-bold text-ink">{label}</p>
        <p className="leading-none"><span className="text-4xl font-bold tabular-nums" style={{ color }}>{value ?? "—"}</span> <span className="text-lg font-semibold" style={{ color }}>คน</span></p>
        {hint && <p className="mt-0.5 text-[12px] text-muted">{hint}</p>}
      </div>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number | null; color: string }) {
  return (
    <div className="px-1 py-1">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="leading-tight"><span className={`text-3xl font-bold tabular-nums ${color}`}>{value ?? "—"}</span> <span className="text-[13px] text-muted">คน</span></p>
    </div>
  );
}

