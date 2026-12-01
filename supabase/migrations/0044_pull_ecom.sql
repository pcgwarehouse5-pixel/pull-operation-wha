-- =====================================================================
-- 0044 (ผู้ใช้ขอ 1 ธ.ค. 2569): Pull Operation ขึ้น Remark "แผน ECOM" เตือนคนที่จะจอง
--   คนที่ดึงคนเข้าคลัง p_to_wh ได้ (เงื่อนไขเดียวกับ pull_pool) เห็นว่าวันนั้นใครมีแผนงาน ECOM
--   ทุกคลังในหน่วยงานเดียวกัน (คลัง 32 เห็นแผนของคลัง 5 · หน้าร้านไม่เห็น) · รวมเดือนที่ยังเป็นร่าง เพราะใช้วางแผนล่วงหน้า
--   เตือนอย่างเดียว ไม่กันการจอง · อ่านอย่างเดียว ไม่แก้ตารางหรือข้อมูลเดิม
-- ถอดกลับ: drop function public.pull_ecom(uuid, date);
-- =====================================================================

create function public.pull_ecom(p_to_wh uuid, p_date date)
returns table (user_id uuid, task text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.can_supervise_warehouse(p_to_wh) then
    raise exception 'ไม่มีสิทธิ์ดูคลังกลางของคลังนี้';
  end if;
  if not public.unit_has_module(p_to_wh, 'pull') then
    raise exception 'คลังนี้ไม่ได้ใช้ระบบดึงคน';
  end if;
  return query
  select e.user_id, e.task
  from public.shift_ecom e
  join public.profiles p on p.id = e.user_id and p.status = 'active'
  join public.warehouses w on w.id = p.warehouse_id and w.is_active
    and w.unit_id = (select tw.unit_id from public.warehouses tw where tw.id = p_to_wh)
  where e.work_date = p_date
  order by e.user_id;
end $$;

revoke execute on function public.pull_ecom(uuid, date) from public, anon;
grant execute on function public.pull_ecom(uuid, date) to authenticated;
