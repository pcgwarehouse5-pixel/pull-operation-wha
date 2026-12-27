"use client";

// ใบเตือนของฉันในหน้า "การทำงานผิดพลาด" · ไม่มีใบเตือน = ปุ่มเดียว กดแล้วบอกว่ารอเปิดใช้งาน หรือไม่มีใบเตือน
import { useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { NOTES_NEW } from "@/components/NotificationBell";
import { Alert, Badge, Button } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import { WARNINGS_CHANGED, loadMyWarnings, warningsOpen, type WarningLetter } from "@/lib/my-warnings";
import { errText } from "@/lib/supabase";
import { WarningDialog } from "./WarningDialog";

export function MyWarnings() {
  const { profile, demo } = useApp();
  const { t, fmt } = useI18n();
  const [rows, setRows] = useState<WarningLetter[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const uid = profile.id;

  useEffect(() => {
    let live = true;
    const load = (fresh: boolean) =>
      loadMyWarnings(uid, demo, fresh)
        .then((r) => live && (setRows(r), setErr("")))
        .catch((e) => live && setErr(localizeError(errText(e), t)));
    const reload = () => void load(true);
    const same = () => void load(false);
    same();
    window.addEventListener(NOTES_NEW, reload);
    window.addEventListener(WARNINGS_CHANGED, same);
    return () => {
      live = false;
      window.removeEventListener(NOTES_NEW, reload);
      window.removeEventListener(WARNINGS_CHANGED, same);
    };
  }, [uid, demo, t]);

  const letter = rows.find((l) => l.id === open);
  if (err) return <div className="mb-3"><Alert tone="error">{err}</Alert></div>;
  if (!rows.length) return <NoWarnings />;
  return (
    <div className="mb-5">
      <h2 className="mb-2 px-1 text-[17px] font-bold">{t("wn.mine", { n: rows.length })}</h2>
      <ul className="space-y-2.5">
        {rows.map((l) => (
          <li key={l.id}>
            <button type="button" onClick={() => setOpen(l.id)} className="flex w-full items-start justify-between gap-3 rounded-[18px] bg-white p-3.5 text-left ring-1 ring-line">
              <span className="min-w-0">
                <span className="block text-[17px] leading-snug font-bold" lang="th">{l.levelText}</span>
                <span className="mt-0.5 block text-[14px] text-muted">{t("wn.no", { n: l.no })} · {fmt.date(l.issuedOn)}</span>
              </span>
              <span className="shrink-0">{l.ackedAt ? <Badge tone="green">{t("mk.acked")}</Badge> : <Badge tone="red">{t("wn.wait")}</Badge>}</span>
            </button>
          </li>
        ))}
      </ul>
      {letter && <WarningDialog letter={letter} onClose={() => setOpen(null)} />}
    </div>
  );
}

function NoWarnings() {
  const { demo } = useApp();
  const { t } = useI18n();
  const [note, setNote] = useState<{ tone: "info" | "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    try {
      setNote((await warningsOpen(demo)) ? { tone: "success", text: t("wn.none") } : { tone: "info", text: t("wn.soon") });
    } catch (e) {
      setNote({ tone: "error", text: localizeError(errText(e), t) });
    }
    setBusy(false);
  }
  return (
    <div className="mb-5">
      <Button variant="secondary" className="w-full" disabled={busy} onClick={check}>{t("wn.open")}</Button>
      {note && <div className="mt-2" role="status"><Alert tone={note.tone}>{note.text}</Alert></div>}
    </div>
  );
}
