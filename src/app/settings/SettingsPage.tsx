"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AuthProvider";
import { Alert, Badge, Button, Card, Empty, Field, Loading, Modal, inputCls } from "@/components/ui";
import { PageHelper } from "@/components/Puinun";
import { Icon } from "@/components/Icon";
import { SkillsManager } from "@/components/SkillsManager";
import { HolidaysManager } from "@/components/HolidaysManager";
import { RulesManager } from "@/components/RulesManager";
import { errText, fetchAll, sb } from "@/lib/supabase";
import { invalidateOptions } from "@/lib/useOptions";
import type { DropdownOption } from "@/lib/types";

// หมวดที่แก้ได้ในหน้านี้ (ผังองค์กรและการตั้งค่าช่องข้อมูลจะมีหน้าของตัวเองในโมดูลถัดไป)
const CATEGORIES: { key: string; label: string; hint: string }[] = [
  { key: "position", label: "ตำแหน่ง", hint: "ตำแหน่งงานที่เลือกได้ในข้อมูลพนักงาน" },
  { key: "__skills", label: "ทักษะ", hint: "ทักษะแยกตามตำแหน่ง ใช้ติ๊กในข้อมูลพนักงาน และใช้จัดกำลังคน" },
  { key: "employment_type", label: "ประเภทพนักงาน", hint: "เช่น พนักงานรายเดือน คนงานรายวัน MOU" },
  { key: "shift_type", label: "รหัสกะ", hint: "รหัสกะพร้อมเวลาเริ่ม-เลิก และสีในตารางกะ (รหัสที่ไม่มีเวลา เช่น OFF HOL นับเป็นวันหยุด)" },
  { key: "__holidays", label: "วันหยุดนักขัตฤกษ์", hint: "ปฏิทินวันหยุดของบริษัท ใช้เติม HOL ในตารางกะ" },
  { key: "__rules", label: "กฎและอัตรา", hint: "ลงเวลา ลา OT เบี้ยขยัน ค่าเดินทาง แจ้งเตือน (ทุกค่ามีวันที่เริ่มใช้)" },
  { key: "leave_type", label: "ประเภทการลา", hint: "ใช้ในใบลา" },
  { key: "ot_reason", label: "เหตุผล OT", hint: "ตัวเลือกเหตุผลตอนขอ OT" },
  { key: "pull_unit", label: "หน่วยนับปริมาณงาน", hint: "หน่วยของยอดงานและ Productivity ใน Pull Operation (ค่าในระบบ เช่น pallet ห้ามแก้หลังใช้งาน)" },
  { key: "pull_cancel_reason", label: "เหตุผลยกเลิกจอง (Pull)", hint: "ตัวเลือกตอนยกเลิกการจองคนในหน้าดึงคน" },
  { key: "pull_break_time", label: "เวลาพัก (Pull)", hint: "เวลาพักรอบแรกที่เลือกได้ในหน้าผังตำแหน่งพนักงาน (รหัส = เวลา HH:MM เช่น 12:00) แยกผลัดเช้า/ดึก พร้อมเวลาพักรอบ 2 ที่คู่กัน" },
  { key: "pull_duty", label: "งานพิเศษ (Pull)", hint: "งานพิเศษที่หัวหน้ามอบหมายในหน้าผังตำแหน่ง เช่น เปลี่ยน CT 4งา (ชื่อที่ตั้ง = ป้ายที่ขึ้นใต้ชื่อพนักงาน)" },
  { key: "mistake_cause", label: "สาเหตุทำงานผิดพลาด", hint: "ชื่อภาษาไทยมาจากแอป Warehouse Ops เอง ใส่คำแปลภาษาพม่าที่นี่ เพื่อให้พนักงานพม่าอ่านได้" },
  { key: "kpi_category", label: "หัวข้อ KPI", hint: "หัวข้อประเมินรายเดือน" },
  { key: "subcontractor_company", label: "บริษัทรับเหมา", hint: "บริษัทต้นสังกัดของแรงงานรับเหมา" },
];

type Form = { id?: string; value: string; label: string; sort_order: string; is_active: boolean; start_time: string; end_time: string; bg: string; extra: Record<string, unknown> };

export default function SettingsPage() {
  const { preview, demo, allUnits } = useApp();
  const [cat, setCat] = useState(CATEGORIES[0].key);
  const [rows, setRows] = useState<DropdownOption[] | null>(null);
  const [err, setErr] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const meta = CATEGORIES.find((c) => c.key === cat)!;
  const isShift = cat === "shift_type";
  const isSkills = cat === "__skills";
  const isHolidays = cat === "__holidays";
  const isRules = cat === "__rules";

  const load = useCallback(async () => {
    setRows(null);
    if (cat.startsWith("__")) return;
    if (demo) {
      setRows([...demo.PREVIEW_OPTIONS, ...demo.PREVIEW_EXTRA_OPTIONS].filter((o) => o.category === cat));
      return;
    }
    try {
      setRows(await fetchAll<DropdownOption>((from, to) => sb().from("dropdown_options").select("*").eq("category", cat).order("sort_order").order("label").range(from, to)));
    } catch (e) {
      setErr(errText(e));
    }
  }, [cat, demo]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลจาก Supabase ตอนเปลี่ยนหมวด
    load();
  }, [load]);

  const openNew = () =>
    setForm({ value: "", label: "", sort_order: String((rows?.length ?? 0) + 1), is_active: true, start_time: "", end_time: "", bg: "#3b82f6", extra: cat === "pull_break_time" ? { shift: "morning" } : {} });
  const openEdit = (o: DropdownOption) =>
    setForm({
      id: o.id,
      value: o.value,
      label: o.label,
      sort_order: String(o.sort_order),
      is_active: o.is_active,
      start_time: String(o.extra.start_time ?? ""),
      end_time: String(o.extra.end_time ?? ""),
      bg: String(o.extra.bg ?? "#3b82f6"),
      extra: o.extra,
    });

  return (
    <AppShell title="ตั้งค่าตัวเลือก" minRole="supervisor">
      <PageHelper pose="think"
        title="ตั้งค่าตัวเลือก"
        action={
          !isSkills && !isHolidays && !isRules && cat !== "mistake_cause" && (
            <Button onClick={openNew}>
              <Icon name="plus" size={20} /> เพิ่ม{meta.label}
            </Button>
          )
        }
      >
        รายการตัวเลือกที่ใช้ทั้งแอป (มีผลกับทุกคลัง)
      </PageHelper>

      <div className="-mx-3 mb-3 overflow-x-auto px-3">
        <div className="flex w-max gap-2" role="tablist" aria-label="หมวด">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              role="tab"
              aria-selected={cat === c.key}
              onClick={() => setCat(c.key)}
              className={`min-h-11 rounded-full px-4 text-[15px] font-semibold ${cat === c.key ? "bg-brand text-white" : "bg-white text-ink ring-1 ring-line"}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-3 px-1 text-[14px] text-muted">{meta.hint}</p>

      {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
      {isSkills ? (
        <SkillsManager />
      ) : isHolidays ? (
        <HolidaysManager />
      ) : isRules ? (
        <RulesManager />
      ) : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty>ยังไม่มีรายการในหมวดนี้</Empty>
      ) : (
        <ul className="grid gap-2 xl:grid-cols-2">
          {rows.map((o) => (
            <li key={o.id}>
              <Card className="!p-3.5">
                <div className="flex items-center gap-3">
                  {isShift && <span className="h-8 w-2 shrink-0 rounded-full" style={{ background: String(o.extra.bg ?? "#94a3b8") }} aria-hidden="true" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {o.label} {o.value !== o.label && <span className="font-normal text-muted">({o.value})</span>}
                    </p>
                    {isShift && o.extra.start_time ? (
                      <p className="text-[14px] text-muted">
                        เวลา {String(o.extra.start_time)} - {String(o.extra.end_time)}
                        {Array.isArray(o.extra.units) && o.extra.units.length > 0 && ` · เฉพาะ ${(o.extra.units as string[]).map((c) => allUnits.find((u) => u.code === c)?.name ?? c).join(", ")}`}
                      </p>
                    ) : null}
                    {(cat === "leave_type" || cat === "mistake_cause") && o.extra.my ? <p className="text-[14px] text-muted">พม่า: <span lang="my">{String(o.extra.my)}</span></p> : null}
                    {cat === "mistake_cause" && !o.extra.my && <p className="text-[14px] font-semibold text-bad">ยังไม่มีคำแปลภาษาพม่า</p>}
                    {cat === "pull_break_time" && (
                      <p className="text-[14px] text-muted">
                        {o.extra.shift === "night" ? "ผลัดดึก" : o.extra.shift === "morning" ? "ผลัดเช้า" : "ทุกผลัด"}
                        {o.extra.before ? ` · พักรวม ${String(o.extra.before)}${o.extra.before_end ? `–${String(o.extra.before_end)}` : ""}` : ""}
                        {o.extra.second ? ` · รอบ 2 พัก ${String(o.extra.second)}` : " · ไม่มีรอบ 2"}
                        {o.extra.second_note ? ` (${String(o.extra.second_note)})` : ""}
                      </p>
                    )}
                  </div>
                  {!o.is_active && <Badge tone="red">ปิดใช้งาน</Badge>}
                  <Button size="sm" variant="secondary" onClick={() => openEdit(o)}>แก้ไข</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {form && <OptionForm category={cat} categoryLabel={meta.label} isShift={isShift} initial={form} preview={preview} onClose={() => setForm(null)} onSaved={load} />}
    </AppShell>
  );
}

function OptionForm({ category, categoryLabel, isShift, initial, preview, onClose, onSaved }: { category: string; categoryLabel: string; isShift: boolean; initial: Form; preview: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: keyof Form, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  // เวลาพัก (Pull): ผลัด + เวลาพักรอบ 2 ที่คู่กับรอบแรก
  const isBreak = category === "pull_break_time";
  const brk = { shift: String(f.extra.shift ?? ""), second: String(f.extra.second ?? ""), note: String(f.extra.second_note ?? ""), before: String(f.extra.before ?? ""), beforeEnd: String(f.extra.before_end ?? "") };
  const setExtra = (k: string, v: string) => setF((x) => ({ ...x, extra: { ...x.extra, [k]: v || undefined } }));
  // รหัสกะเฉพาะหน่วยงาน (extra.units)
  const { allUnits } = useApp();
  const units = Array.isArray(f.extra.units) ? (f.extra.units as string[]) : [];
  const setUnits = (u: string[]) => setF((x) => ({ ...x, extra: { ...x.extra, units: u.length ? u : undefined } }));

  async function save() {
    if (!f.value.trim() || !f.label.trim()) return setErr("กรุณาใส่รหัสและชื่อที่แสดง");
    const sort = Number(f.sort_order);
    if (!Number.isInteger(sort)) return setErr("ลำดับต้องเป็นตัวเลข");
    if (isShift && (f.start_time || f.end_time) && (!TIME.test(f.start_time) || !TIME.test(f.end_time))) return setErr("เวลาต้องเป็นแบบ 08:00");
    if (isBreak && !TIME.test(f.value.trim())) return setErr("รหัสต้องเป็นเวลาพักรอบแรกแบบ 11:00");
    if (isBreak && brk.second && !TIME.test(brk.second)) return setErr("เวลาพักรอบ 2 ต้องเป็นแบบ 16:30");
    if (isBreak && ((brk.before && !TIME.test(brk.before)) || (brk.beforeEnd && !TIME.test(brk.beforeEnd)))) return setErr("เวลาพักรวมต้องเป็นแบบ 00:00");
    if (isBreak && brk.beforeEnd && !brk.before) return setErr("ใส่เวลาเริ่มพักรวมก่อน");
    const extra = isShift
      ? { ...f.extra, bg: f.bg, text: "#fff", ...(f.start_time ? { start_time: f.start_time, end_time: f.end_time } : { start_time: undefined, end_time: undefined }) }
      : f.extra;
    const row = { category, value: f.value.trim(), label: f.label.trim(), sort_order: sort, is_active: f.is_active, extra: JSON.parse(JSON.stringify(extra)) };
    setBusy(true);
    setErr("");
    try {
      if (!preview) {
        const { error } = f.id
          ? await sb().from("dropdown_options").update({ label: row.label, sort_order: row.sort_order, is_active: row.is_active, extra: row.extra }).eq("id", f.id)
          : await sb().from("dropdown_options").insert(row);
        if (error) throw error;
        invalidateOptions(); // หน้าอื่นจะเห็นค่าใหม่ทันที
        await onSaved();
      }
      onClose();
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }

  return (
    <Modal title={f.id ? `แก้ไข${categoryLabel}` : `เพิ่ม${categoryLabel}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="รหัส" hint={f.id ? "แก้ไม่ได้ เพราะข้อมูลเดิมอ้างถึง" : "ใช้เก็บในระบบ"}>
            <input className={inputCls} value={f.value} onChange={(e) => set("value", e.target.value)} disabled={!!f.id} maxLength={40} />
          </Field>
          <Field label="ชื่อที่แสดง">
            <input className={inputCls} value={f.label} onChange={(e) => set("label", e.target.value)} maxLength={80} />
          </Field>
        </div>
        {(category === "leave_type" || category === "mistake_cause") && (
          <Field label="ชื่อภาษาพม่า" hint={category === "leave_type" ? "แสดงในวงเล็บต่อท้ายในใบลา ว่าง = ไม่แสดง" : "ว่าง = พนักงานเห็นข้อความให้ถามหัวหน้า"}>
            <input className={inputCls} value={String(f.extra.my ?? "")} maxLength={category === "leave_type" ? 80 : 150} onChange={(e) => setExtra("my", e.target.value)} />
          </Field>
        )}
        {isShift && (
          <div className="grid grid-cols-3 gap-3">
            <Field label="เริ่ม">
              <input type="time" className={inputCls} value={f.start_time} onChange={(e) => set("start_time", e.target.value)} />
            </Field>
            <Field label="เลิก">
              <input type="time" className={inputCls} value={f.end_time} onChange={(e) => set("end_time", e.target.value)} />
            </Field>
            <Field label="สี">
              <input type="color" className={`${inputCls} p-1`} value={f.bg} onChange={(e) => set("bg", e.target.value)} />
            </Field>
          </div>
        )}
        {isShift && allUnits.length > 1 && (
          <fieldset className="rounded-xl bg-paper p-3">
            <legend className="px-1 text-[14px] font-semibold">ใช้กับหน่วยงาน</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {allUnits.map((u) => (
                <label key={u.id} className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" className="h-5 w-5" checked={units.includes(u.code)} onChange={() => setUnits(units.includes(u.code) ? units.filter((c) => c !== u.code) : [...units, u.code])} />
                  {u.name}
                </label>
              ))}
            </div>
            <p className="mt-1 text-[13px] text-muted">ไม่ติ๊กเลย = ใช้ได้ทุกหน่วยงาน · ติ๊กแล้วรหัสกะนี้จะให้เลือกเฉพาะคลังของหน่วยงานที่ติ๊ก</p>
          </fieldset>
        )}
        {isBreak && (
          <div className="space-y-3 rounded-xl bg-paper p-3">
            <Field label="ใช้กับผลัด">
              <select className={inputCls} value={brk.shift} onChange={(e) => setExtra("shift", e.target.value)}>
                <option value="morning">ผลัดเช้า</option>
                <option value="night">ผลัดดึก</option>
                <option value="">ทุกผลัด</option>
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="เวลาพักรอบ 2" hint="ว่าง = พักรอบเดียว">
                <input type="time" className={inputCls} value={brk.second} onChange={(e) => setExtra("second", e.target.value)} />
              </Field>
              <Field label="หมายเหตุรอบ 2" hint="เช่น ก่อนเริ่ม OT">
                <input className={inputCls} value={brk.note} maxLength={40} onChange={(e) => setExtra("second_note", e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="พักรวม เริ่ม" hint="ทุกคนพักพร้อมกัน ก่อนรอบหลัก · ว่าง = ไม่มี">
                <input type="time" className={inputCls} value={brk.before} onChange={(e) => setExtra("before", e.target.value)} />
              </Field>
              <Field label="พักรวม ถึง" hint="เช่น 00:30">
                <input type="time" className={inputCls} value={brk.beforeEnd} onChange={(e) => setExtra("before_end", e.target.value)} />
              </Field>
            </div>
            <p className="text-[13px] text-muted">หัวหน้าเลือกเวลาพักรอบหลักครั้งเดียว ระบบแสดงและแจ้งพนักงานพร้อมพักรวมและรอบ 2 (ถ้ามี)</p>
          </div>
        )}
        <Field label="ลำดับการแสดง">
          <input className={inputCls} value={f.sort_order} onChange={(e) => set("sort_order", e.target.value)} inputMode="numeric" />
        </Field>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="h-5 w-5" checked={f.is_active} onChange={(e) => set("is_active", e.target.checked)} />
          เปิดใช้งาน (ปิดแล้วจะไม่แสดงให้เลือก แต่ข้อมูลเก่ายังอยู่)
        </label>
        {err && <Alert tone="error">{err}</Alert>}
        <div className="flex gap-3 pt-1">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>ยกเลิก</Button>
          <Button className="flex-1" onClick={save} disabled={busy}>{busy ? "กำลังบันทึก..." : "บันทึก"}</Button>
        </div>
      </div>
    </Modal>
  );
}
