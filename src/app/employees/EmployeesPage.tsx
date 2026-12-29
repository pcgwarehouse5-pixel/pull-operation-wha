"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Badge, Button, Card, Empty, Loading, inputCls } from "@/components/ui";
import { PageHelper } from "@/components/Puinun";
import { Icon } from "@/components/Icon";
import { errText, fetchAll, sb } from "@/lib/supabase";
import { downloadCsv } from "@/lib/csv";
import { labelOf, useOptions } from "@/lib/useOptions";
import { fullName, isGlobal, isManager, type Employee } from "@/lib/types";
import { MISSING_KEYS, MISSING_LABEL, missingFields, type MissingKey } from "@/lib/employee-check";
import { ResignDialog } from "@/components/ResignDialog";
import { thaiDate } from "@/lib/format";
import { inScope } from "@/lib/view-scope";
import { usePhotoUrls } from "@/lib/photos";
import { FramedPhoto } from "@/components/FramedPhoto";
import { DOC_NAME, docTone, leftText, loadMouReport, type MouDoc } from "@/lib/mou-docs";

const PAGE = 100;

function countSkills(list: { user_id: string }[]) {
  const out: Record<string, number> = {};
  for (const s of list) out[s.user_id] = (out[s.user_id] ?? 0) + 1;
  return out;
}

export default function EmployeesPage() {
  const { profile: me, warehouses, myWarehouseIds, scope, demo, modules, hr } = useApp();
  const [mouDocs, setMouDocs] = useState<Map<string, MouDoc[]>>(new Map());
  const hasMou = modules.includes("pull"); // หน้าร้านไม่มีพนักงาน MOU
  const [rows, setRows] = useState<Employee[] | null>(null);
  const [skillCount, setSkillCount] = useState<Record<string, number>>({});
  const [gap, setGap] = useState<MissingKey | "any" | "">("");
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [wh, setWh] = useState("");
  const [pos, setPos] = useState("");
  const [type, setType] = useState("");
  // ค่าเริ่มต้น: ทุกสถานะ · คนลาออกรวมกันอยู่ท้ายรายการ
  const [status, setStatus] = useState<"active" | "resigned" | "">("");
  const [resignOf, setResignOf] = useState<Employee | null>(null);
  const [msg, setMsg] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const opts = useOptions(["employment_type"]);
  const canEdit = isManager(me.role);
  const editable = (r: Employee) => canEdit && (isGlobal(me.role) || (!!r.warehouse_id && myWarehouseIds.includes(r.warehouse_id))); // หัวหน้าที่ช่วยงาน HR เห็นคลังอื่นด้วย แต่แก้ไม่ได้
  const visibleWh = isGlobal(me.role) || hr ? warehouses : warehouses.filter((w) => myWarehouseIds.includes(w.id));

  const load = useCallback(async () => {
    if (demo) {
      setRows(demo.previewEmployees().filter((r) => inScope(scope, r.warehouse_id)));
      setSkillCount(countSkills(demo.PREVIEW_EMPLOYEE_SKILLS));
      return;
    }
    try {
      const [p, s] = await Promise.all([
        fetchAll<Employee>((from, to) => sb().from("profiles").select("*").order("employee_code").range(from, to)),
        fetchAll<{ user_id: string; skill_id: string }>((from, to) => sb().from("employee_skills").select("user_id,skill_id").order("user_id").order("skill_id").range(from, to)),
      ]);
      setRows(p.filter((r) => inScope(scope, r.warehouse_id)));
      setSkillCount(countSkills(s));
    } catch (e) {
      setErr(errText(e));
    }
  }, [demo, scope]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปิดหน้า
    load();
  }, [load]);

  // เอกสาร MOU ที่ถึงช่วงเตือน (โหลดแยก ผิดพลาดแล้วรายชื่อยังใช้ได้)
  useEffect(() => {
    if (!hasMou) return;
    let live = true;
    loadMouReport(demo).then((list) => live && setMouDocs(new Map(list.map((p) => [p.user_id, p.docs.filter((d) => d.due)])))).catch(() => {});
    return () => {
      live = false;
    };
  }, [demo, hasMou]);

  const whCode = (id: string | null) => warehouses.find((w) => w.id === id)?.code ?? "-";
  const positions = useMemo(() => [...new Set((rows ?? []).map((r) => r.position).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "th")), [rows]);

  const gaps = useMemo(() => new Map((rows ?? []).map((r) => [r.id, missingFields(r, skillCount[r.id] ?? 0)])), [rows, skillCount]);

  const shown = (rows ?? []).filter((r) => {
    const s = q.trim().toLowerCase();
    if (s && !`${r.employee_code} ${r.first_name_th} ${r.last_name_th ?? ""} ${r.nickname ?? ""}`.toLowerCase().includes(s)) return false;
    if (wh && r.warehouse_id !== wh) return false;
    if (pos && r.position !== pos) return false;
    if (type && r.employment_type !== type) return false;
    if (status && r.status !== status) return false;
    const g = gaps.get(r.id) ?? [];
    if (gap === "any" && g.length === 0) return false;
    if (gap && gap !== "any" && !g.includes(gap)) return false;
    return true;
  }).sort((a, b) =>
    // ทำงานอยู่ก่อน (ตามรหัส) · ลาออกท้ายสุด (ลาออกล่าสุดก่อน)
    a.status === b.status
      ? a.status === "resigned"
        ? (b.resigned_date ?? "").localeCompare(a.resigned_date ?? "") || a.employee_code.localeCompare(b.employee_code)
        : a.employee_code.localeCompare(b.employee_code)
      : a.status === "active" ? -1 : 1,
  );
  // รูปพนักงาน: ขอลิงก์เฉพาะคนที่มีรูปและแสดงอยู่ในหน้านี้ · คนที่ผู้ใช้ไม่มีสิทธิ์ดูรูป = ตัวอักษรแรกของชื่อเหมือนเดิม
  const photoIds = shown.slice(0, limit).filter((r) => r.avatar_url).map((r) => r.id);
  const photos = usePhotoUrls(photoIds);
  const resignedShown = shown.filter((r) => r.status !== "active").length;
  const firstResigned = shown.findIndex((r) => r.status !== "active");

  const activeShown = shown.filter((r) => r.status === "active");
  const incompleteActive = (rows ?? []).filter((r) => r.status === "active" && (gaps.get(r.id)?.length ?? 0) > 0 && (!wh || r.warehouse_id === wh)).length;
  const byType = Object.entries(
    activeShown.reduce<Record<string, number>>((a, r) => ((a[r.employment_type ?? ""] = (a[r.employment_type ?? ""] ?? 0) + 1), a), {}),
  ).sort((a, b) => b[1] - a[1]);

  function exportCsv() {
    const header = ["รหัสพนักงาน", "คำนำหน้า", "ชื่อ", "นามสกุล", "ชื่อเล่น", "ตำแหน่ง", "ประเภทพนักงาน", "แผนก", "บริษัทรับเหมา", "รหัสเงินเดือน", "คลัง", "สถานะ", "วันที่ลาออก", "จำนวนทักษะ", "ข้อมูลที่ยังขาด"];
    const body = shown.map((r) => [
      r.employee_code,
      r.title,
      r.first_name_th,
      r.last_name_th,
      r.nickname,
      r.position,
      labelOf(opts.employment_type, r.employment_type),
      r.department,
      r.subcontractor_company,
      r.salary_code,
      whCode(r.warehouse_id),
      r.status === "active" ? "ทำงานอยู่" : "ลาออก",
      r.resigned_date,
      String(skillCount[r.id] ?? 0),
      (gaps.get(r.id) ?? []).map((k) => MISSING_LABEL[k]).join(", "),
    ]);
    downloadCsv(`พนักงาน-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...body]);
  }

  return (
    <AppShell title="ทะเบียนพนักงาน" wide minRole="supervisor" hrToo>
      <PageHelper pose="team"
        title="ทะเบียนพนักงาน"
        action={
          canEdit && (
            <div className="flex flex-wrap gap-2">
              <Link href="/employees/new" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-2">
                <Icon name="plus" size={20} /> เพิ่มพนักงาน
              </Link>
              <Link href="/employees/import" className="inline-flex min-h-12 items-center rounded-xl bg-white px-5 font-semibold text-brand ring-1 ring-inset ring-line hover:bg-[#f6f8fc]">
                นำเข้า Excel
              </Link>
            </div>
          )
        }
      >
        {canEdit ? "เพิ่ม แก้ไข ทักษะ และลาออก/คืนสภาพ" : hr ? "ดูข้อมูลพนักงานทุกคลัง (ดูอย่างเดียว ถ้าต้องแก้ให้แจ้งแอดมินคลัง)" : "ดูรายชื่อพนักงานในคลังที่คุณดูแล"}
      </PageHelper>

      {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
      {msg && <div className="mb-3"><Alert tone="success">{msg}</Alert></div>}
      {resignOf && (
        <ResignDialog
          emp={resignOf}
          demo={!!demo}
          onClose={() => setResignOf(null)}
          onDone={async () => {
            setMsg(`บันทึกลาออก ${fullName(resignOf)} แล้ว · ล็อกอินไม่ได้แล้ว ประวัติยังอยู่ครบ · ย้ายไปอยู่ท้ายรายการ`);
            await load();
          }}
        />
      )}

      <Card className="mb-3">
        <label className="relative block">
          <span className="sr-only">ค้นหา</span>
          <Icon name="search" size={20} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
          <input className={`${inputCls} pl-10`} placeholder="ค้นหารหัส ชื่อ หรือชื่อเล่น" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <select className={inputCls} value={wh} onChange={(e) => setWh(e.target.value)} aria-label="คลัง">
            <option value="">ทุกคลัง</option>
            {visibleWh.map((w) => (
              <option key={w.id} value={w.id}>{w.code}</option>
            ))}
          </select>
          <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="สถานะ">
            <option value="">ทุกสถานะ (ลาออกอยู่ท้าย)</option>
            <option value="active">ทำงานอยู่</option>
            <option value="resigned">ลาออก</option>
          </select>
          <select className={inputCls} value={pos} onChange={(e) => setPos(e.target.value)} aria-label="ตำแหน่ง">
            <option value="">ทุกตำแหน่ง</option>
            {positions.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)} aria-label="ประเภทพนักงาน">
            <option value="">ทุกประเภท</option>
            {(opts.employment_type ?? []).map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <select className={`${inputCls} col-span-2 lg:col-span-1`} value={gap} onChange={(e) => { setGap(e.target.value as typeof gap); setLimit(PAGE); }} aria-label="ความครบของข้อมูล">
            <option value="">ข้อมูลทั้งหมด</option>
            <option value="any">ข้อมูลไม่ครบ (ทุกช่อง)</option>
            {MISSING_KEYS.map((k) => (
              <option key={k} value={k}>ไม่มี{MISSING_LABEL[k]}</option>
            ))}
          </select>
        </div>
      </Card>

      {!rows ? (
        <Loading />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-xl bg-brand px-3 py-1.5 text-[15px] font-semibold text-white">ทำงานอยู่ {activeShown.length.toLocaleString("th-TH")} คน</span>
            {resignedShown > 0 && <span className="rounded-xl bg-[#fde8e8] px-3 py-1.5 text-[14px] font-semibold text-bad">ลาออก {resignedShown.toLocaleString("th-TH")} คน</span>}
            {byType.map(([t, n]) => (
              <span key={t} className="rounded-xl bg-white px-3 py-1.5 text-[14px] ring-1 ring-line">
                {t ? labelOf(opts.employment_type, t) : "ไม่ระบุประเภท"} {n}
              </span>
            ))}
            {incompleteActive > 0 && gap !== "any" && (
              <button type="button" onClick={() => { setGap("any"); setStatus("active"); setLimit(PAGE); }} className="min-h-9 rounded-xl bg-[#fff6d6] px-3 text-[14px] font-semibold text-[#8a6500] ring-1 ring-warn/60 hover:bg-[#ffefb3]">
                ⚠ ข้อมูลไม่ครบ {incompleteActive.toLocaleString("th-TH")} คน · ดูรายชื่อ
              </button>
            )}
            {gap && (
              <button type="button" onClick={() => setGap("")} className="min-h-9 rounded-xl bg-white px-3 text-[14px] font-semibold text-brand ring-1 ring-line">
                ล้างตัวกรองข้อมูลไม่ครบ ✕
              </button>
            )}
            {mouDocs.size > 0 && (
              <Link href="/mou-docs" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-[14px] font-semibold text-brand ring-1 ring-line hover:ring-brand/40">
                <Icon name="clipboard" size={17} /> เอกสาร MOU ใกล้หมดอายุ {[...mouDocs.values()].filter((d) => d.length).length.toLocaleString("th-TH")} คน
              </Link>
            )}
            {canEdit && shown.length > 0 && (
              <Button size="sm" variant="ghost" className="ml-auto" onClick={exportCsv}>ส่งออก CSV ({shown.length})</Button>
            )}
          </div>

          {shown.length === 0 ? (
            <Empty>ไม่พบพนักงานตามเงื่อนไข</Empty>
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 lg:grid-cols-2 2xl:grid-cols-3">
              {shown.slice(0, limit).flatMap((r, i) => [
                ...(i === firstResigned && firstResigned > 0
                  ? [
                      <li key="resigned-head" className="mt-3 lg:col-span-2">
                        <p className="border-t border-line pt-3 text-[15px] font-bold text-bad">พนักงานที่ลาออกแล้ว ({resignedShown.toLocaleString("th-TH")} คน) · ไม่แสดงในตารางกะ</p>
                      </li>,
                    ]
                  : []),
                <li key={r.id} className="flex items-stretch gap-2">
                  <Link href={`/employees/${r.id}`} className={`flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-3.5 ring-1 ring-line hover:ring-brand/40 ${r.status === "active" ? "bg-white" : "bg-[#f6f7fa] opacity-80"}`}>
                    {photos.get(r.id) ? (
                      <span className="block shrink-0 rounded-full bg-gradient-to-b from-[#dfe6f1] to-[#8d9cb8] p-[3px] shadow-[0_2px_6px_rgba(17,28,65,0.25)]" aria-hidden="true">
                        <span className="block rounded-full bg-[#1b2a5c] p-[2px]">
                          <span className="block h-14 w-14 overflow-hidden rounded-full bg-white">
                            <FramedPhoto src={photos.get(r.id)!} />
                          </span>
                        </span>
                      </span>
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eaf0fb] text-[15px] font-bold text-brand" aria-hidden="true">
                        {r.first_name_th.slice(0, 1)}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {fullName(r)} {r.nickname && <span className="font-normal text-muted">({r.nickname})</span>}
                      </span>
                      <span className="block truncate text-[14px] text-muted">
                        {r.employee_code} · {r.position ?? "ไม่ระบุตำแหน่ง"} · {labelOf(opts.employment_type, r.employment_type)}
                      </span>
                      {(gaps.get(r.id)?.length ?? 0) > 0 && (
                        <span className="mt-0.5 block truncate text-[13px] font-semibold text-[#8a6500]">
                          ยังไม่กรอก: {gaps.get(r.id)!.map((k) => MISSING_LABEL[k]).join(", ")}
                        </span>
                      )}
                      {r.status === "active" && (mouDocs.get(r.id)?.length ?? 0) > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {mouDocs.get(r.id)!.map((d) => <Badge key={d.type} tone={docTone(d)}>{DOC_NAME[d.type]} {leftText(d.left)}</Badge>)}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <Badge tone="blue">{whCode(r.warehouse_id)}</Badge>
                      {r.status !== "active" && <Badge tone="red">ลาออก{r.resigned_date ? ` ${thaiDate(r.resigned_date)}` : ""}</Badge>}
                    </span>
                  </Link>
                  {editable(r) && r.status === "active" && (
                    <button
                      type="button"
                      onClick={() => setResignOf(r)}
                      className="shrink-0 rounded-2xl bg-white px-3 text-[14px] font-semibold text-bad ring-1 ring-line hover:bg-[#fff5f5]"
                      aria-label={`บันทึกลาออก ${fullName(r)}`}
                    >
                      ลาออก
                    </button>
                  )}
                </li>,
              ])}
            </ul>
          )}
          {shown.length > limit && (
            <div className="mt-4 text-center">
              <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>แสดงเพิ่ม ({(shown.length - limit).toLocaleString("th-TH")} คน)</Button>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
