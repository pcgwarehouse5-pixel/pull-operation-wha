// ลิงก์รูปชั่วคราว: ใช้ซ้ำได้ภายใน 30 นาที ขอเฉพาะที่ขาด และไม่จำผลที่ขอไม่สำเร็จ
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { forgetSignedUrls, signedUrls } from "../src/lib/signed-urls.ts";

let calls, t;
const now = () => t;
const sign = async (paths, ttl) => {
  calls.push(paths);
  assert.equal(ttl, 3600);
  return { data: paths.map((p) => (p === "bad" ? { path: p, signedUrl: "" } : { path: p, signedUrl: `${p}?n=${calls.length}` })) };
};
beforeEach(() => { forgetSignedUrls(); calls = []; t = 1_000_000; });

test("เปิดซ้ำใช้ลิงก์เดิม · ขอเพิ่มเฉพาะรูปที่ยังไม่มี · ที่เก็บคนละอันไม่ปนกัน", async () => {
  assert.deepEqual([...await signedUrls("avatars", ["a", "b", "a"], sign, now)], [["a", "a?n=1"], ["b", "b?n=1"]]);
  t += 29 * 60_000;
  const again = await signedUrls("avatars", ["a", "b", "c"], sign, now);
  assert.equal(again.get("a"), "a?n=1");
  assert.equal(again.get("c"), "c?n=2");
  await signedUrls("announcements", ["a"], sign, now);
  assert.deepEqual(calls, [["a", "b"], ["c"], ["a"]]);
});

test("ครบ 30 นาทีขอลิงก์ใหม่ก่อนหมดอายุ", async () => {
  await signedUrls("avatars", ["a"], sign, now);
  t += 30 * 60_000;
  assert.equal((await signedUrls("avatars", ["a"], sign, now)).get("a"), "a?n=2");
});

test("ขอไม่สำเร็จ: ไม่มีในผลลัพธ์ และครั้งหน้าขอใหม่", async () => {
  assert.equal((await signedUrls("avatars", ["bad"], sign, now)).size, 0);
  assert.equal((await signedUrls("avatars", ["bad"], async () => ({ data: null }), now)).size, 0);
  await signedUrls("avatars", ["bad"], sign, now);
  assert.equal(calls.length, 2);
  assert.equal((await signedUrls("avatars", [], sign, now)).size, 0);
});
