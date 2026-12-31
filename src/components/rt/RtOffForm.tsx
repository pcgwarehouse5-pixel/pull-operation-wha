"use client";

// ลงเวลางานนอกระบบของพนักงาน RT และ OP: เริ่มแล้วกดบันทึก เสร็จแล้วกดปุ่มเดียว หรือกรอกย้อนหลัง · หัวหน้าคลังอนุมัติใน Warehouse Ops
import { useState } from "react";
import { useApp } from "@/components/AuthProvider";
import { Icon } from "@/components/Icon";
import { Alert, Badge, Button, Empty, Field, inputCls } from "@/components/ui";
import { localizeError, useI18n } from "@/i18n";
import { n0, nowHhmm, offDates, resolveOff, thaiDate, typeHhmm, type RtLog, type RtView } from "@/lib/rt-performance";
import { api, errText } from "@/lib/supabase";

type Form = { id: string | null; task: string; date: string; from: string; to: string; note: string };
const TONE = { pending: "amber", approved: "green", rejected: "red" } as const;
const blank = (): Form => ({ id: null, task: "", date: thaiDate(Date.now()), from: "", to: "", note: "" });

export function RtOffForm({ data, reload }: { data: RtView; reload: () => Promise<void> }) {
  const { demo } = useApp();
  const { t, fmt } = useI18n();
  const [f, setF] = useState<Form>(blank);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const set = (p: Partial<Form>) => (setMsg(null), setF({ ...f, ...p }));
  const running = data.logs.filter((l) => !l.ended_at);
  const done = data.logs.filter((l) => l.ended_at);
  const [openedAt] = useState(() => Date.now());
  const [today, ...past] = offDates(openedAt);
  // แก้รายการเก่าที่ถูกตีกลับ: คงวันที่เดิมไว้ให้เลือก (ระบบตรวจย้อนหลัง 2 วันอีกชั้น)
  const dates = [...new Set([today, ...past, f.date])];

  async function send(body: Record<string, unknown>, okText: string) {
    if (demo) return setMsg({ ok: true, text: t("common.demoNotSaved") });
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/rt-performance", "POST", body);
      await reload();
      setF(blank());
      setAsk(null);
      setMsg({ ok: true, text: okText });
    } catch (e) {
      const text = errText(e);
      const known = /ซ้อน/.test(text) ? "overlap" : /ย้อนหลัง/.test(text) ? "old" : /อนุมัติแล้ว/.test(text) ? "locked" : /16 ชั่วโมง/.test(text) ? "long" : null;
      setMsg({ ok: false, text: known ? t(`rt.err.${known}`) : localizeError(text, t) });
    } finally {
      setBusy(false);
    }
  }
  function save() {
    const r = resolveOff(f, Date.now());
    if (r.error !== null) return setMsg({ ok: false, text: t(`rt.err.${r.error}`) });
    void send({ action: "save", id: f.id, task: f.task, start: r.start, end: r.end, note: f.note }, t(r.end ? "rt.sent" : "rt.started"));
  }
  const finish = (l: RtLog) => void send({ action: "save", id: l.id, task: l.task_label, start: l.started_at, end: new Date().toISOString(), note: l.note ?? "" }, t("rt.sent"));
  const edit = (l: RtLog) => {
    setMsg(null);
    setF({ id: l.id, task: l.task_label, date: thaiDate(Date.parse(l.started_at)), from: fmt.time(l.started_at), to: l.ended_at ? fmt.time(l.ended_at) : "", note: l.note ?? "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  function cancelButton(l: RtLog) {
    return ask === l.id ? (
      <Button variant="ghost" size="sm" className="!text-bad" disabled={busy} onClick={() => void send({ action: "cancel", id: l.id }, t("rt.cancelled"))}>{t("rt.cancelSure")}</Button>
    ) : (
      <Button variant="ghost" size="sm" className="!text-bad" onClick={() => setAsk(l.id)}>{t("rt.cancel")}</Button>
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        {running.map((l) => (
          <section key={l.id} className="rounded-[22px] bg-[#fff6d6] p-4">
            <p className="text-[14px] font-semibold text-ink/80">{t("rt.running")}</p>
            <p className="text-[20px] leading-snug font-bold text-brand">{l.task_label}</p>
            <p className="num text-[15px]">{t("rt.startedAt", { t: fmt.dateTime(l.started_at) })}</p>
            <Button size="lg" className="mt-3 w-full" disabled={busy} onClick={() => finish(l)}><Icon name="check" size={22} />{t("rt.finish")}</Button>
            <div className="mt-1 flex justify-between"><Button variant="ghost" size="sm" onClick={() => edit(l)}>{t("rt.edit")}</Button>{cancelButton(l)}</div>
          </section>
        ))}
        <section className="space-y-3.5 rounded-[20px] bg-white p-4 ring-1 ring-line sm:p-5">
          <h2 className="text-[18px] font-bold text-brand">{t(f.id ? "rt.editTitle" : "rt.newTitle")}</h2>
          <Field label={t("rt.task")}>
            <select className={inputCls} value={f.task} onChange={(e) => set({ task: e.target.value })}>
              <option value="">{t("rt.pickTask")}</option>
              {[...new Set([...data.tasks, ...(f.task ? [f.task] : [])])].map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <div role="group" aria-label={t("rt.date")}>
            <p className="mb-1.5 text-[15px] font-semibold">{t("rt.date")}</p>
            <div className="grid grid-cols-3 gap-2">
              {dates.map((d) => (
                <button key={d} type="button" aria-pressed={f.date === d} onClick={() => set({ date: d })} className={`min-h-12 rounded-[14px] px-1 text-[15px] font-semibold ring-2 ${f.date === d ? "bg-brand text-white ring-brand" : "bg-white text-ink ring-line"}`}>{d === today ? t("rt.today") : fmt.day(d)}</button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(["from", "to"] as const).map((k) => (
              <div key={k}>
                <Field label={t(k === "from" ? "rt.from" : "rt.to")}>
                  <input className={`${inputCls} num !text-[20px] font-semibold`} inputMode="numeric" autoComplete="off" placeholder="--:--" maxLength={5} value={f[k]} onChange={(e) => set({ [k]: typeHhmm(e.target.value) })} />
                </Field>
                <Button variant="ghost" size="sm" className="!px-1" onClick={() => { const now = Date.now(); set({ [k]: nowHhmm(now), ...(k === "from" ? { date: thaiDate(now) } : {}) }); }}>
                  <Icon name="clock" size={18} />{t("rt.now")}
                </Button>
              </div>
            ))}
          </div>
          <p className="!mt-0 text-[13px] text-muted">{t("rt.openHint")}</p>
          <Field label={t("rt.note")}><input className={inputCls} maxLength={300} value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
          {msg && <Alert tone={msg.ok ? "success" : "error"}>{msg.text}</Alert>}
          <div className="flex gap-2">
            {f.id && <Button variant="secondary" className="flex-1" onClick={() => (setF(blank()), setMsg(null))}>{t("common.cancel")}</Button>}
            <Button size="lg" className="flex-1" disabled={busy} onClick={save}>{t(busy ? "common.saving" : f.to ? "rt.send" : "rt.start")}</Button>
          </div>
        </section>
      </div>
      <section>
        <h2 className="text-[17px] font-bold">{t("rt.myLogs")}</h2>
        <p className="mb-2 text-[13px] text-muted">{t("rt.myLogsHint", { n: n0(data.offBonus ?? 20) })}</p>
        {done.length === 0 ? (
          <Empty pose="paper">{t("rt.noLogs")}</Empty>
        ) : (
          <ul className="overflow-hidden rounded-[18px] bg-white ring-1 ring-line">
            {done.map((l) => {
              const m = Math.round(l.minutes ?? 0);
              return (
                <li key={l.id} className="border-b border-line px-4 py-3 last:border-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[16px] leading-snug font-bold break-words">{l.task_label}</p>
                      <p className="num text-[14px] text-muted">{fmt.day(thaiDate(Date.parse(l.started_at)))} {fmt.time(l.started_at)}–{fmt.time(l.ended_at)} · {t("rt.hm", { h: Math.floor(m / 60), m: m % 60 })}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <Badge tone={TONE[l.status]}>{t(`rt.s.${l.status}`)}</Badge>
                      {l.status === "approved" && <p className="num mt-1 text-[17px] font-bold text-ok">+{n0(l.points)}</p>}
                    </div>
                  </div>
                  {l.status === "rejected" && l.decide_note && <p className="mt-1.5 rounded-xl bg-[#fdecee] px-3 py-2 text-[14px] text-[#8f1420]">{t("rt.reason", { t: l.decide_note })}</p>}
                  {l.status !== "approved" && <div className="mt-0.5 -ml-3 flex"><Button variant="ghost" size="sm" onClick={() => edit(l)}>{t("rt.edit")}</Button>{cancelButton(l)}</div>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
