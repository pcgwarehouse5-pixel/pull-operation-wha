"use client";

// HR กรอกวันหมดอายุเอกสาร MOU ทีละหลายคนด้วย Excel: ดาวน์โหลดแม่แบบ → กรอก → อัปโหลด → ตรวจ → บันทึก
// ไฟล์อ่านในเครื่องของผู้ใช้ ไม่ส่งขึ้นเซิร์ฟเวอร์ · บันทึกผ่าน save_mou_docs เดิม (ตรวจสิทธิ์และเก็บประวัติทุกคน)
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Badge, Button, Card, Field, Loading, inputCls } from "@/components/ui";
import { thaiDate } from "@/lib/format";
import { DOC_NAME, loadMouReport, saveMouDocs, type MouPerson } from "@/lib/mou-docs";
import { mouTemplate, parseMouTable, saveAll, type MouImport, type MouImportRow } from "@/lib/mou-import";
import { todayIso } from "@/lib/shifts";
import { errText } from "@/lib/supabase";
import { inScope } from "@/lib/view-scope";
import { readXlsx } from "@/lib/xlsx-read";
import { downloadXlsx } from "@/lib/xlsx-write";

const day = (ymd: string) => thaiDate(`${ymd}T12:00:00+07:00`);
const nameOf = (p: MouPerson) => [p.first_name_th, p.last_name_th].filter(Boolean).join(" ");
const num = (n: number) => n.toLocaleString("th-TH");

export default function MouImportPage() {
  const { hr, demo, scope, warehouses } = useApp();
  const [people, setPeople] = useState<MouPerson[] | null>(null);
  const [wh, setWh] = useState("");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<MouImport | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ ok: number; failed: { row: MouImportRow; error: string }[] } | null>(null);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const all = (await loadMouReport(demo)).filter((p) => inScope(scope, p.warehouse_id));
    setPeople(all);
    return all;
  }, [demo, scope]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดรายชื่อจาก Supabase ตอนเปิดหน้า
    if (hr) load().catch((e) => setErr(errText(e)));
  }, [hr, load]);

  const whCode = useCallback((id: string | null) => warehouses.find((w) => w.id === id)?.code ?? "-", [warehouses]);
  const whs = useMemo(() => warehouses.filter((w) => (people ?? []).some((p) => p.warehouse_id === w.id)), [people, warehouses]);
  const inWh = (people ?? []).filter((p) => !wh || p.warehouse_id === wh);
  const ready = (parsed?.rows ?? []).filter((r) => r.changes.length);
  const bad = (parsed?.rows ?? []).filter((r) => r.errors.length);
  const warned = (parsed?.rows ?? []).filter((r) => r.warnings.length);
  const cells = ready.reduce((n, r) => n + r.changes.length, 0);
  const saving = progress !== null;

  useEffect(() => {
    if (!saving) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [saving]);

  async function onFile(f: File | undefined) {
    if (!f) return;
    setErr("");
    setParsed(null);
    setResult(null);
    setFileName(f.name);
    try {
      if (!/\.xlsx$/i.test(f.name)) throw new Error("รองรับเฉพาะไฟล์ .xlsx (ไฟล์ .xls หรือ .csv ให้เปิดใน Excel แล้วบันทึกเป็น .xlsx ก่อน)");
      if (f.size > 5 * 1024 * 1024) throw new Error("ไฟล์ใหญ่เกิน 5 MB");
      const table = await readXlsx(await f.arrayBuffer());
      // เทียบกับวันล่าสุดในระบบเสมอ เผื่อมีคนแก้ระหว่างที่กรอกไฟล์
      const out = parseMouTable(table, await load(), todayIso());
      if (out.problem) throw new Error(out.problem);
      setParsed(out);
    } catch (e) {
      setErr(errText(e));
    }
    if (input.current) input.current.value = ""; // เลือกไฟล์เดิมที่แก้แล้วซ้ำได้
  }

  async function save(rows: MouImportRow[]) {
    setErr("");
    setProgress(0);
    const failed = await saveAll(rows, (r) => saveMouDocs(r.person!.user_id, Object.fromEntries(r.changes.map((c) => [c.type, c.to])), demo), setProgress);
    setResult({ ok: (result?.ok ?? 0) + rows.length - failed.length, failed: failed.map((x) => ({ row: x.item, error: errText(x.error) })) });
    setProgress(null);
    load().catch(() => {}); // ให้แม่แบบที่ดาวน์โหลดรอบต่อไปมีวันล่าสุด
  }

  return (
    <AppShell title="กรอกวันหมดอายุด้วย Excel" back="/mou-docs" minRole="supervisor" hrToo>
      {!hr ? (
        <Alert tone="error">หน้านี้สำหรับผู้ใช้สิทธิ์ HR เท่านั้น ให้ผู้ดูแลระบบสูงสุดตั้งบทบาทเป็น HR ที่เมนู ผู้ใช้และสิทธิ์</Alert>
      ) : !people && !err ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="mb-2 text-lg font-bold text-brand">1. ดาวน์โหลดแม่แบบ แล้วกรอกใน Excel</h2>
              <p className="mb-3 text-[15px] text-muted">
                รหัสและชื่อใส่ไว้ให้แล้ว กรอกเฉพาะวันที่ เป็น <b>วัน/เดือน/ปี</b> เช่น 05/03/2570 (ใช้ พ.ศ. หรือ ค.ศ. ก็ได้) · ช่องที่เว้นว่างจะไม่เปลี่ยนวันเดิม จึงทยอยกรอกได้
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-40 flex-1">
                  <Field label="คลัง">
                    <select className={inputCls} value={wh} onChange={(e) => setWh(e.target.value)}>
                      <option value="">ทุกคลัง</option>
                      {whs.map((w) => <option key={w.id} value={w.id}>{w.code} {w.name}</option>)}
                    </select>
                  </Field>
                </div>
                <Button variant="secondary" disabled={!inWh.length} onClick={() => downloadXlsx(`แม่แบบ-เอกสาร-MOU${wh ? `-${whCode(wh)}` : ""}-${todayIso()}.xlsx`, mouTemplate(inWh, whCode))}>
                  ดาวน์โหลดแม่แบบ {num(inWh.length)} คน
                </Button>
              </div>
            </Card>
            <Card>
              <h2 className="mb-2 text-lg font-bold text-brand">2. อัปโหลดไฟล์ที่กรอกแล้ว</h2>
              <p className="mb-3 text-[15px] text-muted">
                ใช้ไฟล์ของ HR เองก็ได้ ถ้ามีคอลัมน์ <b>รหัสพนักงาน</b> และหัวคอลัมน์ที่มีคำว่า Passport, VISA, Work permit หรือ 90 วัน · ยังไม่บันทึกจนกว่าจะกดยืนยันในข้อ 3
              </p>
              <Field label="ไฟล์ Excel (.xlsx)">
                <input ref={input} type="file" accept=".xlsx" disabled={saving} className={`${inputCls} py-2.5`} onChange={(e) => onFile(e.target.files?.[0])} />
              </Field>
            </Card>
          </div>

          {err && <div className="mt-4"><Alert tone="error">{err}</Alert></div>}

          {parsed && !result && (
            <Card className="mt-4">
              <h2 className="text-lg font-bold text-brand">3. ตรวจแล้วบันทึก</h2>
              <p className="mb-3 text-[14px] break-words text-muted">ไฟล์: {fileName}</p>
              <div className="mb-3 flex flex-wrap gap-2">
                <Badge tone="green">จะบันทึก {num(ready.length)} คน ({num(cells)} วันที่)</Badge>
                {bad.length > 0 && <Badge tone="red">ต้องแก้ {num(bad.length)} แถว</Badge>}
                {warned.length > 0 && <Badge tone="amber">ควรตรวจ {num(warned.length)} แถว</Badge>}
                {parsed.same > 0 && <Badge tone="slate">ตรงกับวันเดิม {num(parsed.same)} วันที่</Badge>}
                {parsed.blank > 0 && <Badge tone="slate">ยังไม่กรอก {num(parsed.blank)} คน</Badge>}
              </div>
              <p className="mb-3 text-[14px] text-muted">
                คอลัมน์ที่อ่าน: {parsed.columns.map((t) => DOC_NAME[t]).join(", ")}
                {parsed.unused.length > 0 && <> · ไม่ได้ใช้: {parsed.unused.join(", ")}</>}
              </p>

              {bad.length > 0 && (
                <div className="mb-3 rounded-2xl bg-[#fdecee] p-3.5">
                  <p className="mb-1.5 font-semibold text-[#8f1420]">ช่องเหล่านี้จะไม่ถูกบันทึก แก้ในไฟล์แล้วอัปโหลดใหม่ได้</p>
                  <ul className="max-h-72 space-y-2 overflow-y-auto text-[14.5px]">
                    {bad.map((r) => (
                      <li key={r.line}>
                        <b>{r.code || `แถวที่ ${r.line}`}</b> {r.person && nameOf(r.person)}
                        {r.errors.map((e) => <span key={e} className="block break-words text-[#8f1420]">{e}</span>)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {ready.length > 0 && (
                <ul className="max-h-[32rem] divide-y divide-line overflow-y-auto rounded-2xl ring-1 ring-line">
                  {/* แถวที่ควรตรวจขึ้นก่อน */}
                  {[...ready].sort((a, b) => Number(b.warnings.length > 0) - Number(a.warnings.length > 0)).map((r) => (
                    <li key={r.line} className="px-3.5 py-2.5 lg:flex lg:items-start lg:gap-4">
                      <p className="lg:w-72 lg:shrink-0">
                        <span className="font-semibold break-words">{nameOf(r.person!)}</span>
                        <span className="block text-[13.5px] text-muted">{r.person!.employee_code} · {whCode(r.person!.warehouse_id)}</span>
                      </p>
                      <div className="mt-1 min-w-0 flex-1 lg:mt-0">
                        <ul className="grid gap-x-4 gap-y-1 text-[14.5px] sm:grid-cols-2 xl:grid-cols-4">
                          {r.changes.map((c) => (
                            <li key={c.type}>
                              <span className="text-muted">{DOC_NAME[c.type]}</span> <b className="whitespace-nowrap">{day(c.to)}</b>
                              {c.from && <span className="block text-[13px] text-muted">เดิม {day(c.from)}</span>}
                            </li>
                          ))}
                        </ul>
                        {r.warnings.map((w) => <p key={w} className="mt-1 text-[13.5px] font-semibold break-words text-[#7a5410]">ตรวจ: {w}</p>)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {ready.length > 0 && (
                <p className="mt-3 text-[14px] text-muted">ตรวจว่าวันกับเดือนไม่สลับกันก่อนบันทึก · เมื่อบันทึกแล้ว พนักงานที่เอกสารใกล้หมดอายุจะเห็นหน้าต่างเตือนตั้งแต่เปิดแอปครั้งถัดไป</p>
              )}
              <Button size="lg" className="mt-3 w-full" disabled={saving || !ready.length} onClick={() => save(ready)}>
                {saving ? `กำลังบันทึก ${num(progress)} / ${num(ready.length)} คน อย่าปิดหน้านี้` : ready.length ? `บันทึก ${num(ready.length)} คน` : "ไม่มีวันที่ใหม่ให้บันทึก"}
              </Button>
            </Card>
          )}

          {result && (
            <Card className="mt-4">
              <h2 className="mb-2 text-lg font-bold text-brand">ผลการบันทึก</h2>
              {result.ok > 0 && <Alert tone="success">บันทึกแล้ว {num(result.ok)} คน</Alert>}
              {result.failed.length > 0 && (
                <div className="mt-3 space-y-3">
                  <Alert tone="error">ไม่สำเร็จ {num(result.failed.length)} คน คนที่บันทึกแล้วไม่ต้องทำซ้ำ</Alert>
                  <ul className="max-h-60 space-y-1 overflow-y-auto text-[14.5px]">
                    {result.failed.map(({ row, error }) => <li key={row.line}><b>{row.code}</b> {nameOf(row.person!)}: {error}</li>)}
                  </ul>
                  <Button disabled={saving} onClick={() => save(result.failed.map((f) => f.row))}>
                    {saving ? `กำลังบันทึก ${num(progress)} / ${num(result.failed.length)} คน` : "ลองบันทึกคนที่เหลืออีกครั้ง"}
                  </Button>
                </div>
              )}
              {bad.length > 0 && <p className="mt-3 text-[15px]">ยังมี {num(bad.length)} แถวที่ต้องแก้ในไฟล์ แก้แล้วอัปโหลดไฟล์เดิมซ้ำได้ วันที่บันทึกแล้วจะไม่ถูกบันทึกซ้ำ</p>}
              <Link href="/mou-docs" className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-brand px-5 font-semibold text-white">กลับไปหน้าเอกสาร MOU</Link>
            </Card>
          )}
        </>
      )}
    </AppShell>
  );
}
