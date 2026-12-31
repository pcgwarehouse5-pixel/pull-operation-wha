"use client";

// หน้าตาร่วมของ Dashboard ทุกใบ (แบบเดียวกับแอป Warehouse Ops): แถบหมายเลขสลับหน้า · หัวสีน้ำเงิน + การ์ดตัวเลข + ปุยนุ่นสรุปให้ฟัง · กล่องเนื้อหา
// ขนาดปรับตามความกว้างของเนื้อหา (@container) ไม่ใช่ความกว้างจอ เพราะจอคอมมีแถบเมนูด้านซ้าย
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useApp } from "@/components/AuthProvider";
import { FramedPhoto } from "@/components/FramedPhoto";
import { Icon, type IconName } from "@/components/Icon";
import { useI18n } from "@/i18n";
import type { MsgKey } from "@/i18n/th";
import { DASHBOARD_CARDS, cardsFor, type HubCard } from "@/lib/nav";
import { ROLE_RANK } from "@/lib/types";

/** Dashboard ที่คนนี้สลับดูได้ (เฉพาะหัวหน้างานขึ้นไป · พนักงานเปิดหน้าของตัวเองจากเมนู จึงไม่มีแถบและไม่มีหมายเลข) */
export function useDashCards(): HubCard[] {
  const { profile, modules, loadingTeam, rtTeam, hr } = useApp();
  return ROLE_RANK[profile.role] >= 2 ? cardsFor("dashboards", profile.role, modules, loadingTeam, rtTeam, hr) : [];
}

/** แถบหมายเลข: กดแล้วสลับ Dashboard ทันที · จอแคบเลื่อนซ้าย-ขวาได้ */
export function DashTabs({ cards }: { cards: HubCard[] }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const strip = useRef<HTMLDivElement>(null);
  // เลื่อนแถบให้เห็นใบที่เปิดอยู่ (ไม่เลื่อนทั้งหน้า)
  useEffect(() => {
    const show = () => {
      const el = strip.current;
      const on = el?.querySelector<HTMLElement>("[aria-current=page]");
      if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
    };
    show();
    void document.fonts?.ready.then(show); // ฟอนต์มาทีหลังทำให้ปุ่มกว้างขึ้น
  }, [pathname]);
  return (
    <nav aria-label={t("dash.tabs")} className="@container -mx-3 mb-3 sm:mx-0 print:hidden">
      <div ref={strip} className="relative flex gap-2 overflow-x-auto px-3 pt-0.5 pb-2 [scrollbar-width:thin] sm:px-0.5">
        {cards.map((c) => {
          const on = pathname === c.href;
          return (
            <Link key={c.key} href={c.href} aria-current={on ? "page" : undefined} className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl px-3 text-[15px] font-semibold whitespace-nowrap ring-1 transition-colors ${on ? "bg-[#1257d6] text-white shadow-md ring-[#1257d6]" : "bg-white text-ink ring-line hover:bg-[#eaf2ff] hover:ring-[#8fb6f5]"}`}>
              <span className={`num grid h-7 min-w-7 place-items-center rounded-lg px-1 text-[15px] font-bold ${on ? "bg-white/22" : "bg-[#e6eefb] text-[#17376c]"}`}>{c.no}</span>
              <Icon name={c.icon} size={19} className="hidden @min-[88rem]:block" />
              {t(`nav.${c.key}` as MsgKey)}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export type Mood = "good" | "ok" | "worry";
const DOG: Record<Mood, { src: string; w: number; h: number; cls: string }> = {
  good: { src: "/mascot/dog-thumbs.webp", w: 606, h: 636, cls: "right-1 -bottom-1 h-[148px]" },
  ok: { src: "/mascot/dog-happy.webp", w: 317, h: 520, cls: "top-1.5 right-6 h-[215px]" },
  worry: { src: "/mascot/dog-nervous.webp", w: 254, h: 428, cls: "top-1.5 right-5 h-[225px]" },
};

export type DashAlert = { icon: IconName; label: string; value?: string; href?: string };

/** หัวของ Dashboard: ชื่อพร้อมหมายเลข + ตัวเลือก + เรื่องที่ต้องตาม + การ์ดตัวเลข (children) */
export function DashHero({ cardKey, title, sub, scope, filters, alerts = [], mood, say, children }: {
  cardKey: string;
  title?: string; // ไม่ใส่ = ชื่อเดียวกับเมนู
  sub: string;
  scope?: string; // คลังที่กำลังดู
  filters?: ReactNode;
  alerts?: DashAlert[];
  mood: Mood;
  say: string[]; // ปุยนุ่นสรุปให้ฟัง บรรทัดละเรื่อง
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const cards = useDashCards();
  const card = DASHBOARD_CARDS.find((c) => c.key === cardKey)!;
  const numbered = cards.some((c) => c.key === cardKey);
  const dog = DOG[mood];
  return (
    <>
      {cards.length > 1 && <DashTabs cards={cards} />}
      <header className="@container mb-4">
        <div className="rounded-[22px] bg-linear-to-b from-[#0a48c6] via-[#2b72e8] to-[#d3e5ff] text-white shadow-[0_10px_24px_-14px_rgb(4_25_74/0.7)]">
          <div className={`relative ${children ? "@min-[60rem]:min-h-[150px]" : "overflow-hidden rounded-[22px] @min-[60rem]:min-h-[156px]"}`}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-3 sm:px-4 sm:pt-4 @min-[60rem]:pr-[22rem]">
              <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="hidden shrink-0 rounded-xl border-2 border-white/95 px-2.5 py-1 text-xl leading-tight font-bold @2xl:block">PCG</span>
                  {scope && (
                    <span className="hidden shrink-0 flex-col items-center leading-none @2xl:flex">
                      <Icon name="warehouse" size={30} />
                      <span className="mt-1 max-w-24 truncate text-[12px] font-semibold">{scope}</span>
                    </span>
                  )}
                  <span className="hidden h-12 w-px shrink-0 bg-white/45 @2xl:block" />
                  <span className="hidden shrink-0 @2xl:block"><Icon name={card.icon} size={42} /></span>
                  <div className="min-w-0">
                    <h1 className="text-[22px] leading-tight font-bold text-balance @2xl:text-[26px]">{numbered && `${card.no}. `}{title ?? t(`nav.${cardKey}` as MsgKey)}</h1>
                    <p className="mt-0.5 text-[14px] leading-snug font-medium text-white/95">{sub}</p>
                  </div>
                </div>
                {filters && <div className="flex w-full flex-wrap items-center gap-2 @2xl:w-auto @min-[90rem]:ml-auto">{filters}</div>}
              </div>
              {alerts.length > 0 && (
                <div className="flex w-full flex-wrap items-center gap-x-2.5 gap-y-1 rounded-2xl bg-[#fff6e0] px-3 py-1 sm:gap-x-4 sm:px-3.5 text-[14px] font-semibold text-ink @2xl:w-fit" role="status">
                  <span className="flex min-h-10 items-center gap-2 text-[15px] font-bold text-bad"><Icon name="alert" size={22} /> {t("dash.alert")}</span>
                  {alerts.map((a) => {
                    const body = (
                      <>
                        <Icon name={a.icon} size={19} className="shrink-0 text-[#17376c]" />
                        <span className="min-w-0">{a.label}</span>
                        {a.value && <span className="num shrink-0 rounded-full bg-[#ffe08a] px-3 py-0.5">{a.value}</span>}
                      </>
                    );
                    const cls = "flex min-h-11 min-w-0 items-center gap-1.5 sm:gap-2";
                    if (!a.href) return <span key={a.label} className={cls}>{body}</span>;
                    return a.href.startsWith("http") ? (
                      <a key={a.label} href={a.href} target="_blank" rel="noreferrer" className={`${cls} underline underline-offset-4`}>{body}</a>
                    ) : (
                      <Link key={a.label} href={a.href} className={`${cls} underline underline-offset-4`}>{body}</Link>
                    );
                  })}
                </div>
              )}
              {/* ปุยนุ่นพูดสรุป (จอแคบ) */}
              <div className="flex items-center gap-2.5 @min-[60rem]:hidden">
                <span className="relative block h-14 w-14 shrink-0 overflow-hidden rounded-full bg-[#bcd6ff] ring-2 ring-white">
                  <Image src={dog.src} alt="" width={dog.w} height={dog.h} className="absolute top-0.5 left-1/2 w-[62px] max-w-none -translate-x-1/2" />
                </span>
                <p className="min-w-0 rounded-2xl bg-white px-3.5 py-2 text-[14px] leading-snug font-semibold text-ink">{say.join(" · ")}</p>
              </div>
            </div>
            {/* ปุยนุ่นตัวใหญ่ + ลูกโป่งคำพูด (จอกว้าง) · ตัวซ่อนหลังการ์ดตัวเลข */}
            <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[22rem] overflow-hidden rounded-tr-[22px] @min-[60rem]:block">
              <Image src={dog.src} alt="" width={dog.w} height={dog.h} priority className={`absolute w-auto max-w-none ${dog.cls}`} />
              <p className="absolute top-2.5 left-0 flex min-h-[122px] w-[12.4rem] flex-col items-center justify-center rounded-[50%] bg-white px-4 py-3 text-center text-[13.5px] leading-snug font-bold text-ink shadow-md">
                <span aria-hidden="true" className="absolute right-5 bottom-1 h-5 w-5 translate-y-1/4 bg-white [clip-path:polygon(0_0,85%_0,100%_100%)]" />
                {say.map((x) => <span key={x} className="relative block">{x}</span>)}
              </p>
            </div>
          </div>
          {children && <div className="relative z-10 grid grid-flow-dense grid-cols-2 gap-2.5 px-3 pb-3 sm:px-4 sm:pb-4 @min-[44rem]:grid-cols-6 @min-[74rem]:grid-cols-[repeat(20,minmax(0,1fr))]">{children}</div>}
        </div>
      </header>
    </>
  );
}

// การ์ดตัวเลขบนหัว: 5 ใบต่อแถวบนจอกว้าง (4 ส่วนจาก 20) · size "lg" กว้างกว่า
const SPAN = { sm: "@min-[44rem]:col-span-2 @min-[74rem]:col-span-3", md: "@min-[44rem]:col-span-2 @min-[74rem]:col-span-4", lg: "col-span-2 @min-[44rem]:col-span-4 @min-[74rem]:col-span-6" };
type Size = keyof typeof SPAN;
const TILE = "flex min-w-0 flex-col rounded-2xl bg-linear-to-br from-white to-[#edf4ff] p-3 text-ink shadow-[0_6px_16px_-10px_rgb(4_25_74/0.7)]";

function TileTitle({ icon, title }: { icon: IconName; title: string }) {
  return (
    <h2 className="flex items-center gap-2 text-[15px] leading-tight font-bold">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-[#2f86ff] to-[#0b4fd8] text-white"><Icon name={icon} size={21} /></span>
      <span className="min-w-0">{title}</span>
    </h2>
  );
}

/** การ์ดหลักสีกรมท่า (ใบแรก) · full = เต็มแถวบนมือถือ ใช้เมื่อจำนวนใบเป็นเลขคี่ */
export function MainTile({ icon, title, value, unit, note, size = "md", full }: { icon: IconName; title: string; value: ReactNode; unit: string; note?: string; size?: Size; full?: boolean }) {
  return (
    <section className={`flex min-w-0 items-center justify-center gap-3 rounded-2xl border-2 border-white/90 bg-linear-to-br from-[#0f4fc4] to-[#07205f] px-3 py-3 text-white ${full ? "col-span-2" : ""} ${size === "md" ? "@min-[44rem]:col-span-4" : SPAN[size]}`}>
      <span className="hidden shrink-0 @lg:block"><Icon name={icon} size={46} /></span>
      <div className="min-w-0 text-center">
        <h2 className="text-[15px] leading-tight font-bold">{title}</h2>
        <p className="num whitespace-nowrap"><span className="text-[44px] leading-tight font-bold">{value}</span> <span className="text-xl font-bold">{unit}</span></p>
        {note && <p className="num text-[13px] leading-tight text-white/90">{note}</p>}
      </div>
    </section>
  );
}

/** ตัวเลขเดียว */
export function NumTile({ icon, title, value, unit, note, tone = "", size = "md" }: { icon: IconName; title: string; value: ReactNode; unit: string; note?: string; tone?: string; size?: Size }) {
  return (
    <section className={`${TILE} ${SPAN[size]}`}>
      <TileTitle icon={icon} title={title} />
      <p className="num flex flex-1 flex-wrap items-baseline justify-center gap-x-1.5 pt-1 text-center">
        <span className={`text-[36px] leading-tight font-bold ${tone}`}>{value}</span> <span className="text-[16px] font-bold">{unit}</span>
      </p>
      {note && <p className="num text-center text-[13px] leading-tight text-muted">{note}</p>}
    </section>
  );
}

/** หลายตัวเลขในใบเดียว */
export function SplitTile({ icon, title, items, size = "lg" }: { icon: IconName; title: string; items: { label: string; value: ReactNode; tone?: string }[]; size?: Size }) {
  return (
    <section className={`${TILE} col-span-2 ${SPAN[size]}`}>
      <TileTitle icon={icon} title={title} />
      <dl className="mt-1 grid flex-1 items-center divide-x divide-[#c5d5ee] text-center" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((x) => (
          <div key={x.label} className="min-w-0 px-1">
            <dt className="text-[14px] leading-tight font-semibold">{x.label}</dt>
            <dd className={`num text-[24px] leading-tight font-bold @min-[44rem]:text-[27px] ${x.tone ?? ""}`}>{x.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type Tone = "good" | "near" | "low" | "plain";
const BAR: Record<Tone, string> = { good: "bg-[#0a9130]", near: "bg-[#ffb800]", low: "bg-[#f43346]", plain: "bg-[#1f6fea]" };
const PILL: Record<Tone, string> = { good: "bg-[#c6f5c8] text-[#0b5c1e]", near: "bg-[#ffe9a3] text-[#5a3c00]", low: "bg-[#ffd2d4] text-[#9b1220]", plain: "bg-[#dbe8ff] text-[#0f3f9c]" };
/** สีเทียบเป้า: ถึง 100% เขียว · 85% ขึ้นไปเหลือง · ต่ำกว่านั้นแดง */
export const goalTone = (pct: number): Tone => (Math.round(pct) >= 100 ? "good" : pct >= 85 ? "near" : "low");

/** ตัวเลขเทียบเป้า: % + แถบ (goal = มีเป้าให้ถึง จึงใช้สีเขียว/เหลือง/แดง · ไม่ใส่ = สัดส่วนเฉยๆ สีน้ำเงิน) */
export function MeterTile({ icon, title, value, unit, target, pct, goal, note, size = "md" }: { icon: IconName; title: string; value: ReactNode; unit: string; target?: string; pct: number | null; goal?: boolean; note?: string; size?: Size }) {
  const tone: Tone = goal && pct !== null ? goalTone(pct) : "plain";
  return (
    <section className={`${TILE} col-span-2 ${SPAN[size]}`}>
      <TileTitle icon={icon} title={title} />
      <div className="mt-1 flex flex-1 items-center justify-between gap-2">
        <p className="num min-w-0 flex-1 text-center">
          <span className="block text-[36px] leading-none font-bold">{value}</span>
          <span className="text-[14px] font-bold">{unit}</span>
        </p>
        <p className="num flex shrink-0 flex-col items-stretch gap-1.5 text-center font-bold">
          {target && <span className="rounded-full bg-[#dde8fa] px-2.5 py-0.5 text-[13px] whitespace-nowrap">{target}</span>}
          <span className={`rounded-full px-2.5 py-0.5 text-[17px] ${PILL[tone]}`}>{pct === null ? "–" : `${Math.round(pct)}%`}</span>
        </p>
      </div>
      <span aria-hidden="true" className="mt-2 block h-3 overflow-hidden rounded-full bg-[#d5dfee]">
        {pct !== null && <span className={`block h-full rounded-full ${BAR[tone]}`} style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />}
      </span>
      {note && <p className="num mt-1 text-center text-[13px] leading-tight text-muted">{note}</p>}
    </section>
  );
}

/** ปุ่มเลือกแบบแคปซูลบนหัว เช่น สัปดาห์ / เดือน */
export function HeroPills<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T | null; options: { key: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className="flex rounded-xl bg-white p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" disabled={disabled} aria-pressed={value === o.key} onClick={() => onChange(o.key)} className={`min-h-11 rounded-lg px-3.5 text-[15px] font-bold whitespace-nowrap ${value === o.key ? "bg-[#1257d6] text-white" : "text-ink hover:bg-[#eaf2ff]"}`}>{o.label}</button>
      ))}
    </div>
  );
}

/** เลื่อนช่วงเวลา ‹ ก.ย. 2569 › บนหัว */
export function HeroStepper({ text, prev, next, onPrev, onNext, prevOff, nextOff }: { text: string; prev: string; next: string; onPrev: () => void; onNext: () => void; prevOff?: boolean; nextOff?: boolean }) {
  const btn = "grid h-11 w-11 shrink-0 place-items-center rounded-lg text-[#1257d6] hover:bg-[#eaf2ff] disabled:text-muted/40 disabled:hover:bg-transparent";
  return (
    <div className="flex flex-[1_1_16rem] items-center justify-between rounded-xl bg-white p-1 text-ink sm:flex-none">
      <button type="button" aria-label={prev} disabled={prevOff} onClick={onPrev} className={btn}><Icon name="back" size={20} /></button>
      <span className="num min-w-36 px-1 text-center text-[15px] font-bold">{text}</span>
      <button type="button" aria-label={next} disabled={nextOff} onClick={onNext} className={btn}><Icon name="next" size={20} /></button>
    </div>
  );
}

/** กล่องเนื้อหา: ไอคอนสี่เหลี่ยมน้ำเงิน + หัวข้อ */
export function DashPanel({ icon, title, note, extra, className = "", children }: { icon: IconName; title: string; note?: string; extra?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-[20px] border border-[#d5e2f5] bg-linear-to-b from-white to-[#f7faff] p-3.5 shadow-[0_8px_20px_-18px_rgb(4_25_74/0.8)] sm:p-4 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="flex min-w-0 flex-1 items-center gap-3 text-[18px] leading-tight font-bold text-ink">
          <span className="flex h-10 w-12 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-[#3b8bff] to-[#0b4fd8] text-white"><Icon name={icon} size={23} /></span>
          <span className="min-w-0">{title} {note && <span className="text-[14px] font-normal text-muted">{note}</span>}</span>
        </h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

const MEDAL = [
  { ring: "#f5a800", face: "#ffd65a", ribbon: "#f08a1d" },
  { ring: "#8e9db5", face: "#d5deea", ribbon: "#8496b5" },
  { ring: "#b9692f", face: "#efb081", ribbon: "#a85a28" },
];
/** เหรียญอันดับ 1–3 */
function Medal({ rank }: { rank: number }) {
  const c = MEDAL[rank - 1] ?? MEDAL[2];
  return (
    <svg viewBox="0 0 48 58" className="w-10 shrink-0 @2xl:absolute @2xl:top-2.5 @2xl:left-2.5 @2xl:w-11" aria-hidden="true">
      <path d="M14 36 8 54l7-2 4 5 6-16zM34 36l6 18-7-2-4 5-6-16z" fill={c.ribbon} />
      <circle cx="24" cy="23" r="21" fill={c.ring} />
      <circle cx="24" cy="23" r="16.5" fill={c.face} stroke="#fff" strokeOpacity=".75" strokeWidth="1.5" />
      <text x="24" y="31.5" textAnchor="middle" fontSize="24" fontWeight="800" fill="#102850">{rank}</text>
    </svg>
  );
}

export type TopItem = { id: string; rank: number; name: string; photo?: string | null; value: string; unit: string; pill?: string; note?: string };
const TOP_CARD = ["border-[#ffc62e] from-[#fff6d8] to-[#fffdf5]", "border-[#bcd0ee] from-[#e9f1fd] to-[#f8fbff]", "border-[#f5cdb6] from-[#fdeee5] to-[#fffaf7]"];
const TOP_PILL = ["bg-[#ffe9a3]", "bg-[#cfe0f8]", "bg-[#fbdccb]"];
const initial = (name: string) => [...name.replace(/^(นาย|นางสาว|นาง)\s*/, "").replace(/^[เแโใไ]/, "")][0] ?? "?";

/** TOP 3: จอแคบเรียงเป็นแถว จอกว้างเป็นการ์ดเหรียญ 3 ใบ */
export function TopThree({ title, note, items, empty }: { title: string; note?: string; items: TopItem[]; empty: string }) {
  const { t } = useI18n();
  return (
    <section className="@container min-w-0 overflow-hidden rounded-[20px] border border-[#d5e2f5] bg-white shadow-[0_8px_20px_-18px_rgb(4_25_74/0.8)]">
      <h2 className="flex flex-wrap items-center gap-x-2.5 bg-linear-to-r from-[#0b3f9e] to-[#1769e8] px-4 py-2.5 text-[18px] font-bold text-white">
        <Icon name="trophy" size={25} /> {title} {note && <span className="text-[14px] font-medium text-white/95">({note})</span>}
      </h2>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-[15px] text-muted">{empty}</p>
      ) : (
        <ol className="grid gap-2.5 p-3 @2xl:grid-cols-3">
          {items.map((p, i) => {
            const tone = Math.min(p.rank, 3) - 1;
            return (
              <li key={p.id} aria-label={t("dash.rank", { n: p.rank })} className={`relative flex min-w-0 items-center gap-3 rounded-2xl border-2 bg-linear-to-b p-2.5 text-ink @2xl:flex-col @2xl:gap-1.5 @2xl:px-2 @2xl:pt-5 @2xl:pb-4 @2xl:text-center ${TOP_CARD[tone] ?? TOP_CARD[2]}`} style={{ order: i }}>
                <Medal rank={p.rank} />
                <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-[#dbe9ff] text-[22px] font-bold text-[#1257d6] ring-2 ring-[#7db2ff] @2xl:h-[76px] @2xl:w-[76px] @2xl:text-[28px]" aria-hidden="true">
                  {p.photo ? <FramedPhoto src={p.photo} /> : initial(p.name)}
                </span>
                <div className="min-w-0 flex-1 @2xl:w-full">
                  <p className="text-[16px] leading-snug font-bold break-words">{p.name}</p>
                  {p.note && <p className="truncate text-[13px] text-muted">{p.note}</p>}
                  <p className="num leading-tight"><span className="text-[28px] font-bold">{p.value}</span> <span className="text-[14px] font-bold">{p.unit}</span></p>
                  {p.pill && <span className={`num mt-1 inline-block rounded-full px-3 py-0.5 text-[13px] font-semibold ${TOP_PILL[tone] ?? TOP_PILL[2]}`}>{p.pill}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
