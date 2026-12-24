"use client";

// กรอบเซ็นชื่อด้วยนิ้ว/ปากกา/เมาส์ + ตัวอย่างว่าจะไปอยู่ตรงไหนของใบลงเวลา + ปุ่มบันทึก
// ใช้ทั้งในหน้าต่างเตือนตอนเปิดแอป และหน้า "ข้อมูลของฉัน"
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useApp } from "@/components/AuthProvider";
import { Alert, Button } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import { PAD_H, PAD_W, signatureProblem, strokePath, toSignature, type Pt, type Signature } from "@/lib/signature";
import { saveMySignature } from "@/lib/my-signature";
import { SignatureMark } from "./SignatureMark";

export function SignatureForm({ onSaved, secondary }: { onSaved: (s: Signature) => void; secondary: ReactNode }) {
  const { profile, preview } = useApp();
  const { t } = useI18n();
  const [strokes, setStrokes] = useState<Pt[][]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pen = useRef<number | null>(null); // นิ้วที่กำลังเซ็น (ฝ่ามือ/นิ้วอื่นไม่นับ)
  const problem = signatureProblem(strokes);
  const sig = problem ? null : toSignature(strokes);

  const pts = (e: PointerEvent<SVGSVGElement>): Pt[] => {
    const r = e.currentTarget.getBoundingClientRect();
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    return (all.length ? all : [e.nativeEvent]).map((p) => ({
      x: Math.min(PAD_W, Math.max(0, ((p.clientX - r.left) / r.width) * PAD_W)),
      y: Math.min(PAD_H, Math.max(0, ((p.clientY - r.top) / r.height) * PAD_H)),
    }));
  };
  function down(e: PointerEvent<SVGSVGElement>) {
    if (pen.current !== null || busy || (e.pointerType === "mouse" && e.button !== 0)) return;
    pen.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pts(e);
    setStrokes((s) => [...s, p]);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (pen.current !== e.pointerId) return;
    const p = pts(e);
    setStrokes((s) => [...s.slice(0, -1), [...s[s.length - 1], ...p]]);
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    if (pen.current === e.pointerId) pen.current = null;
  }

  async function save() {
    if (!sig) return setErr(t("sg.small"));
    setBusy(true);
    setErr("");
    try {
      await saveMySignature(profile.id, sig, preview);
      onSaved(sig);
    } catch (e) {
      setErr(localizeError((e as Error).message ?? String(e), t));
      setBusy(false);
    }
  }

  const cell = "border border-[#5b6480] px-1 text-center";
  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-brand/45 bg-white">
        <svg
          viewBox={`0 0 ${PAD_W} ${PAD_H}`}
          className="block w-full cursor-crosshair touch-none select-none"
          style={{ aspectRatio: `${PAD_W} / ${PAD_H}` }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          role="img"
          aria-label={t("sg.padHint")}
          data-testid="sign-pad"
        >
          <line x1={50} x2={PAD_W - 50} y1={PAD_H * 0.76} y2={PAD_H * 0.76} stroke="#c3cce0" strokeWidth={2} />
          {strokes.map((s, i) => (
            <path key={i} d={strokePath(s, 1.5)} fill="none" stroke="#14246b" strokeWidth={5.5} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
        {!strokes.length && <p className="pointer-events-none absolute inset-x-0 top-[30%] text-center text-[17px] text-muted">{t("sg.padHint")}</p>}
        {/* คำเตือนต้องลอยในกรอบ ห้ามไปดันหน้าจอระหว่างเซ็น: ความสูงเปลี่ยน = กรอบขยับใต้นิ้ว เส้นจะเบี้ยว */}
        <p className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-[13px] font-semibold text-[#7a5410]" role="status">{problem === "small" ? t("sg.small") : ""}</p>
      </div>
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="secondary" disabled={!strokes.length || busy} onClick={() => setStrokes((s) => s.slice(0, -1))}>{t("sg.undo")}</Button>
        <Button size="sm" variant="secondary" disabled={!strokes.length || busy} onClick={() => (setErr(""), setStrokes([]))}>{t("sg.clear")}</Button>
      </div>

      <p className="mt-3 mb-1 text-[14px] font-semibold">{t("sg.sample")}</p>
      <table className="w-full table-fixed border-collapse bg-white text-[12px] text-black">
        <thead>
          <tr className="h-7 bg-[#f1f3f9]">
            <th className={`${cell} w-[18%]`}>{t("sg.colDate")}</th>
            <th className={`${cell} w-[16%]`}>OT</th>
            <th className={cell}>{t("sg.colSign")}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="h-10">
            <td className={cell}>1</td>
            <td className={cell}>2</td>
            <td className={`${cell} h-10 p-0`}><div className="mx-auto h-9 max-w-40">{sig && <SignatureMark sig={sig} w={18} h={6.5} label={t("sg.cardTitle")} fluid />}</div></td>
          </tr>
          <tr className="h-7">
            <td className={cell}>2</td>
            <td className={cell} />
            <td className={`${cell} text-muted`}>{t("sg.noOt")}</td>
          </tr>
        </tbody>
      </table>

      <p className="mt-3 text-[13px] text-muted">{t("sg.consent")}</p>
      {err && <div className="mt-2"><Alert tone="error">{err}</Alert></div>}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row-reverse">
        <Button size="lg" className="w-full sm:flex-1" disabled={!sig || busy} onClick={save}>{busy ? t("common.saving") : t("sg.save")}</Button>
        {secondary}
      </div>
    </div>
  );
}
