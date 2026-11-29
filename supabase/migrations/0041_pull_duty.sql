-- =====================================================================
-- 0041 (ผู้ใช้ขอ 28 พ.ย. 2569): มอบหมายงานพิเศษในหน้าผังตำแหน่ง เช่น "เปลี่ยน CT 4งา"
--   หัวหน้ากดปุ่มมอบหมาย → แตะชื่อคน → บันทึก → ชื่อคนนั้นมีป้ายงานพิเศษ (เฉพาะวัน/ผลัดนั้น)
--   รายการงานพิเศษเพิ่ม/แก้ได้ที่ ตั้งค่าตัวเลือก → งานพิเศษ (Pull)
-- ถอดกลับ: drop function public.set_pull_duty(uuid[], text); alter table public.pull_bookings drop column duty;
--          delete from public.dropdown_options where category = 'pull_duty';
-- =====================================================================

alter table public.pull_bookings add column duty text check (duty is null or char_length(duty) between 1 and 50);

insert into public.dropdown_options (category, value, label, sort_order, extra)
values ('pull_duty', 'CT4_FORK', 'เปลี่ยน CT 4งา', 1, '{}')
on conflict (category, value) do nothing;

-- ตั้ง/ล้างงานพิเศษของหลายคนพร้อมกัน (p_duty = ชื่องานพิเศษที่เปิดใช้อยู่ · null = ล้าง)
create function public.set_pull_duty(p_ids uuid[], p_duty text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  b public.pull_bookings;
  v_duty text := nullif(btrim(coalesce(p_duty, '')), '');
  n integer := 0;
begin
  if (select auth.uid()) is null then
    raise exception 'กรุณาเข้าสู่ระบบ';
  end if;
  if coalesce(array_length(p_ids, 1), 0) > 500 then
    raise exception 'เลือกได้ครั้งละไม่เกิน 500 คน';
  end if;
  if v_duty is not null and not exists (
    select 1 from public.dropdown_options o where o.category = 'pull_duty' and o.label = v_duty and o.is_active
  ) then
    raise exception 'ไม่พบงานพิเศษ "%" ในตั้งค่าตัวเลือก', v_duty;
  end if;
  for b in select * from public.pull_bookings where id = any (coalesce(p_ids, '{}')) loop
    if b.status <> 'booked' then
      raise exception 'มีรายการที่ถูกยกเลิกการจองแล้ว กรุณารีเฟรชหน้า';
    end if;
    if not public.can_supervise_warehouse(b.to_warehouse_id) then
      raise exception 'มอบหมายงานได้เฉพาะคลังที่คุณดูแล';
    end if;
    if b.work_date < public.pull_today() then
      raise exception 'วันที่ผ่านไปแล้ว มอบหมายงานไม่ได้';
    end if;
    if b.duty is distinct from v_duty then
      update public.pull_bookings set duty = v_duty where id = b.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

revoke all on function public.set_pull_duty(uuid[], text) from public, anon;
grant execute on function public.set_pull_duty(uuid[], text) to authenticated;
