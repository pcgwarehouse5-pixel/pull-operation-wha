"use client";

// กราฟรายวันของฉัน: แท่ง = คะแนนสุทธิ (แกนซ้าย) · เส้นส้ม = ความเร็ว (แกนขวา) · เส้นประเขียว = เป้าความเร็ว
import { useI18n } from "@/i18n";
import { n0, n1 } from "@/lib/rt-performance";

export type ChartDay = { date: string; net: number; speed: number | null };
const step = (max: number, parts: number) => [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((s) => s * parts >= max) ?? 10_000;

/** วาด 2 ขนาด: จอแคบ (มือถือ) และจอกว้าง ให้ตัวเลขอ่านออกทั้งคู่ */
export function DailyChart({ days, goal }: { days: ChartDay[]; goal: number }) {
  return (
    <>
      <Plot days={days} goal={goal} w={366} h={172} f={11} className="block @min-[600px]:hidden" />
      <Plot days={days} goal={goal} w={870} h={150} f={17} className="hidden @min-[600px]:block" />
    </>
  );
}

function Plot({ days, goal, w, h, f, className }: { days: ChartDay[]; goal: number; w: number; h: number; f: number; className: string }) {
  const { t, fmt } = useI18n();
  const ls = step(Math.max(...days.map((d) => d.net), 1) * 1.04, 5);
  const rs = step(Math.max(goal, ...days.map((d) => d.speed ?? 0)) * 1.04, 3);
  const [x0, x1, y0, y1] = [f * 3.6, w - f * 2.6, f * 0.9, h - f * 1.8];
  const yl = (v: number) => y1 - (Math.max(0, v) / (ls * 5)) * (y1 - y0);
  const yr = (v: number) => y1 - (Math.max(0, v) / (rs * 3)) * (y1 - y0);
  const slot = (x1 - x0) / days.length;
  const bar = Math.min(slot * 0.68, f * 5.6);
  const cx = (i: number) => x0 + slot * (i + 0.5);
  const every = Math.max(1, Math.ceil((f * 3.9) / slot)); // วันเยอะ (ทั้งเดือน) = เขียนวันที่เว้นช่วง
  const roomy = bar >= f * 2.1;
  // เส้นความเร็วขาดช่วงในวันที่ไม่มีความเร็ว
  const line = days.reduce((s, d, i) => (d.speed === null ? s : `${s}${i > 0 && days[i - 1].speed !== null ? "L" : "M"}${cx(i)} ${yr(d.speed)}`), "");
  const ink = "#102850";
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={`w-full ${className}`} role="img" aria-label={`${t("rt.mb.chart")} ${days.map((d) => `${fmt.day(d.date)} ${n0(d.net)} ${d.speed === null ? "" : n1(d.speed)}`).join(", ")}`} fontSize={f} fontWeight="500" fill={ink}>
      {Array.from({ length: 6 }, (_, i) => (
        <g key={i}>
          <text x={x0 - f * 0.8} y={yl(i * ls) + f * 0.36} textAnchor="end">{n0(i * ls)}</text>
          <path d={`M${x0 - f * 0.35} ${yl(i * ls)}H${x0}`} stroke={ink} />
        </g>
      ))}
      {Array.from({ length: 4 }, (_, i) => (
        <g key={i}>
          <text x={x1 + f * 0.8} y={yr(i * rs) + f * 0.36}>{i * rs}</text>
          <path d={`M${x1} ${yr(i * rs)}h${f * 0.35}`} stroke={ink} />
        </g>
      ))}
      <defs>
        <linearGradient id={`bar${w}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f7af0" />
          <stop offset="1" stopColor="#0550c4" />
        </linearGradient>
      </defs>
      {days.map((d, i) => (
        <g key={d.date}>
          <title>{`${fmt.day(d.date)} · ${t("ls.points", { n: n0(d.net) })}${d.speed === null ? "" : ` · ${t("rt.speedOf", { n: n1(d.speed) })}`}`}</title>
          <rect x={cx(i) - bar / 2} y={yl(d.net)} width={bar} height={Math.max(0, y1 - yl(d.net))} rx={Math.min(3, bar / 4)} fill={`url(#bar${w})`} />
          {i % every === 0 && <text x={cx(i)} y={h - f * 0.35} textAnchor="middle">{every > 1 ? Number(d.date.slice(8)) : fmt.day(d.date).split(" ").slice(1).join(" ")}</text>}
        </g>
      ))}
      <path d={`M${x0} ${y0 - f * 0.4}V${y1}H${x1}V${y0 - f * 0.4}`} fill="none" stroke={ink} strokeWidth="1.5" />
      <path d={`M${x0} ${yr(goal)}H${x1}`} stroke="#159a33" strokeWidth="2" strokeDasharray="7 5" />
      <path d={line} fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeLinejoin="round" />
      {days.map((d, i) => d.speed !== null && <circle key={d.date} cx={cx(i)} cy={yr(d.speed)} r={roomy ? f * 0.36 : f * 0.22} fill="#fff" stroke="#f59e0b" strokeWidth="2.2" />)}
      {roomy &&
        days.map((d, i) => {
          const tall = y1 - yl(d.net) > f * 1.5;
          return <text key={d.date} x={cx(i)} y={tall ? (yl(d.net) + y1) / 2 + f * 0.7 : yl(d.net) - f * 0.4} textAnchor="middle" fontWeight="700" fill={tall ? "#fff" : d.net < 0 ? "#c8202f" : ink}>{n0(d.net)}</text>;
        })}
    </svg>
  );
}
