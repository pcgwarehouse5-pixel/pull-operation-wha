"use client";

// Dashboard ลำดับทักษะพนักงาน: ในแต่ละตำแหน่ง ใครมีทักษะมากที่สุด (วัดจากทักษะที่ใส่ไว้ในทะเบียนพนักงาน)
// เลือกตำแหน่งจากการ์ดด้านบน → อันดับ 1–3 · ตารางอันดับทุกคน · แต่ละทักษะมีกี่คน
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Loading, inputCls } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { FramedPhoto } from "@/components/FramedPhoto";
import { DashHero, DashPanel, MainTile, MeterTile, NumTile, TopThree, type Mood } from "@/components/dash/DashKit";
import { BarSelect, SkillIcon } from "@/components/pull/PullUI";
import { fetchAll, sb, errText } from "@/lib/supabase";
import { usePhotoUrls } from "@/lib/photos";
import { inScope } from "@/lib/view-scope";
import { isGlobal } from "@/lib/types";
import { downloadCsv } from "@/lib/csv";
import { todayIso } from "@/lib/shifts";
import { skillStyle } from "@/lib/pull";
import { BAND_LABEL, bandOf, rankByPosition, type RankBand, type RankInput, type RankedPerson } from "@/lib/skill-rank";

type Loaded = { people: (RankInput & { photo: boolean })[]; catalog: Record<string, string[]> };

const BAND_COLOR: Record<RankBand, { bar: string; bg: string; text: string }> = {
  full: { bar: "#1e8e5a", bg: "#eaf7f0", text: "#166a43" },
  high: { bar: "#2563eb", bg: "#e8f0fe", text: "#1d4ed8" },
  mid: { bar: "#f59e0b", bg: "#fdf3e1", text: "#b45309" },
  low: { bar: "#e5484d", bg: "#fdecec", text: "#c0262d" },
  none: { bar: "#9aa3b5", bg: "#f1f3f7", text: "#5b6478" },
};
const MEDAL = ["#f5b301", "#9aa3b5", "#c47a3d"];

async function loadAll(): Promise<Loaded> {
  const [profiles, skills, links] = await Promise.all([
    fetchAll<{ id: string; employee_code: string; first_name_th: string; last_name_th: string | null; nickname: string | null; position: string | null; warehouse_id: string | null; avatar_url: string | null; status: string; role: string }>((f, t) =>
      sb().from("profiles").select("id, employee_code, first_name_th, last_name_th, nickname, position, warehouse_id, avatar_url, status, role").eq("status", "active").order("employee_code").range(f, t),
    ),
    fetchAll<{ id: string; name: string; position: string; sort_order: number; is_active: boolean }>((f, t) => sb().from("skills").select("id, name, position, sort_order, is_active").order("position").order("sort_order").order("name").range(f, t)),
    fetchAll<{ user_id: string; skill_id: string }>((f, t) => sb().from("employee_skills").select("user_id, skill_id").order("user_id").order("skill_id").range(f, t)),
  ]);
  const name = new Map(skills.map((s) => [s.id, s.name]));
  const mine = new Map<string, string[]>();
  for (const l of links) {
    const n = name.get(l.skill_id);
    if (n) (mine.get(l.user_id) ?? mine.set(l.user_id, []).get(l.user_id)!).push(n);
  }
  const catalog: Record<string, string[]> = {};
  for (const s of skills) if (s.is_active) (catalog[s.position] ??= []).push(s.name);
  return {
    catalog,
    people: profiles
      .filter((p) => p.role === "employee" || p.role === "supervisor")
      .map((p) => ({ id: p.id, code: p.employee_code, name: `${p.first_name_th} ${p.last_name_th ?? ""}`.trim(), nickname: p.nickname, position: p.position, warehouse_id: p.warehouse_id, skills: mine.get(p.id) ?? [], photo: !!p.avatar_url })),
  };
}

export default function RankingPage() {
  const { profile, warehouses, myWarehouseIds, scope, demo } = useApp();
  const [data, setData] = useState<Loaded | null>(null);
  const [err, setErr] = useState("");
  const [wh, setWh] = useState("");
  const [pos, setPos] = useState("");
  const [q, setQ] = useState("");

  const whs = useMemo(() => {
    const act = warehouses.filter((w) => w.is_active && inScope(scope, w.id)).sort((a, b) => a.code.localeCompare(b.code, "th", { numeric: true }));
    return isGlobal(profile.role) ? act : act.filter((w) => myWarehouseIds.includes(w.id));
  }, [warehouses, myWarehouseIds, profile.role, scope]);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        let d: Loaded;
        if (demo) {
          // โหมดตัวอย่าง: ใช้คลังกลางสมมติของหน้า Pull (มีตำแหน่งและทักษะครบ)
          const cfg = demo.previewPullConfig();
          const catalog: Record<string, string[]> = {};
          for (const [skill, poss] of Object.entries(cfg.skillPositions)) for (const p of poss) (catalog[p] ??= []).push(skill);
          const pool = demo.previewPullPool(whs[0]?.id ?? "", todayIso(), "morning");
          d = { catalog, people: pool.map((p) => ({ id: p.user_id, code: p.employee_code, name: p.name, nickname: p.nickname, position: p.emp_position, warehouse_id: p.warehouse_id, skills: p.skills, photo: false })) };
        } else {
          d = await loadAll();
        }
        if (live) {
          setData(d);
          setErr("");
        }
      } catch (e) {
        if (live) setErr(errText(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [demo, whs]);

  const whIds = useMemo(() => new Set(whs.map((w) => w.id)), [whs]);
  const ranks = useMemo(() => {
    if (!data) return [];
    const people = data.people.filter((p) => (wh ? p.warehouse_id === wh : !!p.warehouse_id && whIds.has(p.warehouse_id)));
    return rankByPosition(people, data.catalog);
  }, [data, wh, whIds]);
  const cur = ranks.find((r) => r.position === pos) ?? ranks[0] ?? null;
  const whCode = (id: string | null) => warehouses.find((w) => w.id === id)?.code ?? "—";
  const photoOf = useMemo(() => new Set((data?.people ?? []).filter((p) => p.photo).map((p) => p.id)), [data]);

  const s = q.trim().toLowerCase();
  const shown = (cur?.people ?? []).filter((p) => !s || `${p.code} ${p.name} ${p.nickname ?? ""}`.toLowerCase().includes(s));
  const top = (cur?.people ?? []).slice(0, 3);
  const photos = usePhotoUrls([...top, ...shown.slice(0, 60)].filter((p) => photoOf.has(p.id)).map((p) => p.id));

  function exportCsv() {
    if (!cur) return;
    downloadCsv(`ลำดับทักษะ-${cur.position}-${todayIso()}.csv`, [
      ["อันดับ", "รหัสพนักงาน", "ชื่อ", "ชื่อเล่น", "ตำแหน่ง", "คลัง", "จำนวนทักษะ", "ทักษะทั้งหมดของตำแหน่ง", "%", "ทักษะที่มี", "ทักษะที่ยังไม่มี"],
      ...cur.people.map((p) => [p.rank, p.code, p.name, p.nickname ?? "", cur.position, whCode(p.warehouse_id), p.count, cur.skills.length, p.pct, p.have.join(", "), p.missing.join(", ")]),
    ]);
  }

  const few = cur ? [...cur.coverage].sort((a, b) => a.count - b.count)[0] : undefined;
  const talk: { mood: Mood; say: string[] } = err
    ? { mood: "worry", say: ["โหลดข้อมูลไม่สำเร็จ"] }
    : !data
      ? { mood: "ok", say: ["กำลังรวมข้อมูล"] }
      : !cur
        ? { mood: "ok", say: ["ยังไม่มีข้อมูลทักษะ"] }
        : { mood: cur.none ? "worry" : cur.full ? "good" : "ok", say: [cur.none ? `${cur.none} คนยังไม่มีทักษะ` : cur.full ? `ทำได้ครบทุกทักษะ ${cur.full} คน` : "ยังไม่มีใครทำได้ครบทุกทักษะ", ...(few ? [`ทักษะที่มีคนน้อยสุด`, `${few.skill} (${few.count} คน)`] : [])] };

  return (
    <AppShell title="ลำดับทักษะพนักงาน" minRole="supervisor" wide>
      <DashHero
        cardKey="pull-ranking"
        sub="นับจากทักษะในทะเบียนพนักงาน เทียบกับทักษะทั้งหมดของตำแหน่ง"
        scope={wh ? whCode(wh) : "ทุกคลัง"}
        {...talk}
        filters={
          <>
            <BarSelect label="คลัง" value={wh} onChange={setWh}>
              <option value="">ทุกคลัง</option>
              {whs.map((w) => (
                <option key={w.id} value={w.id}>{w.code}</option>
              ))}
            </BarSelect>
            {cur && (
              <BarSelect label="ตำแหน่ง" value={cur.position} onChange={(v) => (setPos(v), setQ(""))}>
                {ranks.map((r) => <option key={r.position} value={r.position}>{r.position}</option>)}
              </BarSelect>
            )}
          </>
        }
      >
        <MainTile icon="users" title={cur ? `ตำแหน่ง ${cur.position}` : "คนในตำแหน่ง"} value={cur?.people.length ?? "–"} unit="คน" />
        <NumTile icon="tool" title="ทักษะของตำแหน่ง" value={cur?.skills.length ?? "–"} unit="ทักษะ" />
        <MeterTile icon="chart" title="ทักษะเฉลี่ยต่อคน" value={cur?.avg ?? "–"} unit="ทักษะ" target={cur ? `จาก ${cur.skills.length}` : undefined} pct={cur?.skills.length ? (cur.avg / cur.skills.length) * 100 : null} />
        <NumTile icon="check" title="ครบทุกทักษะ" value={cur?.full ?? "–"} unit="คน" tone="text-ok" />
        <NumTile icon="alert" title="ยังไม่มีทักษะ" value={cur?.none ?? "–"} unit="คน" tone={cur?.none ? "text-bad" : ""} />
      </DashHero>
      {err && <div className="mb-4"><Alert tone="error">{err}</Alert></div>}
      {!data ? (
        <Loading />
      ) : !cur ? (
        <Alert tone="warning">
          ยังไม่มีพนักงานที่มีตำแหน่งตรงกับรายการทักษะ · ตั้งทักษะของแต่ละตำแหน่งที่ <Link href="/settings" className="font-semibold underline">ตั้งค่าตัวเลือก</Link> แล้วใส่ทักษะให้พนักงานที่ <Link href="/employees" className="font-semibold underline">ทะเบียนพนักงาน</Link>
        </Alert>
      ) : (
        <>
          {/* เลือกตำแหน่ง */}
          <ul className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6" aria-label="เลือกตำแหน่ง">
            {ranks.map((r) => {
              const on = r.position === cur.position;
              const pct = r.skills.length ? Math.round((r.avg / r.skills.length) * 100) : 0;
              return (
                <li key={r.position}>
                  <button type="button" aria-pressed={on} onClick={() => { setPos(r.position); setQ(""); }}
                    className={`flex h-full w-full flex-col gap-1.5 rounded-2xl p-3 text-left ring-1 transition ${on ? "bg-[#1257d6] text-white ring-[#1257d6] shadow-md" : "bg-white text-ink ring-line hover:-translate-y-0.5 hover:shadow-sm"}`}>
                    <span className="text-[16px] leading-snug font-bold break-words">{r.position}</span>
                    <span className={`text-[13px] ${on ? "text-white" : "text-muted"}`}>{r.people.length} คน · {r.skills.length} ทักษะ</span>
                    <span className="flex items-center gap-2">
                      <span className={`h-2 flex-1 overflow-hidden rounded-full ${on ? "bg-white/25" : "bg-[#e3e7ef]"}`}>
                        <span className={`block h-full rounded-full ${on ? "bg-white" : "bg-brand"}`} style={{ width: `${pct}%` }} />
                      </span>
                      <span className="text-[13px] font-bold tabular-nums">เฉลี่ย {r.avg}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
            <div className="min-w-0">
              {/* อันดับ 1–3 */}
              {top.length > 0 && (
                <div className="mb-4">
                  <TopThree
                    title="TOP 3 ทักษะมากที่สุด"
                    note={cur.position}
                    empty=""
                    items={top.map((p) => ({ id: p.id, rank: p.rank, name: p.nickname || p.name, photo: photos.get(p.id), note: `${p.code} · ${whCode(p.warehouse_id)}`, value: String(p.count), unit: `จาก ${cur.skills.length} ทักษะ`, pill: p.count === cur.skills.length ? "ครบทุกทักษะ" : `${p.pct}%` }))}
                  />
                </div>
              )}

              {/* ตารางอันดับ */}
              <DashPanel icon="users" title="อันดับทั้งหมด" note={cur.position} extra={
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ รหัส" aria-label="ค้นหาชื่อพนักงาน" className={`${inputCls} min-h-11 w-full sm:w-56`} />
                  <button type="button" onClick={exportCsv} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-paper px-3 font-semibold text-brand ring-1 ring-line hover:bg-white">
                    <Icon name="download" size={18} /> ส่งออก CSV
                  </button>
                </div>
              }>
                <ul className="divide-y divide-line">
                  {shown.map((p) => (
                    <Row key={p.id} p={p} total={cur.skills.length} skills={cur.skills} wh={whCode(p.warehouse_id)} url={photos.get(p.id)} />
                  ))}
                  {!shown.length && <li className="py-6 text-center text-muted">ไม่พบพนักงาน</li>}
                </ul>
              </DashPanel>
            </div>

            {/* แต่ละทักษะมีกี่คน + กลุ่มระดับ */}
            <aside className="flex min-w-0 flex-col gap-4">
              <DashPanel icon="tool" title="แต่ละทักษะมีกี่คน">
                <p className="mb-3 text-[13px] text-muted">ทักษะที่มีคนน้อย = ควรฝึกเพิ่ม</p>
                <ul className="flex flex-col gap-2.5">
                  {cur.coverage.map((c) => {
                    const pct = cur.people.length ? Math.round((c.count / cur.people.length) * 100) : 0;
                    return (
                      <li key={c.skill} className="flex items-center gap-2.5">
                        <SkillIcon name={c.skill} size={32} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-[14px] font-semibold text-ink">{c.skill}</span>
                            <span className="shrink-0 text-[13px] font-bold tabular-nums text-ink">{c.count} คน <span className="font-normal text-muted">({pct}%)</span></span>
                          </div>
                          <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#e3e7ef]">
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: skillStyle(c.skill).color }} />
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </DashPanel>
              <DashPanel icon="chart" title="แบ่งตามจำนวนทักษะ">
                <ul className="flex flex-col gap-2">
                  {(["full", "high", "mid", "low", "none"] as RankBand[]).map((b) => {
                    const n = cur.people.filter((p) => bandOf(p.count, cur.skills.length) === b).length;
                    if (!n) return null;
                    const c = BAND_COLOR[b];
                    return (
                      <li key={b} className="flex items-center justify-between rounded-xl px-3 py-2" style={{ background: c.bg, color: c.text }}>
                        <span className="font-semibold">{BAND_LABEL[b]}</span>
                        <span className="text-lg font-bold tabular-nums">{n} คน</span>
                      </li>
                    );
                  })}
                </ul>
              </DashPanel>
            </aside>
          </div>
        </>
      )}
    </AppShell>
  );
}

function Avatar({ p, url, size, ring }: { p: RankedPerson; url?: string; size: number; ring?: string }) {
  const label = (p.nickname || p.name).trim().charAt(0) || "?";
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#e8f0fe] font-bold text-brand" style={{ width: size, height: size, fontSize: size * 0.4, boxShadow: ring ? `0 0 0 3px ${ring}` : undefined }} aria-hidden="true">
      {url ? <FramedPhoto src={url} /> : label}
    </span>
  );
}

function Row({ p, total, skills, wh, url }: { p: RankedPerson; total: number; skills: string[]; wh: string; url?: string }) {
  const band = bandOf(p.count, total);
  const c = BAND_COLOR[band];
  const medal = p.rank <= 3 && p.count > 0 ? MEDAL[p.rank - 1] : null;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-bold tabular-nums" style={medal ? { background: medal, color: "#fff" } : { background: "#f1f3f7", color: "#16204a" }} aria-label={`อันดับ ${p.rank}`}>
        {p.rank}
      </span>
      <Avatar p={p} url={url} size={44} />
      <div className="min-w-0 flex-1 basis-40">
        <p className="truncate font-bold text-ink">{p.name}{p.nickname ? <span className="font-normal text-muted"> ({p.nickname})</span> : null}</p>
        <p className="text-[13px] text-muted">{p.code} · {wh}</p>
      </div>
      <div className="flex w-full items-center gap-2 sm:w-52">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#e3e7ef]">
          <div className="h-full rounded-full" style={{ width: `${p.pct}%`, background: c.bar }} />
        </div>
        <span className="shrink-0 rounded-lg px-2 py-0.5 text-[14px] font-bold tabular-nums" style={{ background: c.bg, color: c.text }}>{p.count}/{total}</span>
      </div>
      <div className="flex w-full flex-wrap gap-1.5">
        {skills.map((s) =>
          p.have.includes(s) ? (
            <span key={s} className="rounded-lg px-2 py-0.5 text-[12px] font-semibold text-white" style={{ background: skillStyle(s).color }}>{s}</span>
          ) : (
            <span key={s} className="rounded-lg px-2 py-0.5 text-[12px] text-muted ring-1 ring-dashed ring-line ring-inset" title="ยังไม่มีทักษะนี้">{s}</span>
          ),
        )}
      </div>
    </li>
  );
}
