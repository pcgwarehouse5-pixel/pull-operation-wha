// กติกาไฟล์แนบ: ขนาดที่รับ การย่อ และเพดานต้องไม่เกินที่เก็บไฟล์จริง (migration 0054)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { attachProblem, fitSize, IMAGE_RULES, MAX_ORIGINAL_IMAGE, MAX_PDF, shrinkSteps } from "../src/lib/upload-rules.ts";

const MB = 1024 * 1024;

test("ย่อพอดีกรอบ คงสัดส่วน ไม่ขยายภาพเล็ก", () => {
  assert.deepEqual(fitSize(4000, 3000, 1600, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fitSize(3000, 4000, 1600, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(fitSize(800, 600, 1600, 1600), { width: 800, height: 600 });
  assert.deepEqual(fitSize(9000, 1, 1600, 1600), { width: 1600, height: 1 });
});

test("ลดความคมชัดก่อน แล้วค่อยลดขนาด และไม่ต่ำกว่า 0.5", () => {
  for (const r of Object.values(IMAGE_RULES)) {
    const s = shrinkSteps(r.quality);
    assert.deepEqual(s[0], { quality: r.quality, scale: 1 });
    for (let i = 1; i < s.length; i++) {
      assert.ok(s[i].quality <= s[i - 1].quality && s[i].scale <= s[i - 1].scale);
      assert.ok(s[i].quality >= 0.5);
    }
    assert.ok(r.target < r.hard);
  }
});

test("ไฟล์แนบใบลา: รูป 15 MB / PDF 3 MB / ชนิดอื่นไม่รับ", () => {
  assert.equal(attachProblem({ type: "image/jpeg", size: MAX_ORIGINAL_IMAGE }), null);
  assert.equal(attachProblem({ type: "image/jpeg", size: MAX_ORIGINAL_IMAGE + 1 }), "imageSize");
  assert.equal(attachProblem({ type: "application/pdf", size: MAX_PDF }), null);
  assert.equal(attachProblem({ type: "application/pdf", size: MAX_PDF + 1 }), "pdfSize");
  assert.equal(attachProblem({ type: "image/svg+xml", size: 10 }), "type");
  assert.equal(attachProblem({ type: "", size: 10 }), "type");
});

test("เพดานในแอปไม่เกินที่เก็บไฟล์ในฐานข้อมูล", () => {
  const sql = fs.readFileSync(new URL("../supabase/migrations/0054_upload_limits.sql", import.meta.url), "utf8");
  const limit = (id) => {
    const m = sql.match(new RegExp(`file_size_limit = ([\\d *]+) where id = '${id}'`));
    return m[1].split("*").reduce((a, b) => a * Number(b), 1);
  };
  assert.equal(limit("leave-attachments"), 3 * MB);
  assert.ok(IMAGE_RULES.leave.hard <= limit("leave-attachments") && MAX_PDF <= limit("leave-attachments"));
  assert.ok(IMAGE_RULES.announcement.hard <= limit("announcements"));
  assert.ok(IMAGE_RULES.avatar.hard <= limit("avatars"));
});
