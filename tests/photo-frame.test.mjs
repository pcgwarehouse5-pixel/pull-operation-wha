// ทดสอบกรอบรูปพนักงาน (ซูม/จุดยึด ที่เก็บในชื่อไฟล์) — ข้อมูลสมมติ
import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_FRAME, START_FRAME, frameSrcRect, frameStyle, frameTag, normFrame, photoFrame } from "../src/lib/photo-frame.ts";

const UID = "00000000-0000-0000-0000-0000000000a1";

test("อ่านกรอบจากชื่อไฟล์และจากลิงก์ชั่วคราว", () => {
  assert.deepEqual(photoFrame(`${UID}/a1b2c3d4e5f6.f24-53-50.webp`), { z: 2.4, ox: 53, oy: 50 });
  assert.deepEqual(photoFrame(`https://x.supabase.co/storage/v1/object/sign/avatars/${UID}/a1b2c3d4e5f6.f18-50-0.jpg?token=abc.def`), { z: 1.8, ox: 50, oy: 0 });
  assert.deepEqual(photoFrame(`${UID}/a1b2c3d4e5f6.webp`), NO_FRAME, "รูปเก่าไม่มีแท็ก = เต็มรูป");
  assert.deepEqual(photoFrame(null), NO_FRAME);
  assert.deepEqual(photoFrame(`${UID}/x.f99-200-50.webp`), { z: 3, ox: 100, oy: 50 }, "ค่าเกินช่วงถูกบีบให้อยู่ในช่วง");
});

test("เขียนแท็กแล้วอ่านกลับได้ค่าเดิม · ชื่อไฟล์ผ่านเงื่อนไขของฐานข้อมูล", () => {
  for (const f of [START_FRAME, NO_FRAME, { z: 2.6, ox: 0, oy: 100 }, { z: 1.25, ox: 33.4, oy: 7.6 }]) {
    const name = `${UID}/a1b2c3d4e5f6${frameTag(f)}.webp`;
    assert.match(name, /^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,80}$/, "profiles_avatar_path_check");
    assert.deepEqual(photoFrame(name), normFrame(f));
  }
  assert.equal(frameTag({ z: 1, ox: 50, oy: 50 }), ".f10-50-50");
});

test("สไตล์บนจอ: ซูม 1 เท่าไม่ต้องขยาย", () => {
  assert.deepEqual(frameStyle(NO_FRAME), { objectFit: "cover" });
  assert.deepEqual(frameStyle({ z: 2, ox: 50, oy: 30 }), { objectFit: "cover", transform: "scale(2)", transformOrigin: "50% 30%" });
});

test("ภาพที่บันทึก (canvas) ตัดส่วนเดียวกับที่เห็นบนจอ", () => {
  // จอ: ขยาย 2 เท่ารอบจุด (50%, 30%) → เห็นช่วง x 25–75%, y 15–65%
  assert.deepEqual(frameSrcRect({ z: 2, ox: 50, oy: 30 }, 360, 360), { sx: 90, sy: 54, sw: 180, sh: 180 });
  assert.deepEqual(frameSrcRect(NO_FRAME, 360, 360), { sx: 0, sy: 0, sw: 360, sh: 360 });
  // จุดยึดชิดขอบ: ขอบนั้นอยู่กับที่
  const r = frameSrcRect({ z: 3, ox: 0, oy: 100 }, 300, 300);
  assert.deepEqual(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * 1000) / 1000])), { sx: 0, sy: 200, sw: 100, sh: 100 });
  // รูปไม่จัตุรัส: ตัดกลางก่อนเหมือน object-fit: cover
  assert.deepEqual(frameSrcRect(NO_FRAME, 400, 200), { sx: 100, sy: 0, sw: 200, sh: 200 });
});
