// ทดสอบเวลา Ecom ฝั่งหน้าจอ (กติกาเดียวกับ set_ecom_worktimes ในฐานข้อมูล)
import { test } from "node:test";
import assert from "node:assert/strict";
import { canLogEcom, minutesOf, resolveEcom, toRange } from "../src/lib/ecom-time.ts";

const D = "2026-12-20";
const day = (ranges) => resolveEcom(ranges.map(([from, to]) => ({ from, to })), D, `${D}T07:55:40+07:00`, `${D}T17:05:00+07:00`);
const night = (ranges) => resolveEcom(ranges.map(([from, to]) => ({ from, to })), D, `${D}T19:50:00+07:00`, "2026-12-21T05:10:00+07:00");

test("แปลงเวลาและรวมนาที: กะเช้า กะดึกข้ามเที่ยงคืน", () => {
  const a = day([["13:00", "15:00"], ["16:00", "16:30"]]);
  assert.equal(a.error, null);
  assert.equal(minutesOf(a.rows), 150);
  assert.deepEqual(toRange(a.rows[0]), { from: "13:00", to: "15:00" });
  const b = night([["23:00", "01:30"], ["02:00", "03:00"]]);
  assert.deepEqual(b.rows.map((r) => r.start_at), ["2026-12-20T16:00:00.000Z", "2026-12-20T19:00:00.000Z"]);
  assert.equal(minutesOf(b.rows), 210);
  assert.equal(day([["07:55", "09:00"]]).error, null);
  assert.deepEqual(day([]), { rows: [], error: null });
});

test("กันกรอกผิดเหมือนฐานข้อมูล", () => {
  for (const r of [["16:00", "17:30"], ["07:00", "09:00"], ["15:00", "13:00"]]) assert.equal(day([r]).error, "window");
  assert.equal(day([["13:00", "15:00"], ["14:00", "16:00"]]).error, "overlap");
  for (const r of [["13:00", ""], ["", "13:00"], ["25:00", "26:00"], ["13:00", "13:00"]]) assert.equal(day([r]).error, "need");
  assert.equal(resolveEcom([{ from: "13:00", to: "14:00" }], D, null, `${D}T17:00:00+07:00`).error, "noIn");
});

test("ใครเห็นช่องติ๊ก: คลังและตำแหน่งตามค่าตั้งค่า", () => {
  const rule = { warehouses: "WH5", fill: "RT, OP", check: "Checker Receive, Checker Dispatch" };
  assert.ok(canLogEcom(rule, "WH5", "Checker Receive"));
  assert.ok(canLogEcom(rule, "WH5", " Checker Dispatch "));
  for (const [w, p] of [["WH32", "Checker Receive"], ["WH5", "RT"], ["WH5", null], [null, "Checker Receive"], ["WH5", "Checker Ecommerce"]]) assert.ok(!canLogEcom(rule, w, p));
  for (const bad of [null, undefined, "x", {}]) assert.ok(!canLogEcom(bad, "WH5", "Checker Receive"));
});
