"use client";

// ช่องรูปพนักงาน: ตัวเองใส่ได้ (หน้าข้อมูลของฉัน) · แอดมินคลังใส่ให้ได้ (หน้าข้อมูลพนักงาน)
// รูปใช้แสดงแทนไอคอนการ์ตูนในผังตำแหน่งงาน · เห็นเฉพาะเจ้าของ แอดมินคลัง และหัวหน้างานขึ้นไป
// ปรับกรอบรูป (ซูมเข้าหาหน้า+ไหล่) ได้ · กรอบเก็บในชื่อไฟล์ ใช้กับทุกหน้าที่แสดงรูป
import { useRef, useState } from "react";
import { Alert, Button } from "./ui";
import { FramedPhoto } from "./FramedPhoto";
import { removePhoto, squarePhoto, uploadPhoto, usePhotoUrls } from "@/lib/photos";
import { START_FRAME, ZOOM_MAX, ZOOM_MIN, normFrame, photoFrame, type Frame } from "@/lib/photo-frame";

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
  const [ok, setOk] = useState("");
  const [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  /** กรอบที่กำลังปรับ (null = ไม่ได้เปิดตัวปรับ) */
  const [draft, setDraft] = useState<Frame | null>(null);
  const shown = preview ?? url;
  const frame = photoFrame(path);

  async function pick(f?: File) {
    if (!f) return;
    setErr("");
    setOk("");
    if (!self && !consent) return setErr("ติ๊กยืนยันว่าพนักงานยินยอมให้ใช้รูปก่อน");
    if (demo) return setErr("โหมดตัวอย่าง: ไม่ได้บันทึกรูป");
    setBusy(true);
    try {
      const { blob, ext } = await squarePhoto(f);
      const p = await uploadPhoto(userId, blob, ext, path, START_FRAME);
      setPreview(URL.createObjectURL(blob));
      onChange(p);
      setDraft(START_FRAME); // รูปใหม่: เปิดตัวปรับกรอบให้เลย
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  async function saveFrame() {
    if (!draft || !path || !shown) return;
    setErr("");
    if (demo) return setErr("โหมดตัวอย่าง: ไม่ได้บันทึกกรอบรูป");
    setBusy(true);
    try {
      // รูปเดิม เก็บซ้ำในชื่อใหม่ที่มีกรอบใหม่ (ไฟล์ชื่อเก่าถูกลบ → แสดงจากไฟล์ในเครื่องแทนลิงก์เดิม)
      const res = await fetch(shown);
      if (!res.ok) throw new Error("โหลดรูปเดิมไม่สำเร็จ ลองรีเฟรชหน้าแล้วทำใหม่");
      const blob = await res.blob();
      const p = await uploadPhoto(userId, blob, /\.jpe?g$/i.test(path) ? "jpg" : "webp", path, draft);
      if (!preview) setPreview(URL.createObjectURL(blob));
      onChange(p);
      setDraft(null);
      setOk("บันทึกกรอบรูปแล้ว · ผังตำแหน่งงานใช้กรอบนี้ทันที");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setErr("");
    setOk("");
    if (demo) return;
    setBusy(true);
    try {
      await removePhoto(userId, path);
      setPreview(null);
      setDraft(null);
      onChange(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const slider = (label: string, k: keyof Frame, min: number, max: number, step: number, left: string, right: string) =>
    draft && (
      <label className="block">
        <span className="flex items-baseline justify-between text-[14px] font-semibold text-ink">
          {label} <span className="text-[12px] font-normal text-muted">{left} ↔ {right}</span>
        </span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={draft[k]}
          onChange={(e) => setDraft(normFrame({ ...draft, [k]: Number(e.target.value) }))}
          className="mt-1 h-8 w-full accent-brand"
        />
      </label>
    );

  return (
    <div className="rounded-2xl bg-paper p-3 ring-1 ring-line">
      <div className="flex items-center gap-3">
        <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-2xl font-bold text-brand ring-2 ring-line">
          {shown ? <FramedPhoto src={shown} frame={draft ?? frame} alt={`รูปของ ${name}`} /> : name.slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">รูปพนักงาน</p>
          <p className="text-[13px] leading-snug text-muted">แสดงแทนไอคอนการ์ตูนในผังตำแหน่งงานและทะเบียนพนักงาน · เห็นเฉพาะ{self ? "คุณ" : "เจ้าของรูป"} แอดมินคลัง และหัวหน้างาน · ใช้รูปหน้าตรงเห็นหน้าชัด</p>
        </div>
      </div>

      {draft && shown && (
        <div className="mt-3 rounded-xl bg-white p-3 ring-1 ring-line">
          <p className="text-[14px] font-semibold text-ink">ปรับกรอบรูป · ให้เห็นหน้าและไหล่เต็มวงกลม</p>
          <div className="mt-2 flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <span className="block shrink-0 rounded-full bg-gradient-to-b from-[#dfe6f1] to-[#8d9cb8] p-[5px] shadow-[0_6px_14px_rgba(17,28,65,0.28)]">
              <span className="block rounded-full bg-[#1b2a5c] p-1">
                <span className="block h-36 w-36 overflow-hidden rounded-full bg-white">
                  <FramedPhoto src={shown} frame={draft} alt={`ตัวอย่างกรอบรูปของ ${name}`} />
                </span>
              </span>
            </span>
            <div className="w-full min-w-0 flex-1 space-y-1">
              {slider("ซูม", "z", ZOOM_MIN, ZOOM_MAX, 0.1, "เต็มรูป", "ใกล้")}
              {slider("เลื่อนซ้าย-ขวา", "ox", 0, 100, 1, "ซ้าย", "ขวา")}
              {slider("เลื่อนขึ้น-ลง", "oy", 0, 100, 1, "บน", "ล่าง")}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={saveFrame} disabled={busy}>{busy ? "กำลังบันทึก..." : "บันทึกกรอบรูป"}</Button>
            <Button size="sm" variant="secondary" onClick={() => setDraft(null)} disabled={busy}>ปิด</Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(START_FRAME)} disabled={busy}>ค่าเริ่มต้น</Button>
          </div>
        </div>
      )}

      {!readOnly && (
        <div className="mt-3 space-y-2">
          {!self && !path && (
            <label className="flex min-h-11 items-start gap-2 text-[14px]">
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-brand" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              พนักงานยินยอมให้ใช้รูปนี้ในแอป (ข้อมูลส่วนบุคคลตาม PDPA)
            </label>
          )}
          {!self && path && (
            <label className="flex min-h-11 items-start gap-2 text-[14px]">
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-brand" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              เปลี่ยนเป็นรูปใหม่: พนักงานยินยอมให้ใช้รูปใหม่นี้ (PDPA)
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
            <Button size="sm" onClick={() => file.current?.click()} disabled={busy || (!self && !consent)}>
              {busy && !draft ? "กำลังบันทึก..." : path ? "เปลี่ยนรูป" : "เพิ่มรูป"}
            </Button>
            {path && shown && !draft && (
              <Button size="sm" variant="secondary" onClick={() => { setOk(""); setDraft(frame); }} disabled={busy}>ปรับกรอบรูป</Button>
            )}
            {path && (
              <Button size="sm" variant="secondary" onClick={clear} disabled={busy}>ลบรูป</Button>
            )}
          </div>
        </div>
      )}
      {ok && <div className="mt-2"><Alert tone="success">{ok}</Alert></div>}
      {err && <div className="mt-2"><Alert tone="error">{err}</Alert></div>}
    </div>
  );
}
