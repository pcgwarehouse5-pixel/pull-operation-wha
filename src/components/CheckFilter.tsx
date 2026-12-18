"use client";

// ปุ่มตัวกรองแบบติ๊กหลายค่า คล้ายตัวกรองของ Excel: (เลือกทั้งหมด) + รายการให้ติ๊ก · มีผลทันทีที่ติ๊ก
import { useEffect, useId, useRef, useState } from "react";
import { allState, isChecked, isFiltering, selLabel, toggleAll, toggleOne, type CheckSel } from "@/lib/check-filter";

export function CheckFilter({
  label,
  options,
  value,
  onChange,
  allText,
  unit,
}: {
  label: string;
  options: readonly string[];
  value: CheckSel;
  onChange: (v: CheckSel) => void;
  allText: string;
  unit: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [shift, setShift] = useState(0); // เลื่อนแผงไปทางซ้ายถ้าล้นขอบจอ (มือถือ)
  const box = useRef<HTMLDivElement>(null);
  const allBox = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const state = allState(value, options);
  const active = isFiltering(value, options);

  useEffect(() => {
    if (allBox.current) allBox.current.indeterminate = state === "some";
  }, [state, open]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const t = q.trim().toLowerCase();
  const list = t ? options.filter((o) => o.toLowerCase().includes(t)) : options;
  const row = "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-[15px] hover:bg-brand/5";
  const tick = "size-5 shrink-0 accent-brand";

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const w = Math.min(288, window.innerWidth - 32);
          setShift(Math.min(0, window.innerWidth - 16 - (r.left + w)));
          setOpen(!open);
        }}
        className={`inline-flex min-h-11 max-w-[14rem] items-center gap-2 rounded-[14px] border-2 bg-white px-3.5 text-base ${active ? "border-brand font-semibold text-brand" : "border-line text-ink"}`}
      >
        <span className="truncate">{selLabel(value, options, allText, unit)}</span>
        {active && <span className="rounded-full bg-brand px-1.5 text-[12px] leading-5 text-white" aria-hidden="true">กรอง</span>}
        <span aria-hidden="true" className="text-muted">▾</span>
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={label}
          style={{ left: shift }}
          className="absolute z-40 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white p-2 shadow-[0_8px_30px_rgba(17,28,65,0.18)] ring-1 ring-line"
        >
          {options.length > 8 && (
            <input
              className="mb-1 min-h-10 w-full rounded-lg border-2 border-line px-2.5 text-[15px] focus:border-brand focus:outline-none"
              placeholder="ค้นหา"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label={`ค้นหา${label}`}
            />
          )}
          <label className={`${row} border-b border-line font-semibold`}>
            <input ref={allBox} type="checkbox" className={tick} checked={state === "all"} onChange={() => onChange(toggleAll(value, options))} />
            (เลือกทั้งหมด)
          </label>
          <div className="max-h-72 overflow-y-auto py-1">
            {list.map((o) => (
              <label key={o} className={row}>
                <input type="checkbox" className={tick} checked={isChecked(value, o)} onChange={() => onChange(toggleOne(value, o, options))} />
                <span className="truncate">{o}</span>
              </label>
            ))}
            {!list.length && <p className="px-2 py-3 text-[14px] text-muted">ไม่พบ</p>}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-line pt-2">
            <span className="text-[12px] text-muted">{state === "none" ? `ไม่ติ๊กเลย = แสดง${allText}` : ""}</span>
            <button type="button" className="min-h-10 rounded-lg bg-brand px-4 text-[15px] font-semibold text-white" onClick={() => setOpen(false)}>
              เสร็จ
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
