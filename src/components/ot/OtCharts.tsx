"use client";

// กราฟของ Dashboard OT: แท่งซ้อนรายเดือน + เส้นเฉลี่ยต่อคน · วงแหวนตามอัตรา · แท่งรายสัปดาห์
import { axis, fmtOt, fmtPer, type OtMonth, type OtSlice, type OtSummary } from "@/lib/ot-dashboard";
import { fmtHours } from "@/lib/ot";
import { thaiMonthShort } from "@/lib/shifts";
import { useEffect, useRef } from "react";
import { topBar, useWidth } from "./OtKit";

const WORK = "#0a4fdc";
const HOLIDAY = "#8a3fe6";
const NORMAL = "#c9c0ff";
const LINE = "#f5b800";

const monthText = (ym: string) => `${thaiMonthShort(ym)} ${Number(ym.slice(0, 4)) + 543}`;
const partText = (m: OtMonth) => (m.partial === "now" ? `(ถึง ${Number(m.to.slice(8))} ${thaiMonthShort(m.ym)})` : m.partial === "start" ? "(เริ่มใช้แอป)" : "");

export function MonthChart({ months }: { months: OtMonth[] }) {
  const [ref, w] = useWidth<HTMLDivElement>(620);
  const roomy = w >= 470;
  const m = { l: roomy ? 64 : 46, r: roomy ? 52 : 34, t: 18, b: 44 };
  const h = 318;
  const [pw, ph] = [w - m.l - m.r, h - m.t - m.b];
  const left = axis(Math.max(1, ...months.map((x) => x.hours)) * 1.8);
  const right = axis(Math.max(1, ...months.map((x) => x.perPerson ?? 0)) * 1.2);
  const band = pw / Math.max(1, months.length);
  const bw = Math.min(92, band * 0.82);
  const y = (v: number) => m.t + ph - (v / left.max) * ph;
  const ry = (v: number) => m.t + ph - (v / right.max) * ph;
  const pts = months.map((x, i) => {
    const cx = m.l + band * (i + 0.5);
    const total = y(x.hours) - 9; // เส้นฐานของยอดรวมบนแท่ง
    const dot = ry(x.perPerson ?? 0);
    // ป้ายเหลืองอยู่เหนือจุด · ถ้าทับยอดรวมให้ขยับไปเหนือยอดรวม
    let pill = dot - 32;
    if (pill < total + 4 && pill + 21 > total - 16) pill = total - 40;
    return { x, cx, total, dot, pill: Math.max(0, pill) };
  });
  const stacks = (x: OtMonth) => [{ v: x.work, c: WORK, ink: "#fff" }, { v: x.holiday, c: HOLIDAY, ink: "#fff" }, { v: x.holidayNormal, c: NORMAL, ink: "#2c1a66" }];
  // จอแคบ: กราฟกว้างกว่าจอ เลื่อนซ้าย-ขวาได้ และเริ่มที่เดือนล่าสุด
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [w, months.length]);
  return (
    <div className="min-w-0">
      <ul className="mb-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[13px] font-medium">
        {[["OT วันทำงาน", WORK], ["OT วันหยุด", HOLIDAY], ["ทำงานวันหยุด (ชม.ปกติ)", NORMAL]].map(([t, c]) => <li key={t} className="flex items-center gap-1.5"><span className="h-3.5 w-6 rounded-[4px]" style={{ background: c }} /> {t}</li>)}
        <li className="flex items-center gap-1.5"><svg viewBox="0 0 30 12" className="h-3 w-7" aria-hidden="true"><path d="M0 6h30" stroke={LINE} strokeWidth="2.5" /><circle cx="15" cy="6" r="4" fill="#fff" stroke={LINE} strokeWidth="2.5" /></svg> OT เฉลี่ยต่อคน (ชม.)</li>
      </ul>
      <div ref={scroller} className="overflow-x-auto overflow-y-hidden pb-1">
      <div ref={ref} style={{ minWidth: Math.max(270, 100 + months.length * 64) }}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="num block max-w-full" role="img" aria-label="กราฟชั่วโมง OT รายเดือน ตัวเลขอยู่ในตารางถัดไป" fontFamily="inherit">
        {left.ticks.map((v, i) => (
          <g key={v} fontSize={roomy ? 13 : 11} fill="#16204a">
            <path d={`M${m.l} ${y(v)}H${w - m.r}`} stroke="#d9e3f4" />
            <text x={m.l - 7} y={y(v) + 4} textAnchor="end">{fmtOt(v)}</text>
            <text x={w - m.r + 7} y={y(v) + 4}>{fmtHours(right.ticks[i])}</text>
          </g>
        ))}
        <path d={`M${m.l} ${m.t}V${m.t + ph}H${w - m.r}V${m.t}`} fill="none" stroke="#9fb3d6" />
        {roomy && <text transform={`translate(13 ${m.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize="13" fill="#16204a">ชั่วโมง OT</text>}
        {roomy && <text transform={`translate(${w - 10} ${m.t + ph / 2}) rotate(90)`} textAnchor="middle" fontSize="13" fill="#16204a">OT เฉลี่ยต่อคน (ชม.)</text>}
        {pts.map(({ x, cx, total }) => {
          const parts = stacks(x);
          return (
            <g key={x.ym}>
              <title>{`${monthText(x.ym)} ${partText(x)} รวม ${fmtOt(x.hours)} ชม. · วันทำงาน ${fmtOt(x.work)} · วันหยุด ${fmtOt(x.holiday)} · ชม.ปกติวันหยุด ${fmtOt(x.holidayNormal)} · เฉลี่ย ${fmtPer(x.perPerson)} ชม./คน`}</title>
              {parts.map((p, k) => {
                const under = parts.slice(0, k).reduce((s, q) => s + q.v, 0);
                const [top, base] = [y(under + p.v), y(under)];
                const last = parts.slice(k + 1).every((q) => q.v <= 0);
                return p.v > 0 ? (
                  <g key={p.c}>
                    <path d={last ? topBar(cx - bw / 2, top, bw, base - top) : `M${cx - bw / 2} ${top}h${bw}V${base}h${-bw}Z`} fill={p.c} />
                    {base - top >= 17 && bw >= 34 && <text x={cx} y={(top + base) / 2 + 5} textAnchor="middle" fontSize={bw >= 50 ? 14 : 12} fontWeight="500" fill={p.ink}>{fmtOt(Math.round(p.v))}</text>}
                  </g>
                ) : null;
              })}
              <text x={cx} y={total} textAnchor="middle" fontSize={roomy ? 17 : 13} fontWeight="700" fill="#0b1748" stroke="#fff" strokeWidth="3" paintOrder="stroke">{fmtOt(Math.round(x.hours))}</text>
              <text x={cx} y={h - 25} textAnchor="middle" fontSize={band >= 66 ? 13 : 11} fill="#16204a">{monthText(x.ym)}</text>
              <text x={cx} y={h - 9} textAnchor="middle" fontSize={band >= 66 ? 12 : 10} fill="#16204a">{partText(x)}</text>
            </g>
          );
        })}
        <path d={pts.map((p, i) => `${i ? "L" : "M"}${p.cx} ${p.dot}`).join("")} fill="none" stroke={LINE} strokeWidth="3" />
        {pts.map(({ x, cx, dot, pill }) => (
          <g key={x.ym} pointerEvents="none">
            <circle cx={cx} cy={dot} r="5" fill="#fff" stroke={LINE} strokeWidth="3" />
            <rect x={cx - 23} y={pill} width="46" height="21" rx="8" fill="#ffd935" />
            <text x={cx} y={pill + 15.5} textAnchor="middle" fontSize="13.5" fontWeight="600" fill="#16204a">{fmtPer(x.perPerson)}</text>
          </g>
        ))}
      </svg>
      <div className="mt-1 text-[13px]">
        <p className={`leading-tight ${roomy ? "sr-only" : "mb-1"}`}>เปลี่ยนแปลง (เทียบเดือนก่อน)</p>
        <div className="flex items-center" style={{ paddingLeft: m.l, paddingRight: m.r }}>
          {roomy && <span aria-hidden="true" className="-ml-[64px] w-[64px] shrink-0 pr-1 text-[11px] leading-tight">เปลี่ยน<br />แปลง</span>}
          {months.map((x) => (
            <span key={x.ym} className="flex min-w-0 flex-1 justify-center">
              <span className={`num rounded-lg px-1.5 py-1.5 text-center font-semibold whitespace-nowrap ${band >= 66 ? "min-w-[62px] text-[13px]" : "text-[11px]"} ${x.change === null ? "bg-[#e6ecf7]" : x.change > 0 ? "bg-[#ffe3e5] text-[#b80d22]" : "bg-[#dcf7e2] text-[#0b6b27]"}`}>
                {x.change === null ? "—" : `${x.change > 0 ? "▲ +" : x.change < 0 ? "▼ −" : ""}${Math.abs(x.change)}%`}
              </span>
            </span>
          ))}
        </div>
      </div>
      </div>
      </div>
      <table className="sr-only">
        <caption>ชั่วโมง OT รายเดือน</caption>
        <thead><tr><th>เดือน</th><th>รวม</th><th>วันทำงาน</th><th>วันหยุด</th><th>ชั่วโมงปกติวันหยุด</th><th>เฉลี่ยต่อคน</th></tr></thead>
        <tbody>{months.map((x) => <tr key={x.ym}><td>{monthText(x.ym)} {partText(x)}</td><td>{fmtOt(x.hours)}</td><td>{fmtOt(x.work)}</td><td>{fmtOt(x.holiday)}</td><td>{fmtOt(x.holidayNormal)}</td><td>{fmtPer(x.perPerson)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

// สีตามอัตรา: วันทำงานโทนน้ำเงิน · 2 เท่าขึ้นไปโทนม่วง
const rateColor = (rate: number) => (rate < 1.5 ? "#0b63f0" : rate < 2 ? "#6ea0f8" : rate < 3 ? "#a77cf3" : "#6a2df0");

export function RateDonut({ sum }: { sum: OtSummary }) {
  const len = 2 * Math.PI * 39;
  const arcs = sum.rates.map((r, i) => ({ ...r, start: sum.rates.slice(0, i).reduce((s, q) => s + q.pct, 0) }));
  return (
    <div className="flex flex-1 flex-wrap items-center justify-center gap-x-5 gap-y-3">
      <svg viewBox="0 0 100 100" className="w-[clamp(140px,10.4cqi,176px)] shrink-0" role="img" aria-label={`รวม ${fmtOt(sum.hours)} ชั่วโมง`}>
        <circle cx="50" cy="50" r="39" fill="none" stroke="#e3e9f5" strokeWidth="18" />
        <g transform="rotate(-90 50 50)">
          {arcs.map((r) => <circle key={r.rate} cx="50" cy="50" r="39" fill="none" stroke={rateColor(r.rate)} strokeWidth="18" strokeDasharray={`${Math.max(0, (len * r.pct) / 100 - (arcs.length > 1 ? 0.8 : 0))} ${len}`} strokeDashoffset={(-len * r.start) / 100} />)}
        </g>
        <text x="50" y="51" textAnchor="middle" fontSize={fmtOt(sum.hours).length > 5 ? 13 : 17} fontWeight="700" fill="#0b1748" className="num">{fmtOt(sum.hours)}</text>
        <text x="50" y="65" textAnchor="middle" fontSize="11" fontWeight="600" fill="#0b1748">ชม.</text>
      </svg>
      <ul className="num min-w-[13.5rem] flex-1 space-y-2 text-[clamp(13.5px,1.02cqi,17px)]">
        {sum.rates.map((r) => (
          <li key={r.rate} className="flex items-center gap-2">
            <span className="h-5 w-5 shrink-0 rounded-md" style={{ background: rateColor(r.rate) }} />
            <span className="flex-1 whitespace-nowrap">อัตรา {r.rate} เท่า</span>
            <span className="text-right whitespace-nowrap">{fmtOt(r.hours)} ชม. ({Math.round(r.pct)}%)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SliceChart({ list }: { list: OtSlice[] }) {
  const [ref, w] = useWidth<HTMLDivElement>(440);
  const m = { l: 58, r: 6, t: 22, b: 42 };
  const h = 206;
  const [pw, ph] = [w - m.l - m.r, h - m.t - m.b];
  const a = axis(Math.max(1, ...list.map((s) => s.hours)));
  const band = pw / Math.max(1, list.length);
  const bw = Math.min(84, band * 0.8);
  const y = (v: number) => m.t + ph - (v / a.max) * ph;
  return (
    <div ref={ref} className="min-w-0">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="num block max-w-full" role="img" aria-label={list.map((s) => `${s.label} ${s.note} ${fmtOt(s.hours)} ชั่วโมง`).join(", ")} fontFamily="inherit">
        <defs><linearGradient id="ot-slice" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1677ff" /><stop offset="1" stopColor="#0448d6" /></linearGradient></defs>
        {a.ticks.map((v) => <g key={v}><path d={`M${m.l} ${y(v)}H${w - m.r}`} stroke="#d9e3f4" /><text x={m.l - 7} y={y(v) + 4} textAnchor="end" fontSize="12.5" fill="#16204a">{fmtOt(v)}</text></g>)}
        <text transform={`translate(12 ${m.t + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize="12.5" fill="#16204a">ชั่วโมง (ชม.)</text>
        {list.map((s, i) => {
          const cx = m.l + band * (i + 0.5);
          return (
            <g key={s.note}>
              <path d={topBar(cx - bw / 2, y(s.hours), bw, m.t + ph - y(s.hours))} fill="url(#ot-slice)" />
              <text x={cx} y={y(s.hours) - 6} textAnchor="middle" fontSize={band >= 56 ? 16 : 12.5} fontWeight="700" fill="#0b1748">{fmtOt(s.hours)}</text>
              <text x={cx} y={h - 24} textAnchor="middle" fontSize={band >= 70 ? 13 : 11} fill="#16204a">{band >= 62 ? s.label : s.label.replace("สัปดาห์ที่ ", "ส.")}</text>
              <text x={cx} y={h - 8} textAnchor="middle" fontSize={band >= 70 ? 12 : 10} fill="#16204a">{band >= 64 ? `(${s.note})` : s.note.replace(/ .*$/, "")}</text>
            </g>
          );
        })}
        <path d={`M${m.l} ${m.t}V${m.t + ph}H${w - m.r}`} fill="none" stroke="#9fb3d6" />
      </svg>
    </div>
  );
}
