-- =====================================================================
-- 0047 (ผู้ใช้ขอ 9 ธ.ค. 2569): ใช้คนร่วมกันระหว่างคลังในหน่วยงานเดียวกัน (WH5 + WH32)
--   หัวหน้างาน/แอดมินคลัง "ดู" ความต้องการและการจองของคลังอื่นในหน่วยงานเดียวกันที่ใช้ระบบดึงคนได้ (อ่านอย่างเดียว)
--   เช่น หัวหน้าคลัง 5 เห็นว่าคลัง 32 ต้องการกี่คน จองใครไปแล้ว · หัวหน้าคลัง 32 เห็นของคลัง 5
--   การจอง/ยกเลิก/กรอกยอดงาน/ตั้งค่า ยังทำได้เฉพาะคลังที่ตัวเองดูแล (book_pull, cancel_pull_booking, save_pull_workloads ไม่ได้แก้)
--   หน่วยงานอื่น (เช่น หน้าร้าน) ไม่เห็น
-- ถอดกลับ: รัน 0047 ย้อนด้วยการสร้างฟังก์ชัน pull_requirements / pull_requirement_rows / pull_pool / pull_ecom
--   และ policy pull_bookings_read กลับเป็นแบบเดิม (ตรวจด้วย can_supervise_warehouse) แล้ว drop function public.can_view_pull_warehouse(uuid)
-- =====================================================================

-- ดูข้อมูลดึงคนของคลังนี้ได้ไหม: ดูแลคลังนี้เอง หรือเป็นหัวหน้างาน/แอดมินของคลังอื่นในหน่วยงานเดียวกันที่ใช้ระบบดึงคน
create function public.can_view_pull_warehouse(p_wh uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_supervise_warehouse(p_wh)
    or (
      public.my_role() in ('admin', 'supervisor')
      and public.unit_has_module(p_wh, 'pull')
      and exists (
        select 1
        from public.warehouses t
        join public.warehouses w on w.unit_id = t.unit_id and w.is_active
        where t.id = p_wh and t.is_active and w.id in (select public.my_warehouse_ids())
      )
    )
$$;
revoke execute on function public.can_view_pull_warehouse(uuid) from public, anon;
grant execute on function public.can_view_pull_warehouse(uuid) to authenticated;

-- การจอง: เห็นได้เพิ่ม = คลังปลายทางที่อยู่หน่วยงานเดียวกัน (อ่านอย่างเดียว · แก้ผ่าน RPC เท่านั้นเหมือนเดิม)
drop policy pull_bookings_read on public.pull_bookings;
create policy pull_bookings_read on public.pull_bookings for select to authenticated using (
  user_id = (select auth.uid())
  or (select public.can_supervise_warehouse(to_warehouse_id))
  or (from_warehouse_id is not null and (select public.can_supervise_warehouse(from_warehouse_id)))
  or (select public.can_view_pull_warehouse(to_warehouse_id))
);

create or replace function public.pull_requirement_rows(p_wh uuid, p_date date, p_shift text)
returns table (skill_name text, skill_order integer, workload_type_id uuid, type_name text, type_order integer, unit text,
               volume numeric, hours numeric, per_hour numeric, fte numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_view_pull_warehouse(p_wh) then
    raise exception 'ไม่มีสิทธิ์ดูข้อมูลของคลังนี้';
  end if;
  return query select * from public.pull_requirement_rows_core(p_wh, p_date, p_shift);
end $$;

create or replace function public.pull_requirements(p_wh uuid, p_date date, p_shift text)
returns table (skill_name text, skill_order integer, fte numeric, required integer, complete boolean, missing text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_view_pull_warehouse(p_wh) then
    raise exception 'ไม่มีสิทธิ์ดูข้อมูลของคลังนี้';
  end if;
  return query select * from public.pull_requirements_core(p_wh, p_date, p_shift);
end $$;

-- คลังกลาง: เหมือน 0034 ทุกอย่าง เปลี่ยนเฉพาะการตรวจสิทธิ์เป็น can_view_pull_warehouse
create or replace function public.pull_pool(p_to_wh uuid, p_date date, p_shift text)
returns table (user_id uuid, employee_code text, name text, nickname text, emp_position text, warehouse_id uuid, warehouse_code text,
               shift_code text, start_min integer, status text, reason text, skills text[],
               booking_id uuid, booked_to uuid, booked_to_code text, booked_skill text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_view_pull_warehouse(p_to_wh) then
    raise exception 'ไม่มีสิทธิ์ดูคลังกลางของคลังนี้';
  end if;
  if not public.unit_has_module(p_to_wh, 'pull') then
    raise exception 'คลังนี้ไม่ได้ใช้ระบบดึงคน';
  end if;
  if p_shift is null or p_shift not in ('morning', 'night') then
    raise exception 'กรุณาเลือกกะ';
  end if;
  return query
  select p.id, p.employee_code, btrim(p.first_name_th || ' ' || coalesce(p.last_name_th, '')), p.nickname, p.position,
         p.warehouse_id, w.code, s.shift_code, m.start_min,
         case
           when b.id is not null and b.shift = p_shift and b.to_warehouse_id = p_to_wh then 'booked_here'
           when b.id is not null and b.shift = p_shift then 'busy'
           when b.id is not null then 'unavailable'
           when lv.on_leave then 'unavailable'
           when s.shift_code is null or m.start_min is null or public.pull_shift_of(s.shift_code, p_date) is distinct from p_shift then 'unavailable'
           else 'ready'
         end,
         case
           when b.id is not null and b.shift = p_shift and b.to_warehouse_id = p_to_wh then 'จองเข้าคลังนี้แล้ว'
           when b.id is not null and b.shift = p_shift then 'ถูกจองโดย ' || bw.code
           when b.id is not null then 'จอง' || case when b.shift = 'morning' then 'กะเช้า' else 'กะดึก' end || 'แล้ว · ' || bw.code
           when lv.on_leave then 'ลา'
           when s.shift_code is null then 'ไม่มีกะในวันนี้'
           when m.start_min is null then 'วันหยุด (' || s.shift_code || ')'
           when public.pull_shift_of(s.shift_code, p_date) is distinct from p_shift then
             case when p_shift = 'morning' then 'เข้ากะดึก' else 'เข้ากะเช้า' end
         end,
         coalesce(sk.names, '{}'),
         b.id, b.to_warehouse_id, bw.code, b.skill_name
  from public.profiles p
  join public.warehouses w on w.id = p.warehouse_id and w.is_active
    and w.unit_id = (select tw.unit_id from public.warehouses tw where tw.id = p_to_wh)
  left join public.shift_schedules s on s.user_id = p.id and s.work_date = p_date
  left join lateral (select x.start_min from public.shift_minutes(s.shift_code) x) m on true
  left join lateral (
    select exists (
      select 1 from public.leave_requests l
      where l.user_id = p.id and p_date between l.start_date and l.end_date and l.status in ('pending', 'approved', 'cancel_requested')
    ) as on_leave
  ) lv on true
  left join public.pull_bookings b on b.user_id = p.id and b.work_date = p_date and b.status = 'booked'
  left join public.warehouses bw on bw.id = b.to_warehouse_id
  left join lateral (
    select array_agg(distinct k.name order by k.name) as names
    from public.employee_skills es join public.skills k on k.id = es.skill_id
    where es.user_id = p.id
  ) sk on true
  where p.status = 'active' and p.role in ('employee', 'supervisor')
  order by w.code, m.start_min nulls last, p.employee_code;
end $$;

create or replace function public.pull_ecom(p_to_wh uuid, p_date date)
returns table (user_id uuid, task text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.can_view_pull_warehouse(p_to_wh) then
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

revoke execute on function public.pull_requirement_rows(uuid, date, text), public.pull_requirements(uuid, date, text),
  public.pull_pool(uuid, date, text), public.pull_ecom(uuid, date) from public, anon;
grant execute on function public.pull_requirement_rows(uuid, date, text), public.pull_requirements(uuid, date, text),
  public.pull_pool(uuid, date, text), public.pull_ecom(uuid, date) to authenticated;
