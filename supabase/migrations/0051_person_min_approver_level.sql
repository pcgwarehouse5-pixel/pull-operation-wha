-- =====================================================================
-- 0051: ผู้อนุมัติขั้นต่ำรายคน (หน่วยงานที่ใช้ลำดับอนุมัติตามตำแหน่ง · ผู้ใช้กำหนด 17 ธ.ค. 2569)
--
-- ปัญหา: อุดมศักดิ์ (0008886 · แอดมินหน้าร้าน ตำแหน่ง "พนักงาน" = ระดับ 0) คำขอไปที่ระดับ 1
--   (รองผู้จัดการฝ่าย / ผู้จัดการฝ่าย เช่น สิริพร) แต่ผู้อนุมัติจริงของเขาคือ พี่มนัส (ผู้จัดการทั่วไป = ระดับ 2)
--   ถ้าตั้งระดับของอุดมศักดิ์เป็น 1 เขาจะอนุมัติคำขอของพนักงานคนอื่นได้ด้วย ซึ่งไม่ต้องการ
--
-- กติกาใหม่: ค่าตั้งค่า approval.person_min_level = {"SHOP5": {"<รหัสพนักงาน>": "<ระดับขั้นต่ำของผู้อนุมัติ>"}}
--   ผู้อนุมัติต้องมีระดับตำแหน่ง >= max(ระดับผู้ยื่น + 1, ค่าที่ตั้งรายคน) · ไม่ตั้ง = เหมือนเดิมทุกอย่าง
--   ใช้กับใบลา ขอแก้เวลา และ OT (ทุกอย่างที่ใช้ can_approve_user / approvers_for)
--   แก้ได้ที่ ตั้งค่า → กฎและอัตรา → ลา → "ผู้อนุมัติขั้นต่ำรายคน"
--   ตั้งต้น: 0008886 = 2 (พี่มนัส อนุมัติ)
-- ย้อนกลับ: ลบแถว approval.person_min_level (หรือเว้นว่างในหน้าตั้งค่า) = กลับเป็นกติกา 0045
-- รันซ้ำได้
-- =====================================================================

-- ระดับตำแหน่งขั้นต่ำของผู้ที่อนุมัติคำขอของคนนี้ได้ · null = หน่วยงานไม่ได้ใช้ลำดับตามตำแหน่ง
create or replace function public.approve_floor(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case when public.pos_level(p.id) is null then null
              else greatest(public.pos_level(p.id) + 1,
                            coalesce(case when (c.cfg ->> p.employee_code) ~ '^\d{1,3}$'
                                          then (c.cfg ->> p.employee_code)::integer end, 0)) end
  from public.profiles p
  join public.warehouses w on w.id = p.warehouse_id
  join public.units u on u.id = w.unit_id
  cross join lateral (select public.setting('approval.person_min_level') -> u.code as cfg) c
  where p.id = p_user
$$;

-- ผู้ใช้ที่ล็อกอินอยู่อนุมัติคำขอของคนนี้ได้ไหม (เหมือน 0045 · ฝั่งตำแหน่งเทียบกับ approve_floor)
create or replace function public.can_approve_user(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles t
    where t.id = p_user and t.id <> (select auth.uid())
      and (
        -- ระดับบทบาทเดิม (หน่วยงานที่ตั้งลำดับตามตำแหน่ง: เฉพาะผู้จัดการแผนกขึ้นไป)
        (public.role_rank(public.my_role()) >= public.approval_min_rank(t.role)
         and public.role_rank(public.my_role()) > public.role_rank(t.role)
         and ((public.is_global_role() and public.in_my_units(t.id)) or t.warehouse_id in (select public.my_warehouse_ids()))
         and (public.pos_level(t.id) is null or public.role_rank(public.my_role()) >= 4))
        -- ลำดับตามตำแหน่ง: ระดับถึงขั้นต่ำของผู้ยื่น และอยู่หน่วยงานเดียวกัน
        or (public.pos_level(t.id) is not null
            and coalesce(public.pos_level((select auth.uid())) >= public.approve_floor(t.id), false)
            and exists (select 1 from public.profiles m where m.id = (select auth.uid()) and m.status = 'active')
            and public.shares_unit((select auth.uid()), t.id))
      )
  )
$$;

-- ใครควรได้แจ้งเตือนเมื่อคนนี้ยื่นคำขอ (เหมือน 0045 · ใช้ approve_floor)
create or replace function public.approvers_for(p_user uuid, p_min integer default null) returns setof uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_floor integer := public.approve_floor(p_user);
  v_top integer;
begin
  if v_floor is null then
    return query select x from public.approvers_by_role(p_user, p_min) x;
    return;
  end if;
  -- ระดับตำแหน่งต่ำสุดที่ถึงขั้นต่ำและมีคน (ในหน่วยงานเดียวกัน)
  select min(public.pos_level(p.id)) into v_top
  from public.profiles p
  where p.status = 'active' and p.id <> p_user and public.shares_unit(p.id, p_user)
    and public.pos_level(p.id) >= v_floor;
  if v_top is not null then
    return query
      select p.id from public.profiles p
      where p.status = 'active' and p.id <> p_user and public.shares_unit(p.id, p_user)
        and public.pos_level(p.id) = v_top;
    return;
  end if;
  -- ไม่มีใครในหน่วยงานถึงขั้นต่ำ → ผู้จัดการแผนกขึ้นไป / ผู้ดูแลระบบสูงสุด
  return query select x from public.approvers_by_role(p_user, 4) x;
end $$;

revoke all on function public.approve_floor(uuid) from public, anon;
grant execute on function public.approve_floor(uuid) to authenticated;

insert into public.app_settings (key, effective_from, value, note)
values ('approval.person_min_level', '2000-01-01', '{"SHOP5": {"0008886": "2"}}',
        'ผู้ใช้กำหนด 17 ธ.ค. 2569: อุดมศักดิ์ (0008886) ให้พี่มนัส (ผู้จัดการทั่วไป ระดับ 2) อนุมัติ ไม่ใช่ระดับ 1')
on conflict (key, effective_from) do nothing;
