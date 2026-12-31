"use client";

// กลุ่มเมนูพับเก็บได้ (ผู้ใช้ขอ 28 พ.ย. 2569: เมนูเยอะ เลื่อนหายาก)
// - กลุ่ม top (หน้าหลัก Dashboard รายงาน) อยู่บนสุด ไม่มีหัวกลุ่ม ไม่พับ
// - กดหัวกลุ่ม = เปิด/พับ · กลุ่มที่มีหน้าที่เปิดอยู่เปิดเองเสมอ
// - กลุ่มที่พับไว้ แสดงไอคอนเล็กของทุกเมนูในกลุ่มเป็นแถว แตะไปหน้านั้นได้ทันทีโดยไม่ต้องเปิดกลุ่ม
// - จำว่าเปิดกลุ่มไหนไว้ในเครื่องนี้ (localStorage · ถ้าใช้ไม่ได้ก็ทำงานปกติ)
import { useEffect, useId, useState, type ComponentProps } from "react";
import Link from "next/link";
import { Icon, type IconName } from "./Icon";
import type { NavItem } from "@/lib/nav";

type Group = { id: string; items: NavItem[] };
const KEY = "wha-nav-open-v1";
export const GROUP_ICON: Record<string, IconName> = { mine: "user", time: "calendar", staff: "users", pull: "forklift", manage: "gear" };

function readOpen(): Record<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

/** สถานะเปิด/พับของแต่ละกลุ่ม · ค่าเริ่มต้น: เปิดเฉพาะกลุ่มของหน้าที่เปิดอยู่ (กลุ่มอื่นแสดงแถวไอคอนทางลัด) */
export function useNavOpen(groups: Group[], active: string | null) {
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- อ่านค่าที่จำไว้ในเครื่องหลังแสดงผลครั้งแรก (กันหน้าไม่ตรงกับเซิร์ฟเวอร์)
    setSaved(readOpen());
  }, []);
  const activeGroup = groups.find((g) => g.items.some((i) => i.key === active))?.id;
  const isOpen = (id: string) => id === activeGroup || (saved[id] ?? false);
  const toggle = (id: string) => {
    const next = { ...saved, [id]: !isOpen(id) };
    setSaved(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* โหมดส่วนตัว/ปิดที่เก็บข้อมูล: ไม่จำ แต่ใช้งานได้ */
    }
  };
  return { isOpen, toggle, activeGroup };
}

/** หัวกลุ่ม + เนื้อหาที่ยืด/หดได้ (ใช้ grid-rows 0fr→1fr ให้ขยับนุ่มและเคารพ reduced motion) */
function Fold({ open, id, children }: { open: boolean; id: string; children: React.ReactNode }) {
  return (
    <div id={id} className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
      <div className="min-h-0 overflow-hidden" inert={!open}>{children}</div>
    </div>
  );
}

/**
 * ลิงก์ในแถบซ้าย: เตรียมหน้าไว้ล่วงหน้าเฉพาะเมนูที่กำลังจะกด (เมาส์ชี้ แตะ หรือเลื่อนด้วยแป้นพิมพ์)
 * ปกติ Next เตรียมทุกลิงก์ที่เห็นบนจอ แถบนี้มีได้ถึง 25 เมนู = ยิงขอเซิร์ฟเวอร์หลายสิบครั้งทุกครั้งที่เปิดหน้า
 */
function SidebarLink(props: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [near, setNear] = useState(false);
  const warm = () => setNear(true);
  return <Link {...props} prefetch={near ? null : false} onMouseEnter={warm} onTouchStart={warm} onFocus={warm} />;
}

function SideLink({ i, on, label, strong }: { i: NavItem; on: boolean; label: string; strong?: boolean }) {
  return (
    <SidebarLink
      href={i.href}
      aria-current={on ? "page" : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition ${strong ? "font-bold" : ""} ${on ? "bg-white font-semibold text-brand" : strong ? "text-white hover:bg-white/10" : "text-white/85 hover:bg-white/10"}`}
    >
      <Icon name={i.icon} size={20} className={on ? "text-brand" : "text-white/65"} />
      {label}
    </SidebarLink>
  );
}

/** แถบซ้าย (จอใหญ่): พื้นกรมท่า */
export function SidebarGroups({
  groups,
  active,
  title,
  label,
}: {
  groups: Group[];
  active: string | null;
  title: (id: string) => string;
  label: (i: NavItem) => string;
}) {
  const { isOpen, toggle, activeGroup } = useNavOpen(groups, active);
  const uid = useId();
  const top = groups.find((g) => g.id === "top")?.items ?? [];
  return (
    <div className="space-y-1.5">
      <ul className="space-y-0.5 pb-1.5">
        {top.map((i) => <li key={i.key}><SideLink i={i} on={active === i.key} label={label(i)} strong /></li>)}
      </ul>
      {groups.filter((g) => g.id !== "top").map((g) => {
        const open = isOpen(g.id);
        const panel = `${uid}-${g.id}`;
        const here = g.id === activeGroup;
        return (
          <section key={g.id} className={`rounded-2xl transition-colors ${open ? "bg-white/[0.06]" : ""}`}>
            <button
              type="button"
              onClick={() => toggle(g.id)}
              aria-expanded={open}
              aria-controls={panel}
              disabled={here}
              title={here ? "กลุ่มของหน้าที่เปิดอยู่" : open ? "พับกลุ่มนี้" : "เปิดกลุ่มนี้"}
              className="group flex min-h-11 w-full items-center gap-2.5 rounded-2xl px-3 text-left disabled:cursor-default enabled:hover:bg-white/10"
            >
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${here ? "bg-piping text-white" : "bg-white/12 text-white/80"}`}>
                <Icon name={GROUP_ICON[g.id] ?? "grid"} size={16} />
              </span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-white">{title(g.id)}</span>
              <span className="rounded-full bg-white/12 px-2 text-[12px] font-semibold text-white/70">{g.items.length}</span>
              <Icon name="next" size={16} className={`shrink-0 text-white/60 transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-90" : ""} ${here ? "opacity-0" : ""}`} />
            </button>
            {/* พับอยู่: ไอคอนเล็กของทุกเมนู แตะไปหน้านั้นได้เลย */}
            {!open && (
              <ul className="flex flex-wrap gap-1 px-3 pt-0.5 pb-2 pl-[3.1rem]" aria-label={`ทางลัด ${title(g.id)}`}>
                {g.items.map((i) => (
                  <li key={i.key}>
                    <SidebarLink
                      href={i.href}
                      title={label(i)}
                      aria-label={label(i)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-white/70 hover:bg-white/15 hover:text-white focus-visible:bg-white/15"
                    >
                      <Icon name={i.icon} size={17} />
                    </SidebarLink>
                  </li>
                ))}
              </ul>
            )}
            <Fold open={open} id={panel}>
              <ul className="space-y-0.5 px-1.5 pb-2">
                {g.items.map((i) => <li key={i.key}><SideLink i={i} on={active === i.key} label={label(i)} /></li>)}
              </ul>
            </Fold>
          </section>
        );
      })}
    </div>
  );
}

/** หน้ารวมเมนู (มือถือ): พื้นสว่าง การ์ด 2 คอลัมน์ */
export function SheetGroups({
  groups,
  active,
  title,
  label,
  desc,
  onPick,
}: {
  groups: Group[];
  active: string | null;
  title: (id: string) => string;
  label: (i: NavItem) => string;
  desc: (i: NavItem) => string;
  onPick: () => void;
}) {
  const { isOpen, toggle, activeGroup } = useNavOpen(groups, active);
  const uid = useId();
  const top = groups.find((g) => g.id === "top")?.items ?? [];
  return (
    <div className="space-y-2.5">
      <ul className="grid gap-2" style={{ gridTemplateColumns: `repeat(${top.length}, minmax(0, 1fr))` }}>
        {top.map((i) => (
          <li key={i.key}>
            <Link
              href={i.href}
              onClick={onPick}
              aria-current={active === i.key ? "page" : undefined}
              className={`flex h-full min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-[18px] bg-white px-1 py-2 text-center text-[15px] leading-tight font-bold text-ink ring-1 ${active === i.key ? "ring-2 ring-brand" : "ring-line"}`}
            >
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${active === i.key ? "bg-brand text-white" : "bg-sky text-brand"}`}>
                <Icon name={i.icon} size={20} />
              </span>
              {label(i)}
            </Link>
          </li>
        ))}
      </ul>
      {groups.filter((g) => g.id !== "top").map((g) => {
        const open = isOpen(g.id);
        const panel = `${uid}-m-${g.id}`;
        const here = g.id === activeGroup;
        return (
          <section key={g.id} className="rounded-[20px] bg-white ring-1 ring-line">
            <button
              type="button"
              onClick={() => toggle(g.id)}
              aria-expanded={open}
              aria-controls={panel}
              disabled={here}
              className="flex min-h-14 w-full items-center gap-3 rounded-[20px] px-4 text-left disabled:cursor-default"
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${here ? "bg-piping text-white" : "bg-sky text-brand"}`}>
                <Icon name={GROUP_ICON[g.id] ?? "grid"} size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-bold text-ink">{title(g.id)}</span>
                {!open && <span className="block truncate text-[12px] text-muted">{g.items.map(label).join(" · ")}</span>}
              </span>
              <span className="rounded-full bg-paper px-2 text-[13px] font-semibold text-muted">{g.items.length}</span>
              {!here && <Icon name="next" size={18} className={`shrink-0 text-muted transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-90" : ""}`} />}
            </button>
            <Fold open={open} id={panel}>
              <ul className="grid grid-cols-2 gap-2 px-3 pb-3">
                {g.items.map((i) => (
                  <li key={i.key}>
                    <Link
                      href={i.href}
                      onClick={onPick}
                      aria-current={active === i.key ? "page" : undefined}
                      className={`flex h-full min-h-[88px] flex-col gap-1 rounded-[16px] bg-paper p-3 ring-1 ${active === i.key ? "ring-2 ring-brand" : "ring-transparent"}`}
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-brand">
                        <Icon name={i.icon} size={20} />
                      </span>
                      <span className="leading-tight font-semibold text-ink">{label(i)}</span>
                      <span className="text-[12px] leading-snug text-muted">{desc(i)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Fold>
          </section>
        );
      })}
    </div>
  );
}
