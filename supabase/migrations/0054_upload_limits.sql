-- 0054: เพดานขนาดไฟล์ของที่เก็บไฟล์ ให้ตรงกับการย่อภาพในแอป (src/lib/upload-rules.ts)
-- ต้องรันหลังเว็บรุ่นที่ย่อใบรับรองแพทย์ขึ้นจริงแล้วเท่านั้น (รุ่นเก่าส่งรูปเต็มขนาดได้ถึง 5 MB) · ไฟล์เดิมไม่ถูกแตะ
do $$
begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets set file_size_limit = 3 * 1024 * 1024 where id = 'leave-attachments'; -- รูป ≤ 1 MB, PDF ≤ 3 MB
    update storage.buckets set file_size_limit = 1024 * 1024 where id = 'announcements';
    update storage.buckets set file_size_limit = 300 * 1024 where id = 'avatars';
  end if;
end $$;
