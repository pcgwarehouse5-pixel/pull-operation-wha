"use client";

// กรอบเซ็นชื่อด้วยนิ้ว/ปากกา/เมาส์ (ใช้ร่วมกัน: ลายเซ็นประจำตัว และเซ็นรับทราบใบเตือน)
import { useRef, type PointerEvent } from "react";
import { Button } from "@/components/ui";
import { useI18n } from "@/i18n";
import { PAD_H, PAD_W, signatureProblem, strokePath, type Pt } from "@/lib/signature";

export function SignaturePad({ strokes, onChange, busy }: { strokes: Pt[][]; onChange: (next: (s: Pt[][]) => Pt[][]) => void; busy: boolean }) {
  const { t } = useI18n();
  const pen = useRef<number | null>(null); // นิ้วที่กำลังเซ็น (ฝ่ามือ/นิ้วอื่นไม่นับ)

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
    onChange((s) => [...s, p]);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (pen.current !== e.pointerId) return;
    const p = pts(e);
    onChange((s) => [...s.slice(0, -1), [...s[s.length - 1], ...p]]);
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    if (pen.current === e.pointerId) pen.current = null;
  }

  return (
    <>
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
        <p className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-[13px] font-semibold text-[#7a5410]" role="status">{signatureProblem(strokes) === "small" ? t("sg.small") : ""}</p>
      </div>
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="secondary" disabled={!strokes.length || busy} onClick={() => onChange((s) => s.slice(0, -1))}>{t("sg.undo")}</Button>
        <Button size="sm" variant="secondary" disabled={!strokes.length || busy} onClick={() => onChange(() => [])}>{t("sg.clear")}</Button>
      </div>
    </>
  );
}
