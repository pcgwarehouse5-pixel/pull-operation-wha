"use client";

// เอกสารของพนักงาน MOU (เจ้าตัวเห็น): พม่าตัวใหญ่ ไทยกำกับเสมอ ไม่ขึ้นกับภาษาที่เลือก
// ใช้ร่วมกันระหว่างหน้าต่างเตือน และการ์ดในหน้า "ข้อมูลของฉัน"
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { Icon } from "@/components/Icon";
import { Alert, Button, Card } from "@/components/ui";
import { localizeError, makeFmt, useI18n } from "@/i18n";
import { my } from "@/i18n/my";
import { th, type MsgKey } from "@/i18n/th";
import { docTone, isMou, loadMyMouDocs, replyMouDoc, type MyMouDoc, type Reply } from "@/lib/mou-docs";
import { errText } from "@/lib/supabase";

const TH = makeFmt("th");
const MY = makeFmt("my");

/** ข้อความเดียวกันสองภาษา: พม่าบรรทัดบน (ตัวใหญ่) ไทยบรรทัดล่าง (ตัวเล็ก) */
export function MyTh({ k, n, thClass = "text-[13px] font-normal opacity-75" }: { k: MsgKey; n?: number; thClass?: string }) {
  const f = (s: string) => (n === undefined ? s : s.replace("{n}", String(n)));
  return (
    <>
      <span className="block leading-relaxed" lang="my">{f(my[k])}</span>
      <span className={`block leading-snug ${thClass}`} lang="th">{f(th[k])}</span>
    </>
  );
}

const TONE = { red: "bg-[#fdecee] text-[#8f1420]", amber: "bg-[#fff6d6] text-[#6b4e00]", green: "bg-[#e5f5ec] text-[#14603c]" };
const leftKey = (n: number): MsgKey => (n < 0 ? "md.gone" : n === 0 ? "md.today" : "md.left");

export function MyDocItem({ d, onReplied }: { d: MyMouDoc; onReplied: (d: MyMouDoc) => void }) {
  const { demo, viewAs } = useApp();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const report = d.type === "report90";

  async function answer(reply: Reply) {
    setBusy(true);
    setErr("");
    try {
      await replyMouDoc(d.type, reply, demo);
      onReplied({ ...d, reply, popup: false, replied_at: new Date().toISOString() });
    } catch (e) {
      setErr(localizeError(errText(e), t));
    }
    setBusy(false);
  }

  return (
    <div className="rounded-[18px] bg-white p-3.5 ring-1 ring-line">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 text-[18px] font-bold text-brand"><MyTh k={`md.${d.type}` as MsgKey} /></p>
        <p className={`rounded-xl px-3 py-1.5 text-center text-[17px] font-bold ${TONE[docTone(d)]}`}><MyTh k={leftKey(d.left)} n={Math.abs(d.left)} /></p>
      </div>
      <div className="mt-2 border-t border-line pt-2 text-[15px]">
        <MyTh k={report ? "md.dueDate" : "md.expires"} thClass="text-[13px] text-muted" />
        <p className="mt-0.5 font-semibold"><span lang="my">{MY.date(d.expires_on)}</span> · <span lang="th">{TH.date(d.expires_on)}</span></p>
      </div>
      {d.due && d.reply && !d.popup && (
        <div className="mt-3 rounded-2xl bg-sky px-3.5 py-2.5 text-[15px] font-semibold text-brand" role="status">
          <MyTh k={d.reply === "ask_hr" ? "md.sentAsk" : "md.sentRenewed"} />
        </div>
      )}
      {d.due && !viewAs && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {(["renewed", "ask_hr"] as const).map((r) => (
            <button
              key={r}
              type="button"
              disabled={busy}
              aria-pressed={d.reply === r}
              onClick={() => answer(r)}
              className={`flex min-h-16 items-center gap-2.5 rounded-[14px] border-b-[3px] px-3.5 py-2 text-left text-[16px] font-semibold active:translate-y-[2px] active:border-b-[1px] disabled:opacity-60 ${
                r === "ask_hr" ? "border-brand-deep bg-brand text-white" : "border-[#cfd6e6] bg-white text-brand ring-1 ring-line ring-inset"
              }`}
            >
              <Icon name={r === "ask_hr" ? "clipboard" : "check"} size={22} className="shrink-0" />
              <span className="min-w-0"><MyTh k={r === "ask_hr" ? "md.askHr" : report ? "md.reported" : "md.renewed"} /></span>
            </button>
          ))}
        </div>
      )}
      {err && <div className="mt-2"><Alert tone="error">{err}</Alert></div>}
    </div>
  );
}

/** การ์ดในหน้าข้อมูลของฉัน (เฉพาะพนักงาน MOU) */
export function MyMouDocsCard() {
  const { profile, demo, viewAs } = useApp();
  const { t } = useI18n();
  const [docs, setDocs] = useState<MyMouDoc[] | null>(null);
  const [err, setErr] = useState("");
  const show = isMou(profile) && !viewAs;
  const load = useCallback(() => {
    loadMyMouDocs(false, demo).then((d) => { setDocs(d); setErr(""); }).catch((e) => setErr(localizeError(errText(e), t)));
  }, [demo, t]);
  useEffect(() => {
    if (show) load();
  }, [show, load]);
  if (!show) return null;
  return (
    <Card className="mb-4">
      <h2 className="mb-3 text-lg font-bold text-brand"><MyTh k="md.mine" /></h2>
      {err ? (
        <div className="space-y-2">
          <Alert tone="error">{err}</Alert>
          <Button size="sm" variant="secondary" onClick={load}>{t("md.retry")}</Button>
        </div>
      ) : docs && !docs.length ? (
        <div className="text-muted"><MyTh k="md.none" /></div>
      ) : (
        <ul className="space-y-2.5">
          {(docs ?? []).map((d) => (
            <li key={d.type}><MyDocItem d={d} onReplied={(n) => setDocs((x) => (x ?? []).map((o) => (o.type === n.type ? n : o)))} /></li>
          ))}
        </ul>
      )}
    </Card>
  );
}
