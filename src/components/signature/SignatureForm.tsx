"use client";

// กรอบเซ็นชื่อด้วยนิ้ว/ปากกา/เมาส์ + ตัวอย่างว่าจะไปอยู่ตรงไหนของใบลงเวลา + ปุ่มบันทึก
// ใช้ทั้งในหน้าต่างเตือนตอนเปิดแอป และหน้า "ข้อมูลของฉัน"
import { useState, type ReactNode } from "react";
import { useApp } from "@/components/AuthProvider";
import { Alert, Button } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import { signatureProblem, toSignature, type Pt, type Signature } from "@/lib/signature";
import { saveMySignature } from "@/lib/my-signature";
import { SignatureMark } from "./SignatureMark";
import { SignaturePad } from "./SignaturePad";

export function SignatureForm({ onSaved, onFailed, secondary }: { onSaved: (s: Signature) => void; onFailed?: () => void; secondary: ReactNode }) {
  const { profile, preview } = useApp();
  const { t } = useI18n();
  const [strokes, setStrokes] = useState<Pt[][]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const sig = signatureProblem(strokes) ? null : toSignature(strokes);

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
      onFailed?.();
    }
  }

  const cell = "border border-[#5b6480] px-1 text-center";
  return (
    <div>
      <SignaturePad strokes={strokes} onChange={setStrokes} busy={busy} />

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
