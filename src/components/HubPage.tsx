"use client";

// หน้ารวม Dashboard / รายงาน: การ์ดเรียงหมายเลขให้กดเลือก · เห็นเฉพาะการ์ดที่ตัวเองมีสิทธิ์เปิด (กฎเดียวกับเมนู)
import Link from "next/link";
import { AppShell } from "./AppShell";
import { useApp } from "./AuthProvider";
import { Icon } from "./Icon";
import { PageHelper } from "./Puinun";
import { Empty } from "./ui";
import { cardsFor, type HubId } from "@/lib/nav";
import { useI18n } from "@/i18n";
import type { MsgKey } from "@/i18n/th";

export function HubPage({ hub }: { hub: HubId }) {
  const { profile, modules, loadingTeam, rtTeam, hr } = useApp();
  const { t } = useI18n();
  const cards = cardsFor(hub, profile.role, modules, loadingTeam, rtTeam, hr);
  const title = t(`nav.${hub}`);
  return (
    <AppShell title={title} minRole="supervisor" hrToo={hub === "reports"} back="/">
      <PageHelper pose={hub === "reports" ? "paper" : "point"} title={title}>{t(`hub.${hub}.help`)}</PageHelper>
      {cards.length === 0 ? (
        <Empty>{t("hub.empty")}</Empty>
      ) : (
        <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <li key={c.key}>
              <Link href={c.href} className="group flex h-full min-h-[96px] items-center gap-3.5 rounded-[20px] bg-white p-4 ring-1 ring-line transition hover:ring-2 hover:ring-brand">
                <span className="num flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand text-[28px] font-bold text-white">{c.no}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[18px] leading-tight font-bold text-ink">{t(`nav.${c.key}` as MsgKey)}</span>
                  <span className="mt-1 block text-[14px] leading-snug text-muted">{t(`nav.${c.key}.desc` as MsgKey)}</span>
                </span>
                <Icon name={c.icon} size={24} className="shrink-0 text-brand/45 transition group-hover:text-brand" />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </AppShell>
  );
}
