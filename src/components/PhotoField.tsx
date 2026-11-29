"use client";

// ช่องรูปพนักงาน: ตัวเองใส่ได้ (หน้าข้อมูลของฉัน) · แอดมินคลังใส่ให้ได้ (หน้าข้อมูลพนักงาน)
// รูปใช้แสดงแทนไอคอนการ์ตูนในผังตำแหน่งงาน · เห็นเฉพาะเจ้าของ แอดมินคลัง และหัวหน้างานขึ้นไป
import { useRef, useState } from "react";
import { Alert, Button } from "./ui";
import { removePhoto, savePhoto, usePhotoUrls } from "@/lib/photos";

export function PhotoField({
  userId,
  path,
  name,
  self,
  readOnly,
  demo,
  onChange,
}: {
  userId: string;
  path: string | null;
  name: string;
  /** เจ้าของรูปทำเอง (ไม่ต้องติ๊กยืนยันความยินยอม) */
  self: boolean;
  readOnly?: boolean;
  demo?: boolean;
  onChange: (path: string | null) => void;
}) {
  const urls = usePhotoUrls(path ? [userId] : []);
  const url = path ? urls.get(userId) : undefined;
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const shown = preview ?? url;

  async function pick(f?: File) {
    if (!f) return;
    setErr("");
    if (!self && !consent) return setErr("ติ๊กยืนยันว่าพนักงานยินยอมให้ใช้รูปก่อน");
    if (demo) return setErr("โหมดตัวอย่าง: ไม่ได้บันทึกรูป");
    setBusy(true);
    try {
      const p = await savePhoto(userId, f, path);
      setPreview(URL.createObjectURL(f));
      onChange(p);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  async function clear() {
    setErr("");
    if (demo) return;
    setBusy(true);
    try {
      await removePhoto(userId, path);
      setPreview(null);
      onChange(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl bg-paper p-3 ring-1 ring-line">
      <div className="flex items-center gap-3">
        <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-2xl font-bold text-brand ring-2 ring-line">
          {/* eslint-disable-next-line @next/next/no-img-element -- ลิงก์ชั่วคราวจากที่เก็บแบบปิด */}
          {shown ? <img src={shown} alt={`รูปของ ${name}`} className="h-full w-full object-cover" /> : name.slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">รูปพนักงาน</p>
          <p className="text-[13px] leading-snug text-muted">แสดงแทนไอคอนการ์ตูนในผังตำแหน่งงาน · เห็นเฉพาะ{self ? "คุณ" : "เจ้าของรูป"} แอดมินคลัง และหัวหน้างาน · ใช้รูปหน้าตรงเห็นหน้าชัด</p>
        </div>
      </div>
      {!readOnly && (
        <div className="mt-3 space-y-2">
          {!self && (
            <label className="flex min-h-11 items-start gap-2 text-[14px]">
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-brand" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              พนักงานยินยอมให้ใช้รูปนี้ในแอป (ข้อมูลส่วนบุคคลตาม PDPA)
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
            <Button size="sm" onClick={() => file.current?.click()} disabled={busy || (!self && !consent)}>
              {busy ? "กำลังบันทึก..." : path ? "เปลี่ยนรูป" : "เพิ่มรูป"}
            </Button>
            {path && (
              <Button size="sm" variant="secondary" onClick={clear} disabled={busy}>ลบรูป</Button>
            )}
          </div>
        </div>
      )}
      {err && <div className="mt-2"><Alert tone="error">{err}</Alert></div>}
    </div>
  );
}
