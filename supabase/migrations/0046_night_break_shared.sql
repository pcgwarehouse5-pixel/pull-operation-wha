-- =====================================================================
-- 0046 เวลาพักผลัดดึกแบบใหม่ (ผู้ใช้กำหนด 8 ธ.ค. 2569)
--   ผลัดดึก: ทุกคนพักรวมพร้อมกัน 00:00–00:30 (รอบเดียว) + รอบหลักที่หัวหน้าเลือกให้แต่ละคน 02:00 / 03:00 / 04:00
--   ตัวเลือก pull_break_time: value = รอบหลัก · extra.before / before_end = พักรวม (แก้ได้ที่ ตั้งค่าตัวเลือก → เวลาพัก (Pull))
--   ตัวเลือกผลัดดึกเดิม (23:30→02:00 · 00:00→03:00 · 00:30→04:00) ปิดใช้ แต่ไม่ลบ (ประวัติวันก่อนๆ ยังอ่านได้)
--   รายการจองผลัดดึกตั้งแต่วันนี้ที่ตั้งเวลาพักแบบเดิมไว้ ย้ายไปรอบหลักเดิมของคนนั้น (รอบ 2 เดิม): 23:30→02:00 · 00:00→03:00 · 00:30→04:00
-- รันซ้ำได้
-- =====================================================================

insert into public.dropdown_options (category, value, label, sort_order, is_active, extra) values
  ('pull_break_time', '02:00', 'พัก 02:00', 21, true, '{"shift":"night","before":"00:00","before_end":"00:30"}'),
  ('pull_break_time', '03:00', 'พัก 03:00', 22, true, '{"shift":"night","before":"00:00","before_end":"00:30"}'),
  ('pull_break_time', '04:00', 'พัก 04:00', 23, true, '{"shift":"night","before":"00:00","before_end":"00:30"}')
on conflict (category, value) do update
  set extra = excluded.extra, is_active = true, sort_order = excluded.sort_order, label = excluded.label;

update public.dropdown_options
set is_active = false
where category = 'pull_break_time' and value in ('23:30', '00:00', '00:30') and extra ->> 'shift' = 'night';

update public.pull_bookings b
set break_time = v.new_time::time
from (values ('23:30', '02:00'), ('00:00', '03:00'), ('00:30', '04:00')) as v(old_time, new_time)
where b.shift = 'night' and b.status = 'booked' and b.work_date >= public.pull_today()
  and to_char(b.break_time, 'HH24:MI') = v.old_time;

-- แจ้งพนักงานพร้อมพักรวม (ถ้ามี) เช่น "เวลาพักของคุณ: พักรวม 00:00–00:30 และพัก 02:00"
create or replace function public.set_pull_break(p_id uuid, p_time text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.pull_bookings;
  v_new time;
  v_to text;
  v_second text;
  v_note text;
  v_before text;
  v_before_end text;
begin
  select * into b from public.pull_bookings where id = p_id;
  if b.id is null or b.status <> 'booked' then
    raise exception 'ไม่พบรายการจองนี้';
  end if;
  if not public.can_supervise_warehouse(b.to_warehouse_id) then
    raise exception 'ตั้งเวลาพักได้เฉพาะคลังที่จอง';
  end if;
  if b.work_date < public.pull_today() then
    raise exception 'วันที่ผ่านไปแล้ว แก้เวลาพักไม่ได้';
  end if;
  if p_time is not null and btrim(p_time) <> '' and btrim(p_time) !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'เวลาพักไม่ถูกต้อง (ใช้รูปแบบ HH:MM)';
  end if;
  v_new := case when p_time is null or btrim(p_time) = '' then null else btrim(p_time)::time end;
  if v_new is not distinct from b.break_time then
    return; -- ค่าเดิม ไม่ต้องบันทึกหรือแจ้งซ้ำ
  end if;
  update public.pull_bookings set break_time = v_new where id = p_id;
  if v_new is not null then
    select nullif(o.extra ->> 'second', ''), nullif(o.extra ->> 'second_note', ''),
           nullif(o.extra ->> 'before', ''), nullif(o.extra ->> 'before_end', '')
      into v_second, v_note, v_before, v_before_end
    from public.dropdown_options o
    where o.category = 'pull_break_time' and o.value = to_char(v_new, 'HH24:MI') and o.is_active
      and coalesce(o.extra ->> 'shift', b.shift) = b.shift
    limit 1;
    select code into v_to from public.warehouses where id = b.to_warehouse_id;
    perform public.notify(b.user_id, 'pull_break',
      'เวลาพักของคุณ: '
        || coalesce('พักรวม ' || v_before || coalesce('–' || v_before_end, '') || ' และ ', '')
        || 'พัก ' || to_char(v_new, 'HH24:MI')
        || coalesce(' และ ' || v_second || coalesce(' (' || v_note || ')', ''), ''),
      public.pull_round_th(b.work_date, b.shift) || ' · คลัง ' || v_to || ' · ' || b.skill_name,
      '/my-position', 'pull_break:' || p_id || ':' || extract(epoch from clock_timestamp())::text);
  end if;
end $$;
revoke execute on function public.set_pull_break(uuid, text) from public, anon;
grant execute on function public.set_pull_break(uuid, text) to authenticated;

-- ---------- ตรวจผล (ควรได้ true ทุกบรรทัด) ----------
select 'ผลัดดึกมีรอบหลัก 02:00 / 03:00 / 04:00 พร้อมพักรวม 00:00–00:30' as check_name,
       (select count(*) from public.dropdown_options
         where category = 'pull_break_time' and is_active and extra ->> 'shift' = 'night'
           and value in ('02:00', '03:00', '04:00') and extra ->> 'before' = '00:00' and extra ->> 'before_end' = '00:30') = 3 as ok
union all
select 'ตัวเลือกผลัดดึกเดิมปิดแล้ว',
       not exists (select 1 from public.dropdown_options
         where category = 'pull_break_time' and is_active and extra ->> 'shift' = 'night' and value in ('23:30', '00:00', '00:30'))
union all
select 'จองผลัดดึกตั้งแต่วันนี้ไม่มีเวลาพักแบบเดิม',
       not exists (select 1 from public.pull_bookings
         where shift = 'night' and status = 'booked' and work_date >= public.pull_today()
           and to_char(break_time, 'HH24:MI') in ('23:30', '00:00', '00:30'));
