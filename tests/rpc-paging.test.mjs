// กันยอดรายงานขาด: Supabase ส่งครั้งละไม่เกิน 1,000 แถว รายงาน OT และการเข้างานของคลังใหญ่มีมากกว่านั้น (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { PERSON_DAY_ORDER, fetchRpcAll } from "../src/lib/fetch-pages.ts";

const PEOPLE = 139, DAYS = 31;
const pad = (n) => String(n).padStart(2, "0");
const all = Array.from({ length: PEOPLE }, (_, p) =>
  Array.from({ length: DAYS }, (_, d) => ({ user_id: `u${p}`, employee_code: `T${1000 + p}`, position: p % 5 ? `ตำแหน่ง ${p % 5}` : null, work_date: `2026-12-${pad(d + 1)}`, ot_hours: (p + d) % 4 })),
).flat();

// เซิร์ฟเวอร์จำลอง: เรียงตาม order ตัดตาม offset/limit และไม่เกิน 1,000 แถวเหมือนของจริง
function server(rows, failAt = Infinity) {
  const calls = [];
  const fetch = async (input) => {
    const q = new URL(String(input)).searchParams;
    calls.push({ order: q.get("order"), offset: Number(q.get("offset") ?? 0) });
    if (calls.length >= failAt) return new Response(JSON.stringify({ message: "boom" }), { status: 500, headers: { "content-type": "application/json" } });
    const cols = (q.get("order") ?? "").split(",").filter(Boolean).map((c) => c.split(".")[0]);
    const sorted = [...rows].sort((a, b) => {
      for (const c of cols) {
        if (a[c] === b[c]) continue;
        if (a[c] === null) return 1; // ค่าว่างอยู่ท้าย (ค่าเริ่มต้นของ PostgreSQL)
        if (b[c] === null) return -1;
        return a[c] < b[c] ? -1 : 1;
      }
      return 0;
    });
    const from = Number(q.get("offset") ?? 0);
    const body = sorted.slice(from, from + Math.min(Number(q.get("limit") ?? 1000), 1000));
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { calls, client: createClient("http://localhost:1", "test", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch } }) };
}
const hours = (rows) => rows.reduce((s, r) => s + r.ot_hours, 0);

test("รายงาน OT: ได้ครบทุกคนทุกวัน ชั่วโมงรวมตรง ไม่ซ้ำ (เกิน 1,000 แถว)", async () => {
  const s = server(all);
  const plain = await s.client.rpc("warehouse_ot", {});
  assert.equal(plain.data.length, 1000, "เรียกแบบเดิมโดนตัดที่ 1,000 แถว");
  const got = await fetchRpcAll(s.client, "warehouse_ot", {}, PERSON_DAY_ORDER);
  assert.equal(got.length, PEOPLE * DAYS);
  assert.equal(new Set(got.map((r) => `${r.user_id}|${r.work_date}`)).size, PEOPLE * DAYS);
  assert.equal(new Set(got.map((r) => r.user_id)).size, PEOPLE);
  assert.equal(hours(got), hours(all));
  assert.equal(got.at(-1).position, null, "คนที่ไม่มีตำแหน่งอยู่ท้ายเหมือนเดิม");
  assert.ok(s.calls.slice(1).every((c) => c.order === "position.asc,employee_code.asc,user_id.asc,work_date.asc"));
});

test("รายงานที่แถวน้อย: เรียกฐานข้อมูลครั้งเดียวเหมือนเดิม และพอดี 1,000 แถวก็ครบ", async () => {
  const few = server(all.slice(0, 139));
  assert.equal((await fetchRpcAll(few.client, "warehouse_travel", {}, ["user_id"])).length, 139);
  assert.equal(few.calls.length, 1);
  assert.equal((await fetchRpcAll(server(all.slice(0, 1000)).client, "warehouse_ot", {}, PERSON_DAY_ORDER)).length, 1000);
  assert.deepEqual(await fetchRpcAll(server([]).client, "warehouse_ot", {}, PERSON_DAY_ORDER), []);
});

test("หน้าหลังดึงไม่สำเร็จ: แจ้งข้อผิดพลาด ไม่คืนยอดบางส่วน", async () => {
  await assert.rejects(fetchRpcAll(server(all, 3).client, "warehouse_ot", {}, PERSON_DAY_ORDER), { message: "boom" });
});

test("สรุปการเข้างานทั้งเดือน (ดึงพร้อมกัน 2 หน้า): ครบทุกคนทุกวัน เรียงเหมือนดึงทีละหน้า", async () => {
  const one = await fetchRpcAll(server(all).client, "warehouse_attendance", {}, PERSON_DAY_ORDER);
  const s = server(all);
  const two = await fetchRpcAll(s.client, "warehouse_attendance", {}, PERSON_DAY_ORDER, 2);
  assert.equal(two.length, PEOPLE * DAYS);
  assert.deepEqual(two, one);
  assert.equal(s.calls.length, 5, "ไม่เรียกฐานข้อมูลเกินจำเป็น");
  await assert.rejects(fetchRpcAll(server(all, 4).client, "warehouse_attendance", {}, PERSON_DAY_ORDER, 2), { message: "boom" });
});

test("ทุกจุดที่เรียก warehouse_ot / warehouse_attendance ต้องดึงครบทุกหน้า หรือดึงเฉพาะคนเดียว", () => {
  const files = readdirSync("src", { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f));
  let seen = 0;
  for (const f of files) {
    const text = readFileSync(join("src", f), "utf8");
    for (const m of text.matchAll(/\.rpc\(\s*"warehouse_(ot|attendance)"(?:(?!\.rpc\()[^;])*/g)) {
      seen++;
      assert.match(m[0], /\.range\(|\.eq\("user_id"/, `${f}: ${m[0].slice(0, 120)}`);
    }
  }
  assert.ok(seen >= 6, `พบ ${seen} จุด`);
});
