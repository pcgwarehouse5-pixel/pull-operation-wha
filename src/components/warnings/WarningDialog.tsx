"use client";

// อ่านใบเตือน 1 ใบ แล้วเซ็นยอมรับ (ไทย + พม่าพร้อมกัน) · เซ็นแล้วเปิดดูย้อนหลังได้อย่างเดียว
// ลายเซ็นที่เคยบันทึกไว้ยินยอมแค่ใบลงเวลา จึงต้องกดยืนยันใช้กับใบเตือนทุกครั้ง หรือเซ็นใหม่ในกรอบ
import { useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { Both, say } from "@/components/mistakes/MistakeItem";
import { SignatureMark } from "@/components/signature/SignatureMark";
import { SignaturePad } from "@/components/signature/SignaturePad";
import { Alert, Button } from "@/components/ui";
import { localizeError, makeFmt, useI18n } from "@/i18n";
import type { MsgKey } from "@/i18n/th";
import { loadMySignature } from "@/lib/my-signature";
import { acceptWarning, type WarningLetter } from "@/lib/my-warnings";
import { signatureProblem, toSignature, type Pt, type Signature } from "@/lib/signature";
import { errText } from "@/lib/supabase";

const TH = makeFmt("th");

export function WarningDialog({ letter: l, onClose }: { letter: WarningLetter; onClose: () => void }) {
  const { profile, demo } = useApp();
  const { t } = useI18n();
  const uid = profile.id;
  const done = !!l.ackedAt;
  const [saved, setSaved] = useState<Signature | null | undefined>(undefined);
  const [redraw, setRedraw] = useState(false);
  const [strokes, setStrokes] = useState<Pt[][]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (done) return;
    let live = true;
    loadMySignature(uid, !!demo).then((s) => live && setSaved(s)).catch(() => live && setSaved(null));
    return () => {
      live = false;
    };
  }, [done, uid, demo]);

  const drawing = redraw || !saved;
  const sig = !drawing ? saved : signatureProblem(strokes) ? null : toSignature(strokes);

  async function accept() {
    if (!sig) return;
    setBusy(true);
    setErr("");
    try {
      await acceptWarning(uid, l, sig, demo);
      onClose();
    } catch (e) {
      setErr(localizeError(errText(e), t));
      setBusy(false);
    }
  }

  return (
    // ไม่ปิดเมื่อแตะพื้นหลัง: มือหลุดกรอบตอนเซ็นแล้วหน้าต่างจะได้ไม่หาย
    <div className="fixed inset-0 z-[76] flex items-end justify-center bg-[#0b1433]/65 sm:items-center sm:p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="warning-title">
      <div className="flex max-h-[94dvh] w-full max-w-lg flex-col rounded-t-[28px] bg-paper sm:rounded-[28px]">
        <div className="rounded-t-[28px] bg-[#fdecee] px-4 py-3">
          <h2 id="warning-title" className="text-[20px] leading-snug font-bold text-[#8f1420]"><Both k="wn.title" myClass="text-[17px] !leading-relaxed" /></h2>
          <p className="num mt-0.5 text-[14px] text-ink/75">{t("wn.no", { n: l.no })} · {TH.date(l.issuedOn)}</p>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
          <div className="rounded-[18px] bg-white p-3.5 ring-1 ring-line">
            <p className="text-[18px] leading-snug font-bold" lang="th">{l.levelText}</p>
            <p className="text-[16px] leading-relaxed font-semibold" lang="my">{say("my", l.level === "verbal" ? "wn.verbal" : "wn.written")} · {l.levelNo}</p>
            <dl className="mt-3 space-y-2.5 border-t border-line pt-3 text-[15px]">
              <Row k="wn.when">{TH.date(l.date)} {l.time}</Row>
              <Row k="wn.what">{l.fact}</Row>
              <Row k="wn.rule">{l.hrCode} {l.hrDetail}</Row>
              {l.points > 0 && <Row k="wn.points">−{l.points}</Row>}
              {l.issuedBy && <Row k="wn.by">{l.issuedBy}{l.issuedRole ? ` · ${l.issuedRole}` : ""}</Row>}
            </dl>
          </div>
          <details className="rounded-[18px] bg-white px-3.5 ring-1 ring-line">
            <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-semibold text-brand">{t("wn.full")}</summary>
            <p className="pb-3.5 text-[15px] leading-relaxed" lang="th">{l.body}</p>
          </details>

          <div className="rounded-[18px] bg-[#fff6d6] p-3.5 text-[14px] leading-relaxed"><Both k="wn.statement" myClass="mt-2" /></div>

          <div>
            <h3 className="mb-1.5 text-[16px] font-bold"><Both k="wn.sign" /></h3>
            {done ? (
              l.signature ? <SigBox sig={l.signature} /> : <p className="text-[15px]">{t("wn.paper")}</p>
            ) : saved === undefined ? null : drawing ? (
              <SignaturePad strokes={strokes} onChange={setStrokes} busy={busy} />
            ) : (
              <>
                <SigBox sig={saved!} />
                <Button size="sm" variant="secondary" className="mt-2" disabled={busy} onClick={() => setRedraw(true)}>{t("sg.clear")}</Button>
              </>
            )}
          </div>
          {!done && <p className="text-[13px] leading-relaxed text-muted"><Both k="wn.note" myClass="mt-1" /></p>}
        </div>

        <div className="border-t border-line p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          {err && <div className="mb-3"><Alert tone="error">{err}</Alert></div>}
          {done ? (
            <Button size="lg" variant="secondary" className="w-full" onClick={onClose}>{t("common.close")}</Button>
          ) : (
            <>
              <Button size="lg" className="w-full" onClick={accept} disabled={!sig || busy}>
                <span className="flex flex-wrap items-center justify-center gap-x-2">
                  <span lang="th">{busy ? t("common.saving") : say("th", "wn.accept")}</span>
                  {!busy && <span lang="my">· {say("my", "wn.accept")}</span>}
                </span>
              </Button>
              <Button variant="ghost" className="mt-1 w-full" onClick={onClose} disabled={busy}>{t("wn.later")}</Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ k, children }: { k: MsgKey; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{say("th", k)} · <span lang="my">{say("my", k)}</span></dt>
      <dd className="leading-relaxed font-semibold break-words" lang="th">{children}</dd>
    </div>
  );
}

function SigBox({ sig }: { sig: Signature }) {
  const { t } = useI18n();
  return (
    <div className="h-28 max-w-sm rounded-2xl bg-white p-2 ring-1 ring-line">
      <SignatureMark sig={sig} w={40} h={14} label={t("sg.cardTitle")} fluid />
    </div>
  );
}
