// ทดสอบว่าใครอยู่ในตารางกะ: คนลาออกไม่แสดง ยกเว้นดูย้อนหลังช่วงที่ยังทำงานอยู่
import { test } from "node:test";
import assert from "node:assert/strict";
import { onRoster } from "../src/lib/roster.ts";

const act = { status: "active", resigned_date: null, exclude_from_shift: false };
const res = { status: "resigned", resigned_date: "2026-11-15", exclude_from_shift: false };

test("ทำงานอยู่: แสดง · ตั้งไม่แสดงในตารางกะ = ซ่อน เว้นแต่มีกะอยู่แล้ว", () => {
  assert.equal(onRoster(act, "2026-11-30", false), true);
  assert.equal(onRoster({ ...act, exclude_from_shift: true }, "2026-11-30", false), false);
  assert.equal(onRoster({ ...act, exclude_from_shift: true }, "2026-11-30", true), true);
});

test("ลาออกแล้ว: ไม่อยู่ในตารางกะเดือนที่ลาออกและหลังจากนั้น แม้มีกะค้างอยู่ · ดูย้อนหลังเดือนก่อนลาออกได้", () => {
  assert.equal(onRoster(res, "2026-11-30", true), false, "เดือนที่ลาออก");
  assert.equal(onRoster(res, "2026-12-31", false), false, "เดือนถัดไป");
  assert.equal(onRoster(res, "2026-10-31", true), true, "ต.ค. ยังทำงานอยู่ทั้งเดือน");
  assert.equal(onRoster(res, "2026-10-31", false), false, "ไม่มีกะ = ไม่ต้องแสดง");
  assert.equal(onRoster({ ...res, resigned_date: null }, "2026-10-31", true), false, "ไม่รู้วันลาออก = ซ่อน");
});
