-- =====================================================================
-- 0059 เมนูคะแนนทีมโหลดของหัวหน้าทีมโหลดที่ตำแหน่งไม่ใช่ Team Load (เช่น CT, RT)
--   ข้อมูลจริง 25 ธ.ค. 2569: หัวหน้าทีมโหลด 7 คนมีคะแนน แต่เมนูไม่ขึ้น เพราะเมนูดูจากตำแหน่งอย่างเดียว
--   ฟังก์ชันนี้ตอบแค่ว่า "ฉันมีคะแนนการโหลดไหม" · เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม
--   ย้อนกลับ: drop function public.has_loading_score();
-- =====================================================================
create function public.has_loading_score() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ops_loading_scores s where s.user_id = (select auth.uid()))
     and public.my_role() is not null
$$;
revoke all on function public.has_loading_score() from public, anon, authenticated;
grant execute on function public.has_loading_score() to authenticated;
