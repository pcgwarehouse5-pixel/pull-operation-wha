"use client";

// ชิ้นส่วนหน้าตาของ Dashboard OT ทั้ง 2 หน้า ตามภาพออกแบบของผู้ใช้ (หัวกรมท่า การ์ดตัวเลขไอคอนสี กล่องขาวขอบฟ้า)
// ขนาดตัวหนังสือปรับตามความกว้างของเนื้อหา (cqi) โดยมีขั้นต่ำที่ยังอ่านได้
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { thaiDateTime } from "@/lib/format";
import { MAX_CUSTOM_DAYS, type PeriodKey } from "@/lib/ot-dashboard";
import { setOtView, type OtView } from "@/lib/ot-dashboard-data";
import { addDays } from "@/lib/shifts";

/** สีหลักของชุดนี้ */

// ---------- หัวหน้า ----------
export function OtHeader({ title, sub, at, busy, onRefresh, children, tools }: { title: string; sub: string; at: number | null; busy: boolean; onRefresh: () => void; children?: ReactNode; tools?: ReactNode }) {
  return (
    <header className="relative mb-3.5 rounded-[18px] bg-linear-to-r from-[#02297b] via-[#04206b] to-[#082a80] px-3.5 py-3 text-white shadow-[0_10px_24px_-14px_rgb(4_25_74/0.8)] @min-[60rem]:pr-[9.5rem] @min-[60rem]:pl-5">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3 @min-[84rem]:gap-x-5">
        <span className="hidden shrink-0 rounded-xl border-2 border-white/95 px-3 py-1.5 text-[clamp(20px,2.1cqi,34px)] leading-none font-bold tracking-wide @2xl:block @min-[60rem]:hidden @min-[78rem]:block">PCG</span>
        <div className="min-w-0 flex-1 basis-[19rem]">
          <h1 className="pr-16 text-[clamp(20px,1.9cqi,32px)] leading-tight font-bold @min-[60rem]:pr-0">{title}</h1>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
            <p className="pr-16 text-[clamp(14px,1.25cqi,21px)] leading-snug text-white/90 @min-[60rem]:pr-0">{sub}</p>
            {children}
          </div>
        </div>
        {tools}
        <div className="flex shrink-0 items-center gap-3 border-white/60 @min-[60rem]:border-l @min-[60rem]:pl-4">
          <p className="text-[clamp(13px,1.02cqi,17px)] leading-snug">
            <span className="mr-1.5 text-white/85 @min-[60rem]:block">อัปเดตล่าสุด</span>
            <span className="num whitespace-nowrap">{busy ? "กำลังโหลด…" : at ? thaiDateTime(new Date(at).toISOString()) : "–"}</span>
          </p>
          <button type="button" onClick={onRefresh} disabled={busy} aria-label="โหลดข้อมูลใหม่" title="โหลดข้อมูลใหม่" className="grid h-11 w-11 place-items-center rounded-xl bg-white/12 hover:bg-white/22 disabled:opacity-60">
            <Icon name="refresh" size={24} className={busy ? "animate-spin motion-reduce:animate-none" : ""} />
          </button>
        </div>
      </div>
      <span className="pointer-events-none absolute right-3 bottom-0 hidden h-[125%] max-h-[150px] w-[8.6rem] overflow-hidden rounded-br-[18px] @min-[60rem]:block">
        <Image src="/mascot/dog-cheer.webp" alt="" width={480} height={457} priority className="absolute right-0 bottom-0 h-full w-full object-contain object-bottom" />
      </span>
      <Image src="/mascot/dog-cheer.webp" alt="" width={480} height={457} className="pointer-events-none absolute top-2 right-2.5 w-[62px] @2xl:hidden" />
    </header>
  );
}

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "last", label: "เดือนที่แล้ว" },
  { key: "month", label: "เดือนนี้" },
  { key: "week", label: "สัปดาห์นี้" },
  { key: "custom", label: "กำหนดช่วงเอง" },
];

/** ปุ่มเลือกช่วงเวลา + ช่องวันที่เมื่อเลือก "กำหนดช่วงเอง" */
export function PeriodPills({ view, today, outlined }: { view: OtView; today: string; outlined?: boolean }) {
  const custom = view.custom ?? { from: addDays(today, -13), to: today };
  const set = (patch: Partial<typeof custom>) => {
    const next = { ...custom, ...patch };
    if (next.from && next.to) setOtView({ custom: next });
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div role="group" aria-label="ช่วงเวลา" className={`flex max-w-full flex-wrap items-center rounded-xl bg-white p-0.5 text-ink ${outlined ? "border border-[#a9c1ea]" : ""}`}>
        {!outlined && <Icon name="calendar" size={21} className="mx-2 hidden text-[#0b63f0] @2xl:block @min-[60rem]:hidden @min-[84rem]:block" />}
        {PERIODS.map((p) => {
          const on = view.period === p.key;
          return (
            <button key={p.key} type="button" aria-pressed={on} onClick={() => setOtView({ period: p.key, focus: "", ...(p.key === "custom" ? { custom } : {}) })} className={`flex min-h-11 items-center gap-1 rounded-[10px] px-[7px] text-[clamp(13px,1.02cqi,17px)] @md:px-2.5 @min-[60rem]:px-[7px] @min-[84rem]:px-2.5 font-semibold whitespace-nowrap @min-[60rem]:min-h-9 ${on ? "bg-[#0b63f0] text-white" : "hover:bg-[#eaf2ff]"}`}>
              {p.label}
              {p.key === "custom" && <Icon name="next" size={15} className="hidden rotate-90 @md:block @min-[60rem]:hidden @min-[84rem]:block" />}
            </button>
          );
        })}
      </div>
      {view.period === "custom" && (
        <div className={`flex flex-wrap items-center gap-1.5 rounded-xl bg-white px-2 text-[14px] text-ink ${outlined ? "border border-[#a9c1ea]" : ""}`}>
          <input type="date" aria-label="ตั้งแต่วันที่" value={custom.from} max={today} onChange={(e) => set({ from: e.target.value })} className="min-h-11 bg-transparent @min-[60rem]:min-h-9" />
          <span>ถึง</span>
          <input type="date" aria-label="ถึงวันที่" value={custom.to} max={today} onChange={(e) => set({ to: e.target.value })} className="min-h-11 bg-transparent @min-[60rem]:min-h-9" />
          <span className="text-[12px] text-muted">ไม่เกิน {MAX_CUSTOM_DAYS} วัน</span>
        </div>
      )}
    </div>
  );
}

/** ช่องเลือกแบบมีไอคอน · side = ไอคอนอยู่นอกกล่อง (หน้ารายตำแหน่ง) */
export function PickBox({ icon, label, value, options, onChange, side }: { icon: IconName; label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; side?: boolean }) {
  return (
    <label className={`flex min-w-0 items-end gap-2 ${side ? "flex-1 basis-[9.5rem]" : "flex-1 basis-[9.5rem] @min-[60rem]:flex-none"}`}>
      {side && <Icon name={icon} size={30} className="mb-1.5 hidden shrink-0 text-[#0b63f0] @2xl:block" />}
      <span className="min-w-0 flex-1">
        <span className="block text-[clamp(13px,1cqi,16.5px)] leading-snug">{label}</span>
        <span className={`relative flex items-center rounded-xl bg-white text-ink ${side ? "border border-[#a9c1ea]" : ""}`}>
          {!side && <Icon name={icon} size={22} className="pointer-events-none absolute left-2.5 text-[#0b63f0]" />}
          <select value={value} onChange={(e) => onChange(e.target.value)} className={`min-h-11 w-full cursor-pointer appearance-none truncate rounded-xl bg-transparent pr-8 text-[clamp(14px,1.05cqi,17.5px)] font-semibold @min-[60rem]:min-h-9 ${side ? "pl-3" : "pl-10 @min-[60rem]:w-[clamp(8.4rem,11.2cqi,12rem)]"}`}>
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <Icon name="next" size={18} className="pointer-events-none absolute right-2 rotate-90 text-[#0b63f0]" />
        </span>
      </span>
    </label>
  );
}

// ---------- การ์ดตัวเลข ----------
type Tone = "blue" | "teal" | "red" | "orange" | "purple";
const TILE: Record<Tone, { box: string; text: string; card: string; title: string }> = {
  blue: { box: "from-[#1f86ff] to-[#0a5df0]", text: "text-[#0b63f0]", card: "border-[#cfe0fb] from-white to-[#f3f8ff]", title: "" },
  teal: { box: "from-[#0aa5e6] to-[#0379bd]", text: "text-[#0878bd]", card: "border-[#cfe6f7] from-white to-[#f2faff]", title: "" },
  red: { box: "from-[#ff3b52] to-[#f0142c]", text: "text-[#e00f28]", card: "border-[#ffd0d4] from-[#fffafa] to-[#ffecec]", title: "text-[#c40e23]" },
  orange: { box: "from-[#ff9a1f] to-[#f47a00]", text: "text-[#d15f00]", card: "border-[#fbdfb9] from-white to-[#fff8ec]", title: "text-[#a84c00]" },
  purple: { box: "from-[#8a4bff] to-[#5f27e8]", text: "text-[#5b22cf]", card: "border-[#dfd5fb] from-white to-[#f8f5ff]", title: "" },
};

export function IconTile({ icon, tone, className = "" }: { icon: IconName; tone: Tone; className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-[22%] bg-linear-to-br text-white shadow-[0_5px_10px_-6px_rgb(4_25_74/0.8)] ${TILE[tone].box} ${className}`}>
      <Icon name={icon} size={24} className="h-[62%] w-[62%]" />
    </span>
  );
}

export function Kpi({ icon, tone, title, sub, value, unit, note, extra, href, onClick, hint, compact }: { compact?: boolean; icon: IconName; tone: Tone; title: ReactNode; sub?: string; value: ReactNode; unit: string; note?: ReactNode; extra?: ReactNode; href?: string; onClick?: () => void; hint?: string }) {
  const t = TILE[tone];
  const cls = `relative flex min-w-0 flex-col justify-center rounded-2xl border bg-linear-to-b p-3 text-ink shadow-[0_8px_18px_-14px_rgb(4_25_74/0.75)] @min-[60rem]:px-[1.1cqi] ${t.card}`;
  const body = (
    <>
      <span className="flex items-start gap-2.5 @min-[60rem]:gap-[1cqi]">
        <IconTile icon={icon} tone={tone} className={`${compact ? "h-9 w-9 @2xl:h-11 @2xl:w-11 @min-[60rem]:h-[clamp(36px,3.4cqi,58px)] @min-[60rem]:w-[clamp(36px,3.4cqi,58px)]" : "h-11 w-11 @min-[60rem]:h-[clamp(40px,4.4cqi,74px)] @min-[60rem]:w-[clamp(40px,4.4cqi,74px)]"}`} />
        <span className="min-w-0 flex-1">
          <span className={`block text-[clamp(13px,1.05cqi,19px)] leading-tight font-bold text-balance ${t.title}`}>{title} {sub && <span className="text-[0.85em] font-medium">{sub}</span>}</span>
          <span className="flex items-center justify-between gap-2">
            <span className={`num block min-w-0 leading-tight font-bold @min-[60rem]:whitespace-nowrap ${t.text}`}>
              <span className={compact ? "text-[clamp(20px,1.75cqi,30px)]" : "text-[clamp(26px,2.6cqi,44px)]"}>{value}</span>
              <span className={compact ? "text-[clamp(13px,1.02cqi,18px)]" : "text-[clamp(14px,1.45cqi,25px)]"}>{unit === "%" ? unit : ` ${unit}`}</span>
            </span>
            {extra}
          </span>
        </span>
      </span>
      {note && <span className="num mt-1 flex items-center gap-1.5 text-[clamp(12.5px,1.05cqi,17px)] leading-tight">{note}</span>}
    </>
  );
  if (href) return <Link href={href} onClick={onClick} title={hint} className={`${cls} transition-shadow hover:shadow-[0_10px_22px_-10px_rgb(4_25_74/0.6)]`}>{body}</Link>;
  return <section className={cls}>{body}</section>;
}

/** วงแหวน % */
export function Ring({ pct, className = "" }: { pct: number | null; className?: string }) {
  const len = 2 * Math.PI * 15;
  return (
    <svg viewBox="0 0 40 40" className={`shrink-0 -rotate-90 ${className}`} aria-hidden="true">
      <circle cx="20" cy="20" r="15" fill="none" stroke="#c3cbe0" strokeWidth="6.5" />
      {!!pct && <circle cx="20" cy="20" r="15" fill="none" stroke="#6a2df0" strokeWidth="6.5" strokeDasharray={`${(len * Math.min(100, pct)) / 100} ${len}`} />}
    </svg>
  );
}

export function Crowd() {
  return (
    <svg viewBox="0 0 84 52" className="hidden h-[clamp(26px,2.7cqi,46px)] shrink-0 text-[#f7a9ae] @min-[84rem]:block" fill="currentColor" aria-hidden="true">
      {[14, 70, 42].map((x) => <g key={x} stroke="#fff1f1" strokeWidth="1.5"><circle cx={x} cy="12" r="9" /><path d={`M${x - 14} 52V36a12 12 0 0 1 12-12h4a12 12 0 0 1 12 12v16z`} /></g>)}
    </svg>
  );
}

// ---------- กล่องเนื้อหา ----------
export function OtPanel({ icon, title, suffix, sub, children, className = "", extra }: { icon: IconName; title: string; suffix?: string; sub?: string; children: ReactNode; className?: string; extra?: ReactNode }) {
  return (
    <section className={`flex min-w-0 flex-col rounded-[20px] border border-[#cfe0fb] bg-linear-to-b from-white to-[#f8fbff] p-3 shadow-[0_8px_20px_-16px_rgb(4_25_74/0.8)] ${className}`}>
      <div className="mb-3 flex items-start gap-3">
        <span className="grid h-[clamp(36px,3cqi,52px)] w-[clamp(42px,3.6cqi,62px)] shrink-0 place-items-center rounded-xl bg-linear-to-br from-[#4a72ff] to-[#1c3fe0] text-white"><Icon name={icon} size={26} /></span>
        <div className="min-w-0 flex-1 self-center">
          <h2 className="text-[clamp(16.5px,1.34cqi,24px)] leading-tight font-bold text-balance">{title} {suffix && <span className="text-[0.84em] font-semibold">({suffix})</span>}</h2>
          {sub && <p className="text-[clamp(13px,1.08cqi,18px)] leading-snug">{sub}</p>}
        </div>
        {extra}
      </div>
      {children}
    </section>
  );
}

const MEDAL = ["from-[#ffd34d] to-[#f5a800] text-[#5a3c00]", "from-[#c3cbdf] to-[#8f9dbd] text-[#1b2a5c]", "from-[#ef9a5a] to-[#c8621f] text-white"];
/** ลำดับ: 1-3 เหรียญทอง เงิน ทองแดง · ที่เหลือวงเทา */
export function Rank({ no }: { no: number }) {
  return <span className={`num mx-auto grid h-7 min-w-7 place-items-center rounded-full px-1 text-[14px] font-bold ring-1 ring-black/8 ${no <= 3 ? `w-7 bg-linear-to-b ${MEDAL[no - 1]}` : "w-fit bg-[#e9ecf2] text-ink"}`}>{no}</span>;
}

/** ▲ แดง = เพิ่ม · ▼ เขียว = ลด */
export function Delta({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted" title="ช่วงก่อนไม่มีข้อมูลให้เทียบ">—</span>;
  if (value === 0) return <span className="num">0%</span>;
  const up = value > 0;
  return (
    <span className={`num inline-flex items-center gap-1.5 font-bold whitespace-nowrap ${up ? "text-[#e00f28]" : "text-[#0b7a2b]"}`}>
      <svg viewBox="0 0 12 10" className={`h-3 w-3.5 ${up ? "" : "rotate-180"}`} fill="currentColor" aria-hidden="true"><path d="M6 0l6 10H0z" /></svg>
      <span className="sr-only">{up ? "เพิ่ม" : "ลด"}</span>
      {up ? "+" : "−"}{Math.abs(value) >= 100 ? Math.round(Math.abs(value)) : Math.abs(value)}%
    </span>
  );
}

// ---------- ชื่อและภาพของตำแหน่ง ----------
const POSITION_NOTE: Record<string, string> = { RT: "รถยก", OP: "หยิบ-จ่าย", "Team Load": "โหลด" };
export const positionLabel = (p: string) => (POSITION_NOTE[p] ? `${p} (${POSITION_NOTE[p]})` : p);
type Pic = "forklift" | "box" | "shirt" | "cart" | "truck" | "desk" | "dots";
const picOf = (p: string): Pic => (!p ? "dots" : /^(rt|ct)/i.test(p) ? "forklift" : /check/i.test(p) ? "box" : /pick/i.test(p) ? "shirt" : /^op/i.test(p) ? "cart" : /load|โหลด/i.test(p) ? "truck" : "desk");

/** ภาพเล็กของตำแหน่ง */
export function PositionPic({ position, className = "h-7 w-8" }: { position: string; className?: string }) {
  const s = { stroke: "#17204a", strokeWidth: 1.7, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  const pic = picOf(position);
  return (
    <svg viewBox="0 0 32 28" className={`shrink-0 ${className}`} fill="none" aria-hidden="true">
      {pic === "forklift" && <><path d="M8 4h9l3 9H8z" fill="#fff6d6" {...s} /><path d="M3 13h17v8H3z" fill="#ffb400" {...s} /><path d="M23 3v19h7" {...s} strokeWidth="2.2" /><circle cx="8" cy="22" r="3.4" fill="#fff" {...s} /><circle cx="17" cy="22" r="3.4" fill="#fff" {...s} /></>}
      {pic === "box" && <><path d="M4 9l12-5 12 5v12l-12 5-12-5z" fill="#fff" {...s} /><path d="M4 9l12 5 12-5M16 14v12M10 6.500l12 5" {...s} /></>}
      {pic === "shirt" && <path d="M11 4c1 2.5 9 2.5 10 0l7 4-3 6-3-1.500V25H10V12.500L7 14 4 8z" fill="#fff" {...s} />}
      {pic === "cart" && <><path d="M3 4h4l3 15h16" {...s} /><path d="M10 7h18l-2 9H11.500z" fill="#1f7cf0" {...s} /><circle cx="13" cy="23" r="2.6" fill="#fff" {...s} /><circle cx="24" cy="23" r="2.6" fill="#fff" {...s} /></>}
      {pic === "truck" && <><path d="M2 5h17v15H2z" fill="#1f7cf0" {...s} /><path d="M19 10h6l5 5v5H19z" fill="#ffb400" {...s} /><circle cx="9" cy="21.5" r="3.2" fill="#fff" {...s} /><circle cx="24" cy="21.5" r="3.2" fill="#fff" {...s} /></>}
      {pic === "desk" && <><path d="M9 5h14v20H9z" fill="#fff" {...s} /><path d="M13 3h6v4h-6z" fill="#8fb6ff" {...s} /><path d="M12.5 12h7M12.5 16h7M12.5 20h4" {...s} /></>}
      {pic === "dots" && [8, 16, 24].map((x) => <circle key={x} cx={x} cy="14" r="2" fill="#17204a" />)}
    </svg>
  );
}

/** กล่องแจ้งวิธีนับ เปิด-ปิดได้ (ⓘ ในภาพ) */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", off);
    return () => {
      document.removeEventListener("pointerdown", off);
      document.removeEventListener("keydown", off);
    };
  }, [open]);
  return (
    <span ref={box} className="relative shrink-0">
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="grid h-9 w-9 place-items-center rounded-full text-[#0b63f0] hover:bg-[#eaf2ff]"><Icon name="info" size={22} /></button>
      {open && <span role="note" className="absolute top-10 right-0 z-20 block w-[min(20rem,78vw)] rounded-xl bg-[#0b2050] px-3.5 py-3 text-[13.5px] leading-relaxed font-normal text-white shadow-xl">{children}</span>}
    </span>
  );
}

/** ความกว้างจริงของกล่อง (ให้กราฟวาดตัวหนังสือขนาดคงที่ ไม่ย่อจนอ่านไม่ออก) */
export function useWidth<T extends HTMLElement>(start = 600) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(start);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** แท่งมุมบนโค้ง */
export const topBar = (x: number, y: number, w: number, h: number, r = 5) => {
  if (h <= 0) return "";
  const c = Math.min(r, h, w / 2);
  return `M${x} ${y + h}V${y + c}Q${x} ${y} ${x + c} ${y}H${x + w - c}Q${x + w} ${y} ${x + w} ${y + c}V${y + h}Z`;
};
