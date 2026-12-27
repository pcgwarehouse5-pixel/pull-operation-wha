// จัดตารางผลัดหมุนเวียนทั้งเดือน (เริ่มจาก Checker Ecommerce): ต่อจากกะจริงของเดือนก่อน ได้แพทเทิร์น 14 วันเดียวกันทุกเดือน
// แพทเทิร์น: เช้า 6 วัน → หยุดแดง 1 → ดึก 5 วัน → หยุดเหลือง+แดงติดกัน 2 วัน (พักก่อนเปลี่ยนจากดึกลงเช้า) แล้ววนใหม่
// ต้นเดือนมีช่วง "เปลี่ยนวันหยุด" ที่แทรกวันหยุดเพิ่ม เพื่อย้ายวันหยุดแดงของแต่ละคนไปวันใหม่ จากนั้นกลับเข้าแพทเทิร์น
import { addDays, weekday, type Change, type Grid, type ShiftDef } from "./shifts.ts";

/** D เช้า · A บ่าย · N ดึก · R หยุดแดง (ประจำสัปดาห์) · Y หยุดเหลือง (บริษัทให้เพิ่ม) · H หยุดนักขัตฤกษ์/อื่นๆ */
export type Kind = "D" | "A" | "N" | "R" | "Y" | "H";
export type Days = Record<string, Kind>;
export type RoleKey = "sun" | "mon" | "wed" | "fri";
export type RotationPerson = { id: string; name: string };
export type RotationCodes = { D: string; A: string; N: string; R: string; Y: string; H: string };

export const MIN_PEOPLE = 5;
export const MAX_PEOPLE = 6;
/** ระบบจัดให้ทำงานติดกันไม่เกิน 6 วัน (หยุดเหลืองนับเป็นวันหยุด) · วันที่ 7 ทำได้เฉพาะเป็น OT ซึ่งหัวหน้าใส่เอง ระบบไม่จัด OT ให้ */
export const MAX_RUN = 6;
const SUNDAY_PEOPLE = 2;
/** หยุดเหลืองต่อคนต่อเดือน (ทุกคนต้องได้เท่ากัน) ค่าเริ่มต้น */
export const YELLOW_PER_MONTH = 2;
/** ดูประวัติย้อนหลังกี่เดือนตอนไล่คิวหยุดวันอาทิตย์ */
export const LOOKBACK_MONTHS = 3;

export const ROLE_TEXT: Record<RoleKey, string> = {
  sun: "หยุดเสาร์–อาทิตย์",
  mon: "หยุดจันทร์–อังคาร",
  wed: "กะบ่าย หยุดพุธ–พฤหัส",
  fri: "กะบ่าย หยุดพฤหัส–ศุกร์",
};
// รอบ 14 วัน เริ่มวันจันทร์
const CYCLE: Record<RoleKey, string> = {
  sun: "DDDDDDR" + "NNNNNYR",
  mon: "RNNNNNN" + "RYDDDDD",
  wed: "AARAAAA" + "AARYAAA",
  fri: "AAAARAA" + "AAAYRAA",
};

const isWork = (k: string | undefined) => k === "D" || k === "A" || k === "N";
const dayNo = (iso: string) => Math.round(Date.parse(iso + "T00:00:00Z") / 86400000);
const weekOf = (iso: string) => Math.floor((dayNo(iso) + 3) / 7); // สัปดาห์ จันทร์–อาทิตย์
export const patternAt = (role: RoleKey, parity: number, iso: string) => CYCLE[role][(((dayNo(iso) + 3 + 7 * parity) % 14) + 14) % 14] as Kind;

/** แปลงรหัสกะเป็นชนิด: เข้างานก่อนเที่ยง = เช้า · เที่ยงถึงก่อน 16:00 = บ่าย · หลังจากนั้น = ดึก */
export function kindOf(code: string, def: Pick<ShiftDef, "working" | "start"> | undefined, codes: RotationCodes): Kind | undefined {
  if (code === codes.R) return "R";
  if (code === codes.Y) return "Y";
  if (!def) return undefined;
  if (!def.working || def.start === null) return "H";
  return def.start < 720 ? "D" : def.start < 960 ? "A" : "N";
}

export function toKinds(grid: Grid, ids: string[], defs: Map<string, ShiftDef>, codes: RotationCodes): Record<string, Days> {
  const out: Record<string, Days> = {};
  for (const id of ids) {
    out[id] = {};
    for (const [d, c] of Object.entries(grid[id] ?? {})) {
      const k = kindOf(c.shift_code, defs.get(c.shift_code), codes);
      if (k) out[id][d] = k;
    }
  }
  return out;
}

/** คนที่หมุนผลัดจริง: อยู่บ่ายหรือดึกอย่างน้อย 1 ใน 4 ของวันทำงาน และยังมีกะใน 7 วันสุดท้ายก่อนเดือนนี้ (ตัดคนกะเช้าประจำและคนที่ไม่มีตารางแล้ว) */
export function isRotating(days: Days, monthStart: string): boolean {
  const past = Object.entries(days).filter(([d]) => d < monthStart);
  const worked = past.filter(([, k]) => isWork(k));
  const late = worked.filter(([, k]) => k !== "D").length;
  return worked.length > 0 && late * 4 >= worked.length && past.some(([d]) => d >= addDays(monthStart, -7));
}

// ---------- คิว ----------
export type QueueRow = { id: string; name: string; off: number; total: number; lastTurn: string | null; isNew: boolean; afternoons: number; hasAfternoonNow: boolean };

/**
 * คิวหยุดวันอาทิตย์: ใครได้รอบล่าสุดนานที่สุดไปก่อน (คนที่ยังไม่ได้รอบใน 3 เดือน = หัวคิว · คนใหม่ไม่มีประวัติ = ต่อท้าย)
 * "ได้รอบ" = หยุดวันอาทิตย์ติดกัน 2 สัปดาห์ขึ้นไป · หยุดอาทิตย์เดี่ยวๆ ช่วงเปลี่ยนวันหยุดไม่นับเป็นรอบ
 */
export function sundayQueue(people: RotationPerson[], history: Record<string, Days>, kept: Record<string, Days>, monthStart: string): QueueRow[] {
  const rows = people.map((p) => {
    const days = Object.entries(history[p.id] ?? {}).filter(([d]) => d < monthStart).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const sundays = days.filter(([d, k]) => weekday(d) === 0 && k !== "H").map(([d, k]) => ({ d, off: !isWork(k) }));
    return {
      id: p.id,
      name: p.name,
      off: sundays.filter((x) => x.off).length,
      total: sundays.length,
      lastTurn: sundays.filter((x, i) => x.off && sundays[i - 1]?.off).at(-1)?.d ?? null,
      isNew: sundays.length === 0,
      afternoons: days.filter(([, k]) => k === "A").length,
      hasAfternoonNow: Object.values(kept[p.id] ?? {}).includes("A"),
    };
  });
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => Number(a.r.isNew) - Number(b.r.isNew) || (a.r.lastTurn ?? "").localeCompare(b.r.lastTurn ?? "") || a.r.off - b.r.off || a.i - b.i)
    .map((x) => x.r);
}

export const afternoonCount = (n: number) => n - 4; // 5 คน = 1 คนบ่าย · 6 คน = 2 คนบ่าย

export function suggestRoles(queue: QueueRow[]): { sunday: string[]; afternoon: string[] } {
  const sunday = queue.slice(0, SUNDAY_PEOPLE).map((r) => r.id);
  const afternoon = queue
    .filter((r) => !sunday.includes(r.id))
    .map((r, i) => ({ r, i }))
    .sort((a, b) => Number(b.r.hasAfternoonNow) - Number(a.r.hasAfternoonNow) || a.r.afternoons - b.r.afternoons || b.i - a.i)
    .slice(0, afternoonCount(queue.length))
    .map((x) => x.r.id);
  return { sunday, afternoon };
}

// ---------- จัดตาราง ----------
export type RotationInput = {
  people: RotationPerson[];
  dates: string[]; // ทั้งเดือน
  sunday: string[];
  afternoon: string[];
  history: Record<string, Days>; // ก่อนเดือนนี้
  kept: Record<string, Days>; // ช่องที่กรอกไว้แล้วต่อเนื่องจากวันที่ 1 (ไม่แก้)
  leave?: Set<string>; // `${id}|${date}` วันลาที่อนุมัติแล้ว = ไม่นับเป็นคนทำงาน
  holidays?: string[];
  /** หยุดเหลืองที่ทุกคนต้องได้เท่ากันในเดือนนี้ */
  yellow?: number;
  /** true = วันนักขัตฤกษ์ให้หยุดเท่าที่คนยังพอ · false = มาทำงานตามแพทเทิร์นทุกคน */
  restOnHoliday?: boolean;
};
export type PersonPlan = { id: string; name: string; role: RoleKey; days: Days; settled: string | null; red: number; yellow: number; holiday: number; sundays: number; D: number; A: number; N: number };
export type RotationResult = {
  plans: PersonPlan[];
  /** วันที่คนไม่ครบ */
  gaps: { date: string; text: string }[];
  warnings: string[];
  notes: string[];
};

type Cand = { unequal: number; seq: string; cost: number; join: number; parity: number; D: number; A: number; N: number };

/** น้ำหนักของ "เหลืองไม่เท่ากัน": รองจากคนไม่ครบ แต่มากกว่าความสวยของแพทเทิร์นทุกข้อ */
const YELLOW_COST = 60;
/** ออฟแดงควรเท่ากับจำนวนสัปดาห์ของเดือน (28 วัน = 4 · 30–31 วัน = 4–5) */
const RED_COST = 25;
/** เลี่ยงแดง 2 วันในสัปดาห์เดียว (จ–อา) */
const DOUBLE_RED_COST = 15;

const popcount = (x: number) => {
  let n = 0;
  for (let v = x >>> 0; v; v &= v - 1) n++;
  return n;
};

/** ขาดอะไรในวันนั้น: เช้า ≥1 · ดึก ≥1 และถ้าดึกมีคนเดียวต้องมีบ่ายด้วย */
export function coverGap(D: number, A: number, N: number): string | null {
  const miss: string[] = [];
  if (D < 1) miss.push("ไม่มีคนเช้า");
  if (N < 1) miss.push("ไม่มีคนดึก");
  else if (A < 1 && N < 2) miss.push("ไม่มีบ่าย และดึกมีคนเดียว");
  return miss.length ? miss.join(" · ") : null;
}

/** ต้นทุนของตารางคนหนึ่ง (ยิ่งน้อยยิ่งดี) · null = ผิดกฎ */
function scoreSeq(before: string, seq: string, keptLen: number, monthLen: number, role: RoleKey, start: number, limit = Infinity): number | null {
  const all = before + seq;
  const b = before.length;
  let cost = 0;
  let i = 0;
  let prevShift = "";
  let offRun = 0;
  while (i < all.length) {
    const c = all[i];
    let e = i + 1;
    while (e < all.length && all[e] === c) e++;
    const free = e - 1 >= b + keptLen; // ช่วงนี้แตะช่องที่ระบบเป็นคนจัด
    if (c === "O") {
      offRun = e - i;
      if (free && offRun > 2) cost += 8 * (offRun - 2);
    } else {
      const len = e - i;
      if (free) {
        if (len > MAX_RUN) return null;
        if (i > 0 && all[i - 1] !== "O" && i >= b + keptLen) return null; // เปลี่ยนกะต้องมีวันหยุดคั่น
        if (e < all.length) cost += len === 1 ? 20 : len === 2 ? 9 : len === 3 ? 4 : len === 4 ? 1 : 0;
        if (i >= b + keptLen && prevShift === "N" && c !== "N" && offRun < 2) cost += c === "D" ? 25 : 5;
        if (i < b + monthLen && ((role === "sun" || role === "mon") === (c === "A"))) cost += 5;
      }
      prevShift = c;
    }
    if (cost >= limit) return null; // แพงกว่าแบบที่ใช้ได้แล้วมาก ไม่ต้องคิดต่อ
    i = e;
  }
  // ทำงานติดกันข้ามชนิดกะ (กรณีช่องที่กรอกไว้เปลี่ยนกะโดยไม่หยุด)
  let run = 0;
  for (let k = 0; k < all.length; k++) {
    run = all[k] === "O" ? 0 : run + 1;
    if (run > MAX_RUN && k >= b + keptLen) return null;
  }
  let off = 0;
  for (let k = 0; k < monthLen; k++) {
    if (seq[k] === "O") off++;
    else if (role === "sun" && k >= keptLen && (start + k + 4) % 7 === 0) cost += 4; // อาทิตย์แต่ยังทำงาน
  }
  return cost + 3 * Math.max(0, Math.abs(off - (monthLen * 1.5) / 7) - 0.5);
}

/** ปรับแพทเทิร์นได้ 1 จุด เพื่อให้เหลืองเท่ากัน: งดเหลือง 1 วัน หรือเพิ่มเหลืองติดกับแดงในสัปดาห์ที่ไม่มีเหลือง */
function tweaks(base: string, kinds: Kind[], n: number): (readonly [string, number])[] {
  const out: (readonly [string, number])[] = [[base, 0]];
  const put = (i: number, k: string, cost: number) => out.push([base.slice(0, i) + k + base.slice(i + 1), cost]);
  for (let i = 1; i < n - 1; i++) {
    if (kinds[i] === "Y") {
      const work = isWork(kinds[i - 1]) ? kinds[i - 1] : kinds[i + 1];
      if (isWork(work)) put(i, work, 4);
    } else if (kinds[i] === "R" && isWork(kinds[i - 1]) && isWork(kinds[i + 1])) {
      put(i - 1, "O", 3);
      put(i + 1, "O", 3);
    }
  }
  return out;
}

function candidates(inp: RotationInput, id: string, role: RoleKey, limit: number, tweak: boolean): Cand[] {
  const { dates } = inp;
  const n = dates.length;
  const tail = 8; // ดูเลยสิ้นเดือน ให้รอบต่อเนื่อง
  const horizon = [...dates, ...Array.from({ length: tail }, (_, i) => addDays(dates[n - 1], i + 1))];
  const o = (k: Kind | undefined) => (k && isWork(k) ? k : "O");
  const before = Array.from({ length: 14 }, (_, i) => o(inp.history[id]?.[addDays(dates[0], i - 14)])).join("");
  let keptLen = 0;
  while (keptLen < n && inp.kept[id]?.[dates[keptLen]]) keptLen++;
  const keptSeq = dates.slice(0, keptLen).map((d) => o(inp.kept[id][d])).join("");
  const start = dayNo(dates[0]);
  const best = new Map<string, { cost: number; join: number; parity: number }>();

  for (const parity of [0, 1]) {
    const base = horizon.map((d) => o(patternAt(role, parity, d))).join("");
    for (const [pat, extraCost] of tweak ? tweaks(base, horizon.map((d) => patternAt(role, parity, d)), n) : [[base, 0] as const])
    for (let join = keptLen; join <= Math.min(n, Math.max(keptLen, 3) + (extraCost ? 7 : 12)); join++) {
      const rest = pat.slice(join);
      const walk = (pre: string) => {
        if (pre.length === join) {
          if (join > keptLen && pre[join - 1] === pat[join - 1]) return; // ซ้ำกับแบบที่เข้าแพทเทิร์นเร็วกว่า 1 วัน
          const seq = pre + rest;
          const c = scoreSeq(before, seq, keptLen, n, role, start, 60);
          if (c === null) return;
          const cost = c + 0.3 * (join - keptLen) + extraCost;
          const old = best.get(seq);
          if (!old || cost < old.cost) best.set(seq, { cost, join, parity });
          return;
        }
        const full = before + pre;
        const last = full.at(-1)!;
        let len = 1;
        while (full[full.length - 1 - len] === last) len++;
        const left = join - pre.length;
        if (last === "O") {
          if (len < 2) walk(pre + "O");
          // เริ่มช่วงทำงานใหม่อย่างน้อย 2 วัน
          for (const s of "DAN") {
            if (left >= 2) walk(pre + s + s);
            else if (rest[0] === s) walk(pre + s);
          }
        } else {
          if (len < MAX_RUN) walk(pre + last);
          walk(pre + "O");
        }
      };
      walk(keptSeq);
    }
  }
  const mask = (seq: string, k: string) => {
    let m = 0;
    for (let i = 0; i < n; i++) if (seq[i] === k && !inp.leave?.has(`${id}|${dates[i]}`)) m |= 1 << i;
    return m >>> 0;
  };
  const paint = painter(inp, id, role);
  const hol = new Set((inp.holidays ?? []).map((d) => dates.indexOf(d)));
  const want = inp.yellow ?? YELLOW_PER_MONTH;
  const week = dates.map(weekOf);
  return [...best.entries()]
    .map(([seq, v]) => {
      // เหลืองต้องเท่ากันทุกคน และไม่วางเหลืองทับวันนักขัตฤกษ์ (จะเสียวันหยุดไป)
      const days = paint({ seq, join: v.join, parity: v.parity });
      let yellow = 0;
      let lost = 0;
      let red = 0;
      let twice = 0;
      let redWeek: unknown = null;
      for (let i = 0; i < n; i++) {
        if (days[i] === "R") {
          red++;
          if (week[i] === redWeek) twice++;
          redWeek = week[i];
        }
        else if (days[i] === "Y") {
          if (hol.has(i)) lost++;
          else yellow++;
        }
      }
      const unequal = Math.abs(yellow - want) + lost;
      const redOff = Math.max(0, Math.floor(n / 7) - red, red - Math.ceil(n / 7));
      return { seq, ...v, unequal, cost: v.cost + YELLOW_COST * unequal + RED_COST * redOff + DOUBLE_RED_COST * twice };
    })
    .sort((a, b) => a.cost - b.cost || (a.seq < b.seq ? -1 : 1))
    .slice(0, limit)
    .map((v) => ({ ...v, D: mask(v.seq, "D"), A: mask(v.seq, "A"), N: mask(v.seq, "N") }));
}

const GAP_COST = 100;
const MAX_STEPS = 600_000;

/** เลือกตารางของทุกคนพร้อมกัน ให้คนครบทุกวันก่อน แล้วค่อยให้แพทเทิร์นสวยที่สุด */
function combine(lists: Cand[][], n: number): { cost: number; picks: Cand[] } | null {
  const full = n === 32 ? 0xffffffff : ((2 ** n - 1) >>> 0);
  const m = lists.length;
  // ความเป็นไปได้ของคนที่ยังไม่ได้เลือก (ใช้ตัดทางที่ไม่มีทางดีกว่า)
  const rem = Array.from({ length: m + 1 }, () => ({ D: 0, A: 0, N1: 0, N2: 0, cost: 0 }));
  for (let i = m - 1; i >= 0; i--) {
    const u = lists[i].reduce((a, c) => ({ D: a.D | c.D, A: a.A | c.A, N: a.N | c.N }), { D: 0, A: 0, N: 0 });
    const r = rem[i + 1];
    rem[i] = { D: r.D | u.D, A: r.A | u.A, N1: r.N1 | u.N, N2: r.N2 | (r.N1 & u.N), cost: r.cost + (lists[i][0]?.cost ?? 0) };
  }
  let bestCost = Infinity;
  let best: Cand[] | null = null;
  const pick: Cand[] = [];
  let steps = 0;
  const go = (i: number, D: number, A: number, N1: number, N2: number, cost: number) => {
    const r = rem[i];
    const noD = full & ~(D | r.D);
    const noN = full & ~(N1 | r.N1);
    const alone = full & ~(A | r.A | N2 | r.N2 | (N1 & r.N1)) & ~noN;
    const noA = full & ~(A | r.A);
    const bound = cost + r.cost + GAP_COST * (popcount(noD) + popcount(noN) + popcount(alone)) + 0.4 * popcount(noA);
    if (bound >= bestCost - 1e-9) return;
    if (i === m) {
      bestCost = bound;
      best = [...pick];
      return;
    }
    for (const c of lists[i]) {
      if (++steps > MAX_STEPS) return; // พอแล้ว ใช้แบบที่ดีที่สุดเท่าที่เจอ
      if (cost + c.cost + rem[i + 1].cost >= bestCost) break;
      pick.push(c);
      go(i + 1, D | c.D, A | c.A, N1 | c.N, N2 | (N1 & c.N), cost + c.cost);
      pick.pop();
    }
  };
  go(0, 0, 0, 0, 0, 0);
  return best && { cost: bestCost, picks: best };
}

/** ปรับผลที่ได้ทีละคู่: เปลี่ยนตาราง 2 คนพร้อมกันโดยคนอื่นคงเดิม ทำซ้ำจนไม่ดีขึ้น (ใช้กับเดือนที่ค้นทั้งหมดไม่ไหว) */
function improve(start: { cost: number; picks: Cand[] }, lists: Cand[][], n: number): { cost: number; picks: Cand[] } {
  const full = (2 ** n - 1) >>> 0;
  let { cost: bestCost } = start;
  let picks = [...start.picks];
  for (let again = true, round = 0; again && round < 6; round++) {
    again = false;
    for (let x = 0; x < lists.length; x++)
      for (let y = x + 1; y < lists.length; y++) {
        let D = 0, A = 0, N1 = 0, N2 = 0, base = 0;
        picks.forEach((c, i) => {
          if (i === x || i === y) return;
          D |= c.D;
          A |= c.A;
          N2 |= N1 & c.N;
          N1 |= c.N;
          base += c.cost;
        });
        let better: [Cand, Cand] | null = null;
        const minY = lists[y][0].cost;
        for (const a of lists[x]) {
          if (base + a.cost + minY >= bestCost) break;
          const aD = D | a.D, aA = A | a.A, aN2 = N2 | (N1 & a.N), aN1 = N1 | a.N;
          for (const b of lists[y]) {
            const c = base + a.cost + b.cost;
            if (c >= bestCost) break;
            const n1 = aN1 | b.N;
            const noA = full & ~(aA | b.A);
            const bad = popcount(full & ~(aD | b.D)) + popcount(full & ~n1) + popcount(noA & n1 & ~(aN2 | (aN1 & b.N)));
            const total = c + GAP_COST * bad + 0.4 * popcount(noA);
            if (total < bestCost - 1e-9) {
              bestCost = total;
              better = [a, b];
            }
          }
        }
        if (better) {
          picks = [...picks];
          [picks[x], picks[y]] = better;
          again = true;
        }
      }
  }
  return { cost: bestCost, picks };
}

/**
 * ใส่สีวันหยุด: สัปดาห์ (จ–อา) ละ 1 แดง · วันหยุดที่แทรกเพิ่มเพื่อเปลี่ยนวันหยุดต้นเดือน = เหลือง
 * แต่ทั้งเดือนต้องมีแดงไม่น้อยกว่าจำนวนสัปดาห์เต็ม (กรณีสัปดาห์แรกคาบเกี่ยวและได้แดงไปตั้งแต่เดือนก่อน)
 */
function painter(inp: RotationInput, id: string, role: RoleKey) {
  const { dates } = inp;
  const kept = dates.map((d) => inp.kept[id]?.[d]);
  const week = dates.map(weekOf);
  const pattern = [0, 1].map((parity) => dates.map((d) => patternAt(role, parity, d)));
  const pastReds = Object.entries(inp.history[id] ?? {}).filter(([, k]) => k === "R").map(([d]) => weekOf(d));
  return (c: Pick<Cand, "seq" | "join" | "parity">): Kind[] => {
    const days: Kind[] = [];
    const reds = new Set(pastReds);
    const open: number[] = [];
    const extra: number[] = []; // เหลืองที่มาจากกฎสัปดาห์ละ 1 แดง (เปลี่ยนกลับเป็นแดงได้)
    for (let i = 0; i < dates.length; i++) {
      const k = kept[i];
      if (i < c.join && k) days[i] = k;
      else if (c.seq[i] !== "O") days[i] = c.seq[i] as Kind;
      else if (i < c.join) open.push(i);
      else {
        const p = pattern[c.parity][i];
        days[i] = isWork(p) ? "Y" : p; // วันทำงานที่เปลี่ยนเป็นหยุดเพื่อให้เหลืองครบ
        if (p === "R" && reds.has(week[i])) {
          days[i] = "Y"; // สัปดาห์นั้นได้แดงไปแล้วก่อนเปลี่ยนวันหยุด
          extra.push(i);
        }
      }
      if (days[i] === "R") reds.add(week[i]);
    }
    for (const i of open) {
      if (reds.has(week[i])) {
        days[i] = "Y";
        extra.push(i);
      } else days[i] = "R";
      reds.add(week[i]);
    }
    let short = Math.floor(dates.length / 7) - days.filter((k) => k === "R").length;
    for (const i of extra) if (short-- > 0) days[i] = "R";
    return days;
  };
}

export function planRotation(inp: RotationInput): RotationResult {
  const { people, dates } = inp;
  if (people.length < MIN_PEOPLE || people.length > MAX_PEOPLE) throw new Error(`แพทเทิร์นนี้ใช้กับ ${MIN_PEOPLE}–${MAX_PEOPLE} คน (เลือกไว้ ${people.length} คน)`);
  if (inp.sunday.length !== SUNDAY_PEOPLE || inp.afternoon.length !== afternoonCount(people.length) || inp.afternoon.some((x) => inp.sunday.includes(x)))
    throw new Error("เลือกคนหยุดวันอาทิตย์และคนกะบ่ายให้ครบ และต้องไม่ซ้ำกัน");
  const roleOf = (id: string): RoleKey => (inp.sunday.includes(id) ? "sun" : inp.afternoon[0] === id ? "wed" : inp.afternoon[1] === id ? "fri" : "mon");
  const warnings: string[] = [];
  const notes: string[] = [];

  // ค้นหารอบแรกแบบเร็ว ถ้าคนยังไม่ครบทุกวันค่อยเปิดทางเลือกเพิ่ม
  let found: { cost: number; picks: Cand[] } | null = null;
  const plain = people.map((p) => candidates(inp, p.id, roleOf(p.id), 160, false));
  for (const [tweak, limit] of [[false, 40], [false, 160], [true, 1500]] as const) {
    const lists = tweak ? people.map((p) => candidates(inp, p.id, roleOf(p.id), limit, true)) : plain;
    const empty = people.find((_, i) => !lists[i].length);
    if (empty) throw new Error(`จัดของ ${empty.name} ไม่ได้ เพราะกะที่กรอกไว้แล้วขัดกับกฎทำงานไม่เกิน ${MAX_RUN} วันติดกัน ลองเอาติ๊ก "เก็บกะที่กรอกไว้แล้ว" ออก`);
    const quick = combine(lists.map((l) => l.slice(0, Math.min(limit, 160))), dates.length);
    const got = quick && tweak ? improve(quick, lists, dates.length) : quick;
    if (got && (!found || got.cost < found.cost)) found = got;
    if (found && found.cost < YELLOW_COST) break; // คนครบและเหลืองเท่ากัน
  }
  const chosen = found!.picks;
  const grid = people.map((p, i) => Object.fromEntries(painter(inp, p.id, roleOf(p.id))(chosen[i]).map((k, x) => [dates[x], k])) as Days);

  const works = (i: number, d: string) => isWork(grid[i][d]) && !inp.leave?.has(`${people[i].id}|${d}`);
  const gapOf = (d: string, skip = -1) => {
    const n = { D: 0, A: 0, N: 0 };
    people.forEach((_, i) => i !== skip && works(i, d) && n[grid[i][d] as "D"]++);
    return coverGap(n.D, n.A, n.N);
  };

  // วันนักขัตฤกษ์
  const hol = new Set((inp.holidays ?? []).filter((d) => dates.includes(d)));
  const rested = people.map(() => 0);
  const offs = (i: number) => dates.filter((d) => !isWork(grid[i][d])).length; // คนที่เดือนนี้หยุดน้อยกว่าได้หยุดก่อน
  for (const d of [...hol].sort()) {
    people.forEach((p, i) => {
      if (inp.kept[p.id]?.[d]) return;
      if (grid[i][d] === "Y") {
        grid[i][d] = "H";
        notes.push(`${p.name}: หยุดเหลืองตรงวันนักขัตฤกษ์ วันที่ ${Number(d.slice(8))} (ไม่ชดเชย)`);
      }
    });
    if (inp.restOnHoliday) {
      const order = people.map((_, i) => i).filter((i) => works(i, d) && !inp.kept[people[i].id]?.[d]).sort((a, b) => rested[a] - rested[b] || offs(a) - offs(b) || a - b);
      for (const i of order)
        if (!gapOf(d, i)) {
          grid[i][d] = "H";
          rested[i]++;
        }
    }
    people.forEach((p, i) => {
      if (grid[i][d] !== "R" || inp.kept[p.id]?.[d]) return;
      const next = dates.find((x) => x > d && !hol.has(x) && works(i, x) && !inp.kept[p.id]?.[x] && !gapOf(x, i));
      if (next) {
        grid[i][next] = "H";
        notes.push(`${p.name}: หยุดแดงตรงวันนักขัตฤกษ์ วันที่ ${Number(d.slice(8))} ชดเชยให้วันที่ ${Number(next.slice(8))}`);
      } else warnings.push(`${p.name}: หยุดแดงตรงวันนักขัตฤกษ์ วันที่ ${Number(d.slice(8))} ยังหาวันชดเชยในเดือนนี้ไม่ได้ ต้องชดเชยเดือนถัดไป`);
    });
  }

  const gaps = dates.flatMap((date) => {
    const text = gapOf(date);
    return text ? [{ date, text }] : [];
  });
  // ดึกแล้วลงเช้าโดยหยุดแค่วันเดียว (มีได้เฉพาะช่วงเปลี่ยนวันหยุดต้นเดือน)
  people.forEach((p, i) => {
    dates.forEach((d) => {
      const at = (x: string) => grid[i][x] ?? inp.history[p.id]?.[x];
      if (grid[i][d] === "D" && !inp.kept[p.id]?.[d] && !isWork(at(addDays(d, -1))) && at(addDays(d, -2)) === "N") warnings.push(`${p.name}: ลงจากดึกเป็นเช้าวันที่ ${Number(d.slice(8))} โดยหยุดแค่ 1 วัน`);
    });
  });

  const count = (i: number, k: Kind) => dates.filter((d) => grid[i][d] === k).length;
  const yellows = people.map((_, i) => count(i, "Y"));
  if (new Set(yellows).size > 1) warnings.push(`หยุดเหลืองยังไม่เท่ากันทุกคน: ${people.map((p, i) => `${p.name} ${yellows[i]}`).join(" · ")} (มักเกิดจากกะที่กรอกไว้แล้ว ลองแก้หรือจัดใหม่ทั้งเดือน)`);
  return {
    plans: people.map((p, i) => ({
      id: p.id,
      name: p.name,
      role: roleOf(p.id),
      days: grid[i],
      settled: dates[chosen[i].join] ?? null,
      red: count(i, "R"),
      yellow: count(i, "Y"),
      holiday: count(i, "H"),
      sundays: dates.filter((d) => weekday(d) === 0 && !isWork(grid[i][d])).length,
      D: count(i, "D"),
      A: count(i, "A"),
      N: count(i, "N"),
    })),
    gaps,
    warnings,
    notes,
  };
}

/** ผลจัดกะ → รายการแก้ไขในตาราง (ข้ามช่องที่กรอกไว้แล้ว) · มาทำงานวันนักขัตฤกษ์ = ติดเครื่องหมาย HOL ให้ได้สิทธิ์ทำงานวันหยุด */
export function rotationChanges(res: RotationResult, codes: RotationCodes, kept: Record<string, Days>, holidays: string[]): Change[] {
  const hol = new Set(holidays);
  return res.plans.flatMap((p) =>
    Object.entries(p.days)
      .filter(([d]) => !kept[p.id]?.[d])
      .map(([d, k]) => ({ user_id: p.id, work_date: d, cell: { shift_code: codes[k], holiday_work: isWork(k) && hol.has(d) ? ("HOL" as const) : null, is_volunteer: false } })),
  );
}
