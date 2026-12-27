"use client";

// การทำงานผิดพลาด: รายการของฉัน + อันดับของฉันในตำแหน่ง + อันดับ 1-3 ของทุกตำแหน่ง (จำนวนครั้ง ไม่มีชื่อ)
// ข้อมูลมาจากแอป Warehouse Ops แบบเรียลไทม์ · ไม่แสดงว่าใครเป็นคนลง (ข้อมูลนั้นไม่ได้ส่งมาที่นี่เลย)
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Icon } from "@/components/Icon";
import { MistakeItem } from "@/components/mistakes/MistakeItem";
import { MyWarnings } from "@/components/warnings/MyWarnings";
import { NOTES_NEW } from "@/components/NotificationBell";
import { PageHelper, Puinun } from "@/components/Puinun";
import { Alert, Badge, Button, Empty, Loading } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import { MISTAKES_CHANGED, loadMyMistakes, loadRanking, type Mistake, type MistakeRanking, type RankRow } from "@/lib/my-mistakes";
import { addMonths, todayIso } from "@/lib/shifts";
import { errText } from "@/lib/supabase";
import { useOptions } from "@/lib/useOptions";

export default function MistakesPage() {
  const { profile, demo, viewAs } = useApp();
  const { t, fmt } = useI18n();
  const causes = useOptions(["mistake_cause"]).mistake_cause;
  const thisMonth = todayIso().slice(0, 7);
  const [ym, setYm] = useState(thisMonth);
  const [rows, setRows] = useState<Mistake[] | null>(null);
  const [rank, setRank] = useState<{ ym: string; data: MistakeRanking } | null>(null);
  const [err, setErr] = useState("");
  const uid = profile.id;

  const load = useCallback(
    async (fresh: boolean) => {
      try {
        const [m, r] = await Promise.all([viewAs ? [] : loadMyMistakes(uid, demo, fresh), loadRanking(ym, demo)]);
        setRows(m);
        setRank({ ym, data: r });
        setErr("");
      } catch (e) {
        setErr(localizeError(errText(e), t));
      }
    },
    [uid, demo, ym, t, viewAs],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปิดหน้า/เปลี่ยนเดือน
    load(true);
    const reload = () => void load(true);
    const same = () => void load(false);
    window.addEventListener(NOTES_NEW, reload);
    window.addEventListener(MISTAKES_CHANGED, same);
    return () => {
      window.removeEventListener(NOTES_NEW, reload);
      window.removeEventListener(MISTAKES_CHANGED, same);
    };
  }, [load]);

  const data = rank?.ym === ym ? rank.data : null;
  const month = (rows ?? []).filter((m) => m.incident_date.startsWith(ym));

  return (
    <AppShell title={t("nav.mistakes")}>
      <PageHelper pose="docs" title={t("nav.mistakes")}>{t("mk.helper")}</PageHelper>
      <div className="mb-4 flex items-center justify-center gap-2">
        <Button variant="secondary" size="sm" aria-label={t("common.prevMonth")} onClick={() => setYm(addMonths(ym, -1))}>
          <Icon name="back" size={18} />
        </Button>
        <span className="min-w-40 text-center text-xl font-bold text-brand">{fmt.month(ym)}</span>
        <Button variant="secondary" size="sm" aria-label={t("common.nextMonth")} disabled={ym >= thisMonth} onClick={() => setYm(addMonths(ym, 1))}>
          <Icon name="next" size={18} />
        </Button>
      </div>
      {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
      {!data || !rows ? (
        !err && <Loading />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section>
            {viewAs ? (
              <Empty>{t("mk.ownerOnly")}</Empty>
            ) : (
              <>
                <MyWarnings />
                {data.me && <MyRank me={data.me} />}
                <h2 className="mt-5 mb-2 px-1 text-[17px] font-bold">{t("mk.mine", { n: month.length })}</h2>
                {month.length ? (
                  <ul className="space-y-2.5">
                    {month.map((m) => (
                      <li key={m.id}>
                        <MistakeItem m={m} causes={causes} status={m.acked_at ? <Badge tone="green">{t("mk.acked")}</Badge> : <Badge tone="amber">{t("mk.notAcked")}</Badge>} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-2xl bg-white px-4 py-3 text-[15px] text-muted ring-1 ring-line">{t("mk.none")}</p>
                )}
              </>
            )}
          </section>

          <section>
            <h2 className="px-1 text-[17px] font-bold xl:mt-0">{t("mk.byPosition")}</h2>
            <p className="mb-2 px-1 text-[14px] text-muted">{t("mk.byPositionHint")}</p>
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {data.positions.map((p) => (
                <li key={p.position} className={`rounded-[18px] bg-white p-3.5 ring-1 ${!viewAs && p.position === data.me?.position ? "ring-2 ring-brand" : "ring-line"}`}>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <h3 className="min-w-0 text-[16px] leading-snug font-bold">{p.position}</h3>
                    <span className="shrink-0 text-[13px] text-muted">{t("common.people", { n: p.people })}</span>
                  </div>
                  <Ranks rows={p.ranks} />
                </li>
              ))}
            </ul>
            <p className="mt-3 px-1 text-[13px] text-muted">{t("mk.small", { n: data.min_people })}</p>
          </section>
        </div>
      )}
    </AppShell>
  );
}

function MyRank({ me }: { me: NonNullable<MistakeRanking["me"]> }) {
  const { t } = useI18n();
  return (
    <div className={`flex items-end gap-2 overflow-hidden rounded-[22px] pr-4 pl-2 ${me.rank ? "bg-[#fff6d6]" : "bg-[#e3f5ea]"}`}>
      <Puinun pose={me.rank ? "think" : "happy"} height={118} className="-mb-1" />
      <div className="min-w-0 flex-1 py-3.5">
        <p className="text-[14px] text-ink/75">{t("mk.myRank", { pos: me.position })}</p>
        <p className="num text-[22px] leading-tight font-bold text-brand sm:text-[25px]">{me.rank ? t("mk.rankOf", { r: me.rank, n: me.total }) : t("mk.noRank")}</p>
        <p className="mt-0.5 text-[14px] leading-snug">{me.rank ? t("mk.rankHint", { n: me.times }) : t("mk.noRankHint")}</p>
      </div>
    </div>
  );
}

function Ranks({ rows }: { rows: RankRow[] }) {
  const { t } = useI18n();
  if (!rows.length) return <p className="py-1 text-[15px] font-semibold text-ok">{t("mk.posNone")}</p>;
  return (
    <ol className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.rank} className="flex items-center gap-2.5 rounded-xl bg-paper px-2.5 py-1.5">
          <span className={`num flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[16px] font-bold ${r.rank === 1 ? "bg-brand text-white" : "bg-sky text-brand"}`}>{r.rank}</span>
          <span className="min-w-0 flex-1 text-[14px] text-muted">{t("mk.persons", { n: r.persons })}</span>
          <span className="num shrink-0 text-[17px] font-bold">{t("mk.times", { n: r.times })}</span>
        </li>
      ))}
    </ol>
  );
}
