"use client";

// ผู้ดูแลระบบสูงสุด: สลับดูทีละหน่วยงาน และดูในมุมมองของพนักงาน (อ่านอย่างเดียว)
import { useEffect, useState } from "react";
import { useApp } from "./AuthProvider";
import { Icon } from "./Icon";
import { Alert, Button, Empty, Field, Loading, Modal, inputCls } from "./ui";
import { errText, fetchAll, sb } from "@/lib/supabase";
import { ROLE_LABEL, fullName, type Profile } from "@/lib/types";
import { canViewAs } from "@/lib/view-scope";

/** ปุ่มเลือกหน่วยงาน (ในแถบเมนูจอคอม และหน้ารวมเมนูมือถือ) */
export function ViewSwitcher({ onDark, onPickPerson, onDone }: { onDark?: boolean; onPickPerson: () => void; onDone?: () => void }) {
  const { allUnits, viewUnit, viewAs, setViewUnit, canSwitchView } = useApp();
  if (!canSwitchView || viewAs) return null;
  const items = [{ id: null as string | null, name: "ทุกหน่วยงาน" }, ...allUnits.map((u) => ({ id: u.id as string | null, name: u.name }))];
  return (
    <section aria-label="เลือกหน่วยงานที่ดู" className={onDark ? "px-3 pb-2" : "rounded-2xl bg-white p-3 ring-1 ring-line"}>
      <p className={`mb-1.5 px-1 text-[13px] font-semibold ${onDark ? "text-white/70" : "text-muted"}`}>ดูข้อมูลของ</p>
      <div className={`grid grid-cols-3 gap-1 rounded-2xl p-1 ${onDark ? "bg-white/10" : "bg-paper"}`}>
        {items.map((i) => {
          const sel = (viewUnit?.id ?? null) === i.id;
          return (
            <button
              key={i.id ?? "all"}
              type="button"
              aria-pressed={sel}
              onClick={() => {
                setViewUnit(i.id);
                onDone?.();
              }}
              className={`min-h-11 rounded-xl px-1 py-1 text-[13px] leading-tight font-semibold ${
                sel ? (onDark ? "bg-white text-brand" : "bg-brand text-white") : onDark ? "text-white hover:bg-white/10" : "text-ink hover:bg-white"
              }`}
            >
              {i.name}
            </button>
          );
        })}
      </div>
      {viewUnit && !viewUnit.is_default && (
        <button
          type="button"
          onClick={onPickPerson}
          className={`mt-1.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-semibold ${onDark ? "bg-white/10 text-white hover:bg-white/20" : "bg-sky text-brand hover:bg-brand/10"}`}
        >
          <Icon name="user" size={18} /> ดูในมุมมองของพนักงาน
        </button>
      )}
    </section>
  );
}

/** แถบบอกว่ากำลังดูมุมมองไหน (อยู่ในแถบหัว เห็นตลอดเวลา) */
export function ViewBanner() {
  const { viewUnit, viewAs, setViewUnit, setViewAs } = useApp();
  if (!viewUnit) return null;
  const p = viewAs?.profile;
  return (
    <div className={`text-ink ${p ? "bg-[#ffd6de]" : "bg-warn"}`} role="status">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-1 sm:px-4">
        <p className="min-w-0 flex-1 text-[14px] leading-tight font-semibold">
          {p ? (
            <>
              มุมมองของ {fullName(p)} ({p.employee_code}) <span className="font-normal">· อ่านอย่างเดียว</span>
            </>
          ) : (
            <>
              กำลังดู: {viewUnit.name} <span className="font-normal">· แก้ไขมีผลจริง</span>
            </>
          )}
        </p>
        <button type="button" onClick={() => void (p ? setViewAs(null) : setViewUnit(null))} className="min-h-10 shrink-0 rounded-xl bg-white px-3 text-[14px] font-semibold text-brand ring-1 ring-line">
          {p ? "ออกจากมุมมอง" : "ดูทุกหน่วยงาน"}
        </button>
      </div>
    </div>
  );
}

/** เลือกพนักงานของหน่วยงานที่กำลังดู */
export function PickViewPerson({ onClose }: { onClose: () => void }) {
  const { viewUnit, warehouses, setViewAs, demo } = useApp();
  const [list, setList] = useState<Profile[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (demo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- โหมดดูดีไซน์
      setList(demo.PREVIEW_USERS);
      return;
    }
    const ids = warehouses.map((w) => w.id);
    let live = true;
    fetchAll<Profile>((f, t) => sb().from("profiles").select("*").in("warehouse_id", ids).eq("status", "active").order("employee_code").range(f, t)).then(
      (r) => live && setList(r),
      (e) => {
        if (!live) return;
        setList([]);
        setErr(errText(e));
      },
    );
    return () => {
      live = false;
    };
  }, [demo, warehouses]);

  const s = q.trim().toLowerCase();
  const shown = (list ?? []).filter((p) => canViewAs(p, viewUnit, warehouses) && `${p.employee_code} ${p.first_name_th} ${p.last_name_th ?? ""} ${p.nickname ?? ""}`.toLowerCase().includes(s));

  async function pick(p: Profile) {
    setBusy(true);
    setErr("");
    try {
      await setViewAs(p.id);
      onClose();
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }

  return (
    <Modal title="ดูในมุมมองของพนักงาน" onClose={onClose}>
      <p className="-mt-2 mb-3 text-[15px] text-muted">
        เห็นเมนูเหมือนพนักงานคนนั้น อ่านอย่างเดียว บันทึกแทนไม่ได้ · เป็นข้อมูลส่วนบุคคล (PDPA) เปิดดูเฉพาะเมื่อจำเป็นต้องแก้ปัญหา
      </p>
      <Field label="ค้นหา">
        <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ชื่อ / รหัสพนักงาน" />
      </Field>
      {err && (
        <div className="mt-3">
          <Alert tone="error">{err}</Alert>
        </div>
      )}
      {!list ? (
        <Loading />
      ) : !shown.length ? (
        <Empty>ไม่พบพนักงาน</Empty>
      ) : (
        <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto">
          {shown.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={busy} onClick={() => pick(p)} className="flex min-h-14 w-full items-center gap-3 px-1 py-2 text-left hover:bg-paper disabled:opacity-60">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {fullName(p)} {p.nickname && <span className="font-normal text-muted">({p.nickname})</span>}
                  </span>
                  <span className="block truncate text-[13px] text-muted">
                    {p.employee_code} · {p.position ?? "-"} · {ROLE_LABEL[p.role]}
                  </span>
                </span>
                <Icon name="next" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="secondary" className="mt-4 w-full" onClick={onClose}>ปิด</Button>
    </Modal>
  );
}
