"use client";

// หน้า "ข้อมูลของฉัน": ดู / เปลี่ยน / ลบลายเซ็นของตัวเอง
import { useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { Alert, Button, Card } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import { loadMySignature, removeMySignature } from "@/lib/my-signature";
import type { Signature } from "@/lib/signature";
import { noTimekeeping } from "@/lib/types";
import { SignatureForm } from "./SignatureForm";
import { SignatureMark } from "./SignatureMark";

export function SignatureCard() {
  const { profile, viewAs, preview } = useApp();
  const { t } = useI18n();
  const [sig, setSig] = useState<Signature | null | undefined>(undefined);
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const uid = profile.id;
  // ดูในมุมมองพนักงาน: ลายเซ็นเป็นของส่วนตัว ไม่แสดง
  const hidden = !!viewAs || noTimekeeping(profile.role);

  useEffect(() => {
    if (hidden) return;
    let live = true;
    loadMySignature(uid, preview)
      .then((s) => live && setSig(s))
      .catch((e) => live && setMsg({ tone: "error", text: localizeError((e as Error).message ?? String(e), t) }));
    return () => {
      live = false;
    };
  }, [hidden, uid, preview, t]);

  if (hidden) return null;

  async function remove() {
    setBusy(true);
    try {
      await removeMySignature(uid, preview);
      setSig(null);
      setMode("view");
      setMsg(null);
    } catch (e) {
      setMsg({ tone: "error", text: localizeError((e as Error).message ?? String(e), t) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-4">
      <h2 className="mb-1 text-lg font-bold text-brand">{t("sg.cardTitle")}</h2>
      <p className="mb-3 text-[15px] text-muted">{t("sg.why")}</p>
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {mode === "edit" ? (
        <SignatureForm
          onSaved={(s) => {
            setSig(s);
            setMode("view");
            setMsg({ tone: "success", text: t("sg.saved") });
          }}
          secondary={<Button size="lg" variant="ghost" className="w-full sm:w-auto" onClick={() => setMode("view")}>{t("common.cancel")}</Button>}
        />
      ) : sig === undefined ? null : (
        <>
          {sig ? (
            <div className="mb-3 h-28 max-w-sm rounded-2xl bg-white p-2 ring-1 ring-line">
              <SignatureMark sig={sig} w={40} h={14} label={t("sg.cardTitle")} fluid />
            </div>
          ) : (
            <div className="mb-3"><Alert tone="warning">{t("sg.none")}</Alert></div>
          )}
          {mode === "remove" ? (
            <div className="space-y-2">
              <Alert tone="warning">{t("sg.removeAsk")}</Alert>
              <div className="flex gap-2">
                <Button variant="danger" disabled={busy} onClick={remove}>{t("sg.remove")}</Button>
                <Button variant="secondary" disabled={busy} onClick={() => setMode("view")}>{t("common.cancel")}</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant={sig ? "secondary" : "primary"} onClick={() => (setMsg(null), setMode("edit"))}>{sig ? t("sg.change") : t("sg.add")}</Button>
              {sig && <Button variant="ghost" onClick={() => setMode("remove")}>{t("sg.remove")}</Button>}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
